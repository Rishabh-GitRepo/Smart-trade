import asyncio
from datetime import datetime, timezone
from decimal import Decimal
import httpx
import psycopg
from app.config import settings
from app.market.binance_rest import BinanceFuturesRestClient, CandleRow
from app.market.gap_detector import count_duplicates, detect_gaps, scan_and_backfill_gaps
from app.market.repository import upsert_candles


def test_detect_gaps_and_duplicates() -> None:
    t0 = datetime(2025, 2, 1, 0, 0, tzinfo=timezone.utc)
    t1 = datetime(2025, 2, 1, 0, 15, tzinfo=timezone.utc)
    # Skip 00:30 and 00:45 (2 missing 15m bars)
    t4 = datetime(2025, 2, 1, 1, 0, tzinfo=timezone.utc)

    assert count_duplicates([t0, t1, t1, t4]) == 1
    gaps = detect_gaps([t0, t1, t1, t4], "15m")
    assert len(gaps) == 1
    assert gaps[0].missing_bars == 2
    assert gaps[0].gap_start_utc == datetime(2025, 2, 1, 0, 30, tzinfo=timezone.utc)
    assert gaps[0].gap_end_utc == datetime(2025, 2, 1, 0, 45, tzinfo=timezone.utc)


def test_scan_and_backfill_repairs_postgres_gap() -> None:
    t0 = datetime(2025, 3, 1, 0, 0, tzinfo=timezone.utc)
    t1 = datetime(2025, 3, 1, 0, 15, tzinfo=timezone.utc)
    t2 = datetime(2025, 3, 1, 0, 30, tzinfo=timezone.utc)

    test_symbol = "GAPSIMUSDT"
    seed = [
        CandleRow("binance_perp", test_symbol, "15m", t0, Decimal("140"), Decimal("141"), Decimal("139"), Decimal("140.5"), Decimal("10"), Decimal("1405"), True),
        CandleRow("binance_perp", test_symbol, "15m", t2, Decimal("141"), Decimal("142"), Decimal("140"), Decimal("141.5"), Decimal("12"), Decimal("1698"), True),
    ]

    def handler(_request: httpx.Request) -> httpx.Response:
        open_ms = int(t1.timestamp() * 1000)
        close_ms = open_ms + 900_000 - 1
        return httpx.Response(
            200,
            json=[[open_ms, "140.5", "141.2", "140.1", "141.0", "11.0", close_ms, "1551.0"]],
        )

    try:
        upsert_candles(settings.postgres_dsn, seed)

        async def run_repair() -> dict[str, int]:
            transport = httpx.MockTransport(handler)
            async with httpx.AsyncClient(base_url="https://fapi.binance.com", transport=transport) as http_client:
                rest = BinanceFuturesRestClient(client=http_client)
                return await scan_and_backfill_gaps(
                    settings.postgres_dsn,
                    rest,
                    symbol=test_symbol,
                    timeframe="15m",
                    scan_limit=100,
                )

        summary = asyncio.run(run_repair())
        assert summary["gapsDetected"] == 1
        assert summary["gapsBackfilled"] == 1
        assert summary["barsRecovered"] == 1

        with psycopg.connect(settings.postgres_dsn) as conn:
            cnt = conn.execute(
                "SELECT COUNT(*) FROM market_candles WHERE exchange='binance_perp' AND symbol=%s AND timeframe='15m' AND ts_utc IN (%s, %s, %s)",
                (test_symbol, t0, t1, t2),
            ).fetchone()[0]
            assert cnt == 3
            status = conn.execute(
                "SELECT status FROM data_gap_logs WHERE exchange='binance_perp' AND symbol=%s AND timeframe='15m' AND gap_start_utc=%s",
                (test_symbol, t1),
            ).fetchone()[0]
            assert status == "backfilled"
    finally:
        with psycopg.connect(settings.postgres_dsn) as conn:
            conn.execute(
                "DELETE FROM market_candles WHERE exchange='binance_perp' AND symbol=%s AND timeframe='15m' AND ts_utc IN (%s, %s, %s)",
                (test_symbol, t0, t1, t2),
            )
            conn.execute(
                "DELETE FROM data_gap_logs WHERE exchange='binance_perp' AND symbol=%s AND timeframe='15m' AND gap_start_utc=%s",
                (test_symbol, t1),
            )
            conn.commit()
