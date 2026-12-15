from datetime import datetime
import math
from typing import Sequence
import psycopg
from app.market.binance_rest import ALLOWED_INTERVALS
from app.quant.models import Bar


class HistoricalDataError(ValueError):
    """Raised when historical OHLCV bars fail anti-lookahead or integrity validation."""


def validate_historical_bars(
    bars: Sequence[Bar],
    timeframe: str,
    min_bars: int = 30,
) -> list[Bar]:
    if timeframe not in ALLOWED_INTERVALS:
        raise HistoricalDataError(f"Unsupported timeframe: {timeframe}")
    if len(bars) < min_bars:
        raise HistoricalDataError(
            f"Insufficient historical bars: got {len(bars)}, require at least {min_bars}"
        )

    prev_ts: datetime | None = None
    cleaned: list[Bar] = []

    for idx, b in enumerate(bars):
        values = (b.open, b.high, b.low, b.close, b.volume)
        if any(not math.isfinite(v) for v in values):
            raise HistoricalDataError(f"Non-finite OHLCV value at bar index {idx}")
        if b.open <= 0 or b.high <= 0 or b.low <= 0 or b.close <= 0:
            raise HistoricalDataError(f"Non-positive price at bar index {idx}")
        if b.high < max(b.open, b.close) or b.low > min(b.open, b.close):
            raise HistoricalDataError(f"Inconsistent OHLC high/low envelope at bar index {idx}")
        if prev_ts is not None and b.ts_utc <= prev_ts:
            raise HistoricalDataError(
                f"Timestamps must be strictly increasing at index {idx}: {b.ts_utc} <= {prev_ts}"
            )
        prev_ts = b.ts_utc
        cleaned.append(b)

    return cleaned


def load_bars_from_postgres(
    dsn: str,
    symbol: str,
    timeframe: str,
    exchange: str = "binance_perp",
    limit: int = 1500,
) -> list[Bar]:
    candle_sql = """
        SELECT ts_utc, open, high, low, close, volume
        FROM market_candles
        WHERE exchange = %s AND symbol = %s AND timeframe = %s
        ORDER BY ts_utc DESC
        LIMIT %s
    """
    funding_sql = """
        SELECT funding_time_utc, funding_rate
        FROM funding_rates
        WHERE exchange = %s AND symbol = %s
        ORDER BY funding_time_utc ASC
    """
    with psycopg.connect(dsn) as conn:
        with conn.cursor() as cur:
            cur.execute(candle_sql, (exchange, symbol, timeframe, limit))
            candle_rows = cur.fetchall()
            cur.execute(funding_sql, (exchange, symbol))
            funding_rows = cur.fetchall()

    candle_rows.reverse()
    funding_idx = 0
    current_funding = 0.0
    bars: list[Bar] = []

    for ts_utc, o, h, l, c, v in candle_rows:
        while funding_idx < len(funding_rows) and funding_rows[funding_idx][0] <= ts_utc:
            current_funding = float(funding_rows[funding_idx][1])
            funding_idx += 1
        bars.append(
            Bar(
                ts_utc=ts_utc,
                open=float(o),
                high=float(h),
                low=float(l),
                close=float(c),
                volume=float(v),
                funding_rate=current_funding,
            )
        )
    return bars
