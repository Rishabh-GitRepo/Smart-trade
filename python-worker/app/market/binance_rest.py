from dataclasses import dataclass
from datetime import datetime, timezone
from decimal import Decimal
import asyncio
import httpx
from app.market.rate_limiter import BinanceWeightRateLimiter

ALLOWED_INTERVALS: dict[str, int] = {
    "1m": 60,
    "5m": 300,
    "15m": 900,
    "1h": 3600,
    "4h": 14400,
    "1d": 86400,
}

SUPPORTED_SYMBOLS = ("BTCUSDT", "ETHUSDT", "SOLUSDT")


@dataclass(frozen=True)
class CandleRow:
    exchange: str
    symbol: str
    timeframe: str
    ts_utc: datetime
    open: Decimal
    high: Decimal
    low: Decimal
    close: Decimal
    volume: Decimal
    quote_volume: Decimal
    is_closed: bool


@dataclass(frozen=True)
class FundingRateRow:
    exchange: str
    symbol: str
    funding_time_utc: datetime
    funding_rate: Decimal
    mark_price: Decimal | None


class BinanceFuturesRestClient:
    """Async REST client for Binance USD-M Perpetuals with weight-aware rate limiting."""

    def __init__(
        self,
        base_url: str = "https://fapi.binance.com",
        rate_limiter: BinanceWeightRateLimiter | None = None,
        client: httpx.AsyncClient | None = None,
        max_retries: int = 3,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.rate_limiter = rate_limiter or BinanceWeightRateLimiter()
        self._external_client = client
        self.max_retries = max_retries

    async def _get_json(self, path: str, params: dict[str, object], weight: int) -> object:
        own_client = self._external_client is None
        client = self._external_client or httpx.AsyncClient(base_url=self.base_url, timeout=15.0)
        try:
            for attempt in range(self.max_retries):
                await self.rate_limiter.acquire(weight)
                resp = await client.get(path, params=params)
                self.rate_limiter.update_from_headers(resp.headers)

                if resp.status_code in (429, 418):
                    retry_after = float(resp.headers.get("Retry-After", str(2 ** (attempt + 1))))
                    self.rate_limiter.trigger_backoff(retry_after)
                    if attempt < self.max_retries - 1:
                        await asyncio.sleep(min(retry_after, 10.0))
                        continue
                resp.raise_for_status()
                return resp.json()
            raise RuntimeError(f"Exceeded max retries calling {path}")
        finally:
            if own_client:
                await client.aclose()

    async def fetch_klines(
        self,
        symbol: str,
        timeframe: str,
        start_ms: int | None = None,
        end_ms: int | None = None,
        limit: int = 500,
        now_ms: int | None = None,
    ) -> list[CandleRow]:
        clean_symbol = symbol.strip().upper()
        if timeframe not in ALLOWED_INTERVALS:
            raise ValueError(f"Unsupported timeframe: {timeframe}")
        bounded_limit = max(1, min(1500, limit))
        weight = 1 if bounded_limit < 100 else 2 if bounded_limit < 500 else 5

        params: dict[str, object] = {
            "symbol": clean_symbol,
            "interval": timeframe,
            "limit": bounded_limit,
        }
        if start_ms is not None:
            params["startTime"] = start_ms
        if end_ms is not None:
            params["endTime"] = end_ms

        raw = await self._get_json("/fapi/v1/klines", params, weight=weight)
        if not isinstance(raw, list):
            raise ValueError("Unexpected Binance klines payload")

        ref_now_ms = now_ms if now_ms is not None else int(datetime.now(timezone.utc).timestamp() * 1000)
        rows: list[CandleRow] = []
        for item in raw:
            open_ms = int(item[0])
            close_ms = int(item[6])
            rows.append(
                CandleRow(
                    exchange="binance_perp",
                    symbol=clean_symbol,
                    timeframe=timeframe,
                    ts_utc=datetime.fromtimestamp(open_ms / 1000.0, tz=timezone.utc),
                    open=Decimal(str(item[1])),
                    high=Decimal(str(item[2])),
                    low=Decimal(str(item[3])),
                    close=Decimal(str(item[4])),
                    volume=Decimal(str(item[5])),
                    quote_volume=Decimal(str(item[7])),
                    is_closed=close_ms <= ref_now_ms,
                )
            )
        return rows

    async def fetch_funding_rates(
        self,
        symbol: str,
        start_ms: int | None = None,
        end_ms: int | None = None,
        limit: int = 100,
    ) -> list[FundingRateRow]:
        clean_symbol = symbol.strip().upper()
        bounded_limit = max(1, min(1000, limit))
        params: dict[str, object] = {"symbol": clean_symbol, "limit": bounded_limit}
        if start_ms is not None:
            params["startTime"] = start_ms
        if end_ms is not None:
            params["endTime"] = end_ms

        raw = await self._get_json("/fapi/v1/fundingRate", params, weight=1)
        if not isinstance(raw, list):
            raise ValueError("Unexpected Binance fundingRate payload")

        rows: list[FundingRateRow] = []
        for item in raw:
            ft_ms = int(item["fundingTime"])
            mark_raw = item.get("markPrice")
            rows.append(
                FundingRateRow(
                    exchange="binance_perp",
                    symbol=clean_symbol,
                    funding_time_utc=datetime.fromtimestamp(ft_ms / 1000.0, tz=timezone.utc),
                    funding_rate=Decimal(str(item["fundingRate"])),
                    mark_price=Decimal(str(mark_raw)) if mark_raw not in (None, "") else None,
                )
            )
        return rows
