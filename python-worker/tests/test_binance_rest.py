import asyncio
from datetime import datetime, timezone
from decimal import Decimal
import httpx
import psycopg
from app.config import settings
from app.market.binance_rest import BinanceFuturesRestClient, CandleRow, FundingRateRow
from app.market.rate_limiter import BinanceWeightRateLimiter
from app.market.repository import upsert_candles, upsert_funding_rates


def test_binance_rest_parses_klines_and_retries_429() -> None:
    calls = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        if calls == 1:
            return httpx.Response(
                429,
                headers={"Retry-After": "0.05", "X-MBX-USED-WEIGHT-1M": "100"},
                json={"code": -1003, "msg": "Too many requests"},
            )
        if request.url.path.endswith("/klines"):
            return httpx.Response(
                200,
                headers={"X-MBX-USED-WEIGHT-1M": "105"},
                json=[
                    [1735689600000, "90000.1", "90100.0", "89900.0", "90050.25", "12.5", 1735690499999, "1125000.0"],
                ],
            )
        return httpx.Response(
            200,
            json=[{"symbol": "BTCUSDT", "fundingTime": 1735689600000, "fundingRate": "0.00010000", "markPrice": "90051.0"}],
        )

    async def run_test() -> None:
        transport = httpx.MockTransport(handler)
        limiter = BinanceWeightRateLimiter(max_weight_per_minute=1200)
        async with httpx.AsyncClient(base_url="https://fapi.binance.com", transport=transport) as http_client:
            rest = BinanceFuturesRestClient(rate_limiter=limiter, client=http_client, max_retries=3)
            bars = await rest.fetch_klines("BTCUSDT", "15m", limit=10, now_ms=1735690500000)
            assert len(bars) == 1
            assert bars[0].open == Decimal("90000.1")
            assert bars[0].close == Decimal("90050.25")
            assert bars[0].is_closed is True
            assert limiter.used_weight >= 105

            funding = await rest.fetch_funding_rates("BTCUSDT", limit=5)
            assert len(funding) == 1
            assert funding[0].funding_rate == Decimal("0.00010000")

    asyncio.run(run_test())
    assert calls == 3


def test_upsert_candles_and_funding_is_idempotent_in_postgres() -> None:
    ts = datetime(2025, 1, 1, 0, 0, tzinfo=timezone.utc)
    candle = CandleRow(
        exchange="binance_perp",
        symbol="ETHUSDT",
        timeframe="15m",
        ts_utc=ts,
        open=Decimal("3200.10"),
        high=Decimal("3215.00"),
        low=Decimal("3190.50"),
        close=Decimal("3210.00"),
        volume=Decimal("42.5"),
        quote_volume=Decimal("136425.0"),
        is_closed=True,
    )
    funding = FundingRateRow(
        exchange="binance_perp",
        symbol="ETHUSDT",
        funding_time_utc=ts,
        funding_rate=Decimal("0.00012500"),
        mark_price=Decimal("3210.25"),
    )

    try:
        upsert_candles(settings.postgres_dsn, [candle, candle])
        upsert_candles(settings.postgres_dsn, [candle])
        upsert_funding_rates(settings.postgres_dsn, [funding, funding])

        with psycopg.connect(settings.postgres_dsn) as conn:
            cnt_c = conn.execute(
                "SELECT COUNT(*) FROM market_candles WHERE exchange='binance_perp' AND symbol='ETHUSDT' AND timeframe='15m' AND ts_utc=%s",
                (ts,),
            ).fetchone()[0]
            cnt_f = conn.execute(
                "SELECT COUNT(*) FROM funding_rates WHERE exchange='binance_perp' AND symbol='ETHUSDT' AND funding_time_utc=%s",
                (ts,),
            ).fetchone()[0]
            assert cnt_c == 1
            assert cnt_f == 1
    finally:
        with psycopg.connect(settings.postgres_dsn) as conn:
            conn.execute(
                "DELETE FROM market_candles WHERE exchange='binance_perp' AND symbol='ETHUSDT' AND timeframe='15m' AND ts_utc=%s",
                (ts,),
            )
            conn.execute(
                "DELETE FROM funding_rates WHERE exchange='binance_perp' AND symbol='ETHUSDT' AND funding_time_utc=%s",
                (ts,),
            )
            conn.commit()
