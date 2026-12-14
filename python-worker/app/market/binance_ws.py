import asyncio
from datetime import datetime, timezone
from decimal import Decimal
import json
import logging
import redis.asyncio as aioredis
import websockets
from app.market.binance_rest import ALLOWED_INTERVALS, BinanceFuturesRestClient, CandleRow, SUPPORTED_SYMBOLS
from app.market.gap_detector import scan_and_backfill_gaps
from app.market.repository import upsert_candles

logger = logging.getLogger("tih.binance_ws")


def build_combined_stream_url(
    ws_base_url: str = "wss://fstream.binance.com",
    symbols: tuple[str, ...] = SUPPORTED_SYMBOLS,
    timeframes: tuple[str, ...] = ("1m", "15m"),
) -> str:
    streams: list[str] = []
    for sym in symbols:
        lower = sym.lower()
        streams.append(f"{lower}@markPrice@1s")
        for tf in timeframes:
            if tf in ALLOWED_INTERVALS:
                streams.append(f"{lower}@kline_{tf}")
    return f"{ws_base_url.rstrip('/')}/stream?streams={'/'.join(streams)}"


def parse_ws_payload(raw_text: str) -> tuple[str, dict[str, object], CandleRow | None] | None:
    """Parses a Binance combined-stream JSON frame into (redis_channel, event_dict, optional_closed_candle)."""
    outer = json.loads(raw_text)
    data = outer.get("data", outer)
    event_type = data.get("e")

    if event_type == "kline":
        k = data["k"]
        symbol = str(k["s"]).upper()
        timeframe = str(k["i"])
        open_ms = int(k["t"])
        is_closed = bool(k["x"])
        ts_sec = open_ms // 1000

        event = {
            "type": "kline",
            "exchange": "binance_perp",
            "symbol": symbol,
            "timeframe": timeframe,
            "time": ts_sec,
            "open": str(k["o"]),
            "high": str(k["h"]),
            "low": str(k["l"]),
            "close": str(k["c"]),
            "volume": str(k["v"]),
            "quoteVolume": str(k["q"]),
            "closed": is_closed,
            "eventTimeUtc": datetime.fromtimestamp(int(data["E"]) / 1000.0, tz=timezone.utc).isoformat(),
        }
        candle = CandleRow(
            exchange="binance_perp",
            symbol=symbol,
            timeframe=timeframe,
            ts_utc=datetime.fromtimestamp(open_ms / 1000.0, tz=timezone.utc),
            open=Decimal(str(k["o"])),
            high=Decimal(str(k["h"])),
            low=Decimal(str(k["l"])),
            close=Decimal(str(k["c"])),
            volume=Decimal(str(k["v"])),
            quote_volume=Decimal(str(k["q"])),
            is_closed=is_closed,
        )
        channel = f"tih:pubsub:candles:binance_perp:{symbol}:{timeframe}"
        return channel, event, candle

    if event_type == "markPriceUpdate":
        symbol = str(data["s"]).upper()
        event = {
            "type": "markPrice",
            "exchange": "binance_perp",
            "symbol": symbol,
            "markPrice": str(data["p"]),
            "fundingRate": str(data.get("r", "0")),
            "nextFundingTimeMs": int(data.get("T", 0)),
            "eventTimeUtc": datetime.fromtimestamp(int(data["E"]) / 1000.0, tz=timezone.utc).isoformat(),
        }
        channel = f"tih:pubsub:candles:binance_perp:{symbol}:mark"
        return channel, event, None

    return None


class BinanceWsStreamer:
    """Resilient Binance Futures WebSocket consumer with exponential-backoff reconnect & gap recovery."""

    def __init__(
        self,
        postgres_dsn: str,
        redis_host: str,
        redis_port: int,
        redis_password: str,
        rest_client: BinanceFuturesRestClient | None = None,
        ws_base_url: str = "wss://fstream.binance.com",
        symbols: tuple[str, ...] = SUPPORTED_SYMBOLS,
        timeframes: tuple[str, ...] = ("1m", "15m"),
        connect_fn=websockets.connect,
    ) -> None:
        self.postgres_dsn = postgres_dsn
        self.redis_host = redis_host
        self.redis_port = redis_port
        self.redis_password = redis_password
        self.rest_client = rest_client or BinanceFuturesRestClient()
        self.ws_base_url = ws_base_url
        self.symbols = symbols
        self.timeframes = timeframes
        self._connect_fn = connect_fn
        self._stop_event = asyncio.Event()
        self.reconnect_count = 0
        self.messages_processed = 0

    def stop(self) -> None:
        self._stop_event.set()

    async def handle_message(self, raw_text: str, redis_client: aioredis.Redis) -> bool:
        parsed = parse_ws_payload(raw_text)
        if parsed is None:
            return False
        channel, event, candle = parsed
        payload_json = json.dumps(event)
        await redis_client.publish(channel, payload_json)
        await redis_client.set(
            f"tih:tick:binance_perp:{event['symbol']}",
            payload_json,
            ex=60,
        )
        if candle is not None and candle.is_closed:
            await asyncio.to_thread(upsert_candles, self.postgres_dsn, [candle])
        self.messages_processed += 1
        return True

    async def recover_gaps(self) -> None:
        for sym in self.symbols:
            for tf in self.timeframes:
                try:
                    await scan_and_backfill_gaps(
                        self.postgres_dsn,
                        self.rest_client,
                        symbol=sym,
                        timeframe=tf,
                        scan_limit=500,
                    )
                except Exception as exc:
                    logger.warning("Gap recovery failed for %s %s: %s", sym, tf, exc)

    async def run(self, max_sessions: int | None = None, base_backoff_sec: float = 1.0) -> None:
        url = build_combined_stream_url(self.ws_base_url, self.symbols, self.timeframes)
        redis_client = aioredis.Redis(
            host=self.redis_host,
            port=self.redis_port,
            password=self.redis_password or None,
            decode_responses=True,
        )
        attempt = 0
        sessions = 0
        try:
            while not self._stop_event.is_set():
                if max_sessions is not None and sessions >= max_sessions:
                    break
                sessions += 1
                try:
                    async with self._connect_fn(url, ping_interval=20, ping_timeout=10) as ws:
                        if self.reconnect_count > 0:
                            await self.recover_gaps()
                        attempt = 0
                        async for message in ws:
                            if self._stop_event.is_set():
                                break
                            await self.handle_message(message, redis_client)
                except asyncio.CancelledError:
                    raise
                except Exception as exc:
                    logger.warning("Binance WS disconnected: %s", exc)
                    self.reconnect_count += 1
                    attempt += 1
                    if max_sessions is not None and sessions >= max_sessions:
                        break
                    delay = min(30.0, base_backoff_sec * (2 ** min(attempt - 1, 5)))
                    await asyncio.sleep(delay)
        finally:
            await redis_client.aclose()
