from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import psycopg
from app.market.binance_rest import ALLOWED_INTERVALS, BinanceFuturesRestClient
from app.market.repository import upsert_candles


@dataclass(frozen=True)
class CandleGap:
    gap_start_utc: datetime
    gap_end_utc: datetime
    missing_bars: int


def count_duplicates(timestamps: list[datetime]) -> int:
    return max(0, len(timestamps) - len(set(timestamps)))


def detect_gaps(timestamps: list[datetime], timeframe: str) -> list[CandleGap]:
    if timeframe not in ALLOWED_INTERVALS:
        raise ValueError(f"Unsupported timeframe: {timeframe}")
    if len(timestamps) < 2:
        return []

    step_sec = ALLOWED_INTERVALS[timeframe]
    ordered = sorted(set(timestamps))
    gaps: list[CandleGap] = []

    for idx in range(len(ordered) - 1):
        cur = ordered[idx]
        nxt = ordered[idx + 1]
        delta_sec = int((nxt - cur).total_seconds())
        if delta_sec > step_sec:
            missing_bars = (delta_sec // step_sec) - 1
            if missing_bars > 0:
                gaps.append(
                    CandleGap(
                        gap_start_utc=cur + timedelta(seconds=step_sec),
                        gap_end_utc=nxt - timedelta(seconds=step_sec),
                        missing_bars=missing_bars,
                    )
                )
    return gaps


def _fetch_candle_timestamps(dsn: str, exchange: str, symbol: str, timeframe: str, limit: int) -> list[datetime]:
    sql = """
        SELECT ts_utc
        FROM market_candles
        WHERE exchange = %s AND symbol = %s AND timeframe = %s
        ORDER BY ts_utc DESC
        LIMIT %s
    """
    with psycopg.connect(dsn) as conn:
        with conn.cursor() as cur:
            cur.execute(sql, (exchange, symbol, timeframe, limit))
            rows = [r[0] for r in cur.fetchall()]
    rows.reverse()
    return rows


def _record_detected_gap(
    dsn: str, exchange: str, symbol: str, timeframe: str, gap: CandleGap
) -> None:
    sql = """
        INSERT INTO data_gap_logs (exchange, symbol, timeframe, gap_start_utc, gap_end_utc, missing_bars, status)
        VALUES (%s, %s, %s, %s, %s, %s, 'detected')
        ON CONFLICT (exchange, symbol, timeframe, gap_start_utc, gap_end_utc) DO NOTHING
    """
    with psycopg.connect(dsn) as conn:
        with conn.cursor() as cur:
            cur.execute(sql, (exchange, symbol, timeframe, gap.gap_start_utc, gap.gap_end_utc, gap.missing_bars))
        conn.commit()


def _mark_gap_status(
    dsn: str, exchange: str, symbol: str, timeframe: str, gap: CandleGap, status: str
) -> None:
    sql = """
        UPDATE data_gap_logs
        SET status = %s,
            resolved_at = CASE WHEN %s = 'backfilled' THEN NOW() ELSE resolved_at END
        WHERE exchange = %s AND symbol = %s AND timeframe = %s
          AND gap_start_utc = %s AND gap_end_utc = %s
    """
    with psycopg.connect(dsn) as conn:
        with conn.cursor() as cur:
            cur.execute(
                sql,
                (status, status, exchange, symbol, timeframe, gap.gap_start_utc, gap.gap_end_utc),
            )
        conn.commit()


async def scan_and_backfill_gaps(
    dsn: str,
    rest_client: BinanceFuturesRestClient,
    symbol: str,
    timeframe: str,
    exchange: str = "binance_perp",
    scan_limit: int = 2000,
) -> dict[str, int]:
    timestamps = _fetch_candle_timestamps(dsn, exchange, symbol, timeframe, scan_limit)
    gaps = detect_gaps(timestamps, timeframe)
    step_ms = ALLOWED_INTERVALS[timeframe] * 1000

    backfilled_bars = 0
    repaired_gaps = 0

    for gap in gaps:
        _record_detected_gap(dsn, exchange, symbol, timeframe, gap)
        start_ms = int(gap.gap_start_utc.astimezone(timezone.utc).timestamp() * 1000)
        end_ms = int(gap.gap_end_utc.astimezone(timezone.utc).timestamp() * 1000)

        recovered_for_gap = 0
        cursor_ms = start_ms
        while cursor_ms <= end_ms:
            batch = await rest_client.fetch_klines(
                symbol=symbol,
                timeframe=timeframe,
                start_ms=cursor_ms,
                end_ms=end_ms,
                limit=1000,
            )
            if not batch:
                break
            upsert_candles(dsn, batch)
            recovered_for_gap += len(batch)
            last_open_ms = int(batch[-1].ts_utc.timestamp() * 1000)
            next_cursor = last_open_ms + step_ms
            if next_cursor <= cursor_ms:
                break
            cursor_ms = next_cursor

        backfilled_bars += recovered_for_gap
        if recovered_for_gap >= gap.missing_bars:
            _mark_gap_status(dsn, exchange, symbol, timeframe, gap, "backfilled")
            repaired_gaps += 1
        else:
            _mark_gap_status(dsn, exchange, symbol, timeframe, gap, "unresolved")

    return {
        "gapsDetected": len(gaps),
        "gapsBackfilled": repaired_gaps,
        "barsRecovered": backfilled_bars,
    }
