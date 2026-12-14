import psycopg
from app.market.binance_rest import CandleRow, FundingRateRow


def upsert_candles(dsn: str, rows: list[CandleRow]) -> int:
    if not rows:
        return 0
    sql = """
        INSERT INTO market_candles (
            exchange, symbol, timeframe, ts_utc, open, high, low, close, volume, quote_volume, is_closed
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        ON CONFLICT (exchange, symbol, timeframe, ts_utc)
        DO UPDATE SET
            open = EXCLUDED.open,
            high = EXCLUDED.high,
            low = EXCLUDED.low,
            close = EXCLUDED.close,
            volume = EXCLUDED.volume,
            quote_volume = EXCLUDED.quote_volume,
            is_closed = EXCLUDED.is_closed,
            ingested_at = NOW()
        WHERE NOT market_candles.is_closed
    """
    params = [
        (
            r.exchange,
            r.symbol,
            r.timeframe,
            r.ts_utc,
            r.open,
            r.high,
            r.low,
            r.close,
            r.volume,
            r.quote_volume,
            r.is_closed,
        )
        for r in rows
    ]
    with psycopg.connect(dsn) as conn:
        with conn.cursor() as cur:
            cur.executemany(sql, params)
        conn.commit()
    return len(rows)


def upsert_funding_rates(dsn: str, rows: list[FundingRateRow]) -> int:
    if not rows:
        return 0
    sql = """
        INSERT INTO funding_rates (exchange, symbol, funding_time_utc, funding_rate, mark_price)
        VALUES (%s, %s, %s, %s, %s)
        ON CONFLICT (exchange, symbol, funding_time_utc) DO NOTHING
    """
    params = [
        (r.exchange, r.symbol, r.funding_time_utc, r.funding_rate, r.mark_price)
        for r in rows
    ]
    with psycopg.connect(dsn) as conn:
        with conn.cursor() as cur:
            cur.executemany(sql, params)
        conn.commit()
    return len(rows)
