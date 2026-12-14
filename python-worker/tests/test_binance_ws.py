import asyncio
from datetime import datetime, timezone
from decimal import Decimal
import json
import psycopg
import redis.asyncio as aioredis
from app.config import settings
from app.market.binance_ws import BinanceWsStreamer, build_combined_stream_url, parse_ws_payload


def test_parse_kline_and_mark_price_frames() -> None:
    url = build_combined_stream_url(symbols=("BTCUSDT", "ETHUSDT"), timeframes=("1m", "15m"))
    assert "btcusdt@kline_1m" in url
    assert "ethusdt@markPrice@1s" in url

    kline_frame = json.dumps({
        "stream": "btcusdt@kline_15m",
        "data": {
            "e": "kline",
            "E": 1735690500000,
            "s": "BTCUSDT",
            "k": {
                "t": 1735689600000,
                "T": 1735690499999,
                "s": "BTCUSDT",
                "i": "15m",
                "o": "90000.00",
                "c": "90125.50",
                "h": "90200.00",
                "l": "89950.00",
                "v": "25.4",
                "q": "2289187.70",
                "x": True,
            },
        },
    })
    parsed = parse_ws_payload(kline_frame)
    assert parsed is not None
    channel, event, candle = parsed
    assert channel == "tih:pubsub:candles:binance_perp:BTCUSDT:15m"
    assert event["closed"] is True
    assert candle is not None and candle.close == Decimal("90125.50")


class _FakeWs:
    def __init__(self, messages: list[str], fail_after: bool = False) -> None:
        self._messages = list(messages)
        self._fail_after = fail_after

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_args):
        return False

    def __aiter__(self):
        return self

    async def __anext__(self) -> str:
        if self._messages:
            return self._messages.pop(0)
        if self._fail_after:
            self._fail_after = False
            raise ConnectionError("Simulated WS drop")
        raise StopAsyncIteration


def test_ws_streamer_recovers_and_publishes_to_redis_and_postgres() -> None:
    ts = datetime(2025, 4, 1, 0, 0, tzinfo=timezone.utc)
    open_ms = int(ts.timestamp() * 1000)

    kline_msg = json.dumps({
        "stream": "btcusdt@kline_15m",
        "data": {
            "e": "kline",
            "E": open_ms + 900_000,
            "s": "BTCUSDT",
            "k": {
                "t": open_ms,
                "T": open_ms + 899_999,
                "s": "BTCUSDT",
                "i": "15m",
                "o": "88000.00",
                "c": "88150.00",
                "h": "88200.00",
                "l": "87900.00",
                "v": "10.0",
                "q": "881000.0",
                "x": True,
            },
        },
    })

    session_idx = 0

    def fake_connect(_url: str, **_kwargs):
        nonlocal session_idx
        session_idx += 1
        if session_idx == 1:
            return _FakeWs([], fail_after=True)
        return _FakeWs([kline_msg], fail_after=False)

    class _NoopRest:
        async def fetch_klines(self, *_args, **_kwargs):
            return []

    async def run_ws_test() -> None:
        r = aioredis.Redis(
            host=settings.redis_host,
            port=settings.redis_port,
            password=settings.redis_password or None,
            decode_responses=True,
        )
        pubsub = r.pubsub()
        await pubsub.subscribe("tih:pubsub:candles:binance_perp:BTCUSDT:15m")

        streamer = BinanceWsStreamer(
            postgres_dsn=settings.postgres_dsn,
            redis_host=settings.redis_host,
            redis_port=settings.redis_port,
            redis_password=settings.redis_password,
            rest_client=_NoopRest(),  # type: ignore[arg-type]
            symbols=("BTCUSDT",),
            timeframes=("15m",),
            connect_fn=fake_connect,
        )
        await streamer.run(max_sessions=2, base_backoff_sec=0.05)

        assert streamer.reconnect_count == 1
        assert streamer.messages_processed == 1

        received = None
        for _ in range(10):
            msg = await pubsub.get_message(ignore_subscribe_messages=True, timeout=0.5)
            if msg and msg.get("type") == "message":
                received = json.loads(msg["data"])
                break
        assert received is not None
        assert received["symbol"] == "BTCUSDT"
        assert received["close"] == "88150.00"

        await pubsub.unsubscribe("tih:pubsub:candles:binance_perp:BTCUSDT:15m")
        await pubsub.aclose()
        await r.delete("tih:tick:binance_perp:BTCUSDT")
        await r.aclose()

    try:
        asyncio.run(run_ws_test())
        with psycopg.connect(settings.postgres_dsn) as conn:
            row = conn.execute(
                "SELECT close FROM market_candles WHERE exchange='binance_perp' AND symbol='BTCUSDT' AND timeframe='15m' AND ts_utc=%s",
                (ts,),
            ).fetchone()
            assert row is not None and row[0] == Decimal("88150.00000000")
    finally:
        with psycopg.connect(settings.postgres_dsn) as conn:
            conn.execute(
                "DELETE FROM market_candles WHERE exchange='binance_perp' AND symbol='BTCUSDT' AND timeframe='15m' AND ts_utc=%s",
                (ts,),
            )
            conn.commit()
