-- Phase 2: Market Data Engine Schema (Binance Perpetuals & Multi-Exchange Foundation)
CREATE TABLE IF NOT EXISTS symbols (
    id BIGSERIAL PRIMARY KEY,
    exchange VARCHAR(32) NOT NULL,
    symbol VARCHAR(32) NOT NULL,
    base_asset VARCHAR(16) NOT NULL,
    quote_asset VARCHAR(16) NOT NULL,
    tick_size NUMERIC(18, 8) NOT NULL,
    step_size NUMERIC(18, 8) NOT NULL,
    contract_size NUMERIC(18, 4) NOT NULL DEFAULT 1,
    pip_size NUMERIC(18, 8) NOT NULL,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (exchange, symbol)
);

INSERT INTO symbols (exchange, symbol, base_asset, quote_asset, tick_size, step_size, contract_size, pip_size, active)
VALUES
    ('binance_perp', 'BTCUSDT', 'BTC', 'USDT', 0.10000000, 0.00100000, 1.0000, 0.10000000, TRUE),
    ('binance_perp', 'ETHUSDT', 'ETH', 'USDT', 0.01000000, 0.00100000, 1.0000, 0.01000000, TRUE),
    ('binance_perp', 'SOLUSDT', 'SOL', 'USDT', 0.00100000, 0.01000000, 1.0000, 0.00100000, TRUE)
ON CONFLICT (exchange, symbol) DO NOTHING;

CREATE TABLE IF NOT EXISTS market_candles (
    exchange VARCHAR(32) NOT NULL,
    symbol VARCHAR(32) NOT NULL,
    timeframe VARCHAR(8) NOT NULL,
    ts_utc TIMESTAMPTZ NOT NULL,
    open NUMERIC(18, 8) NOT NULL,
    high NUMERIC(18, 8) NOT NULL,
    low NUMERIC(18, 8) NOT NULL,
    close NUMERIC(18, 8) NOT NULL,
    volume NUMERIC(18, 8) NOT NULL,
    quote_volume NUMERIC(18, 8) NOT NULL DEFAULT 0,
    is_closed BOOLEAN NOT NULL DEFAULT TRUE,
    ingested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (exchange, symbol, timeframe, ts_utc)
);

CREATE INDEX IF NOT EXISTS idx_market_candles_lookup
    ON market_candles (exchange, symbol, timeframe, ts_utc DESC);

CREATE TABLE IF NOT EXISTS funding_rates (
    exchange VARCHAR(32) NOT NULL,
    symbol VARCHAR(32) NOT NULL,
    funding_time_utc TIMESTAMPTZ NOT NULL,
    funding_rate NUMERIC(18, 8) NOT NULL,
    mark_price NUMERIC(18, 8),
    ingested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (exchange, symbol, funding_time_utc)
);

CREATE TABLE IF NOT EXISTS data_gap_logs (
    id BIGSERIAL PRIMARY KEY,
    exchange VARCHAR(32) NOT NULL,
    symbol VARCHAR(32) NOT NULL,
    timeframe VARCHAR(8) NOT NULL,
    gap_start_utc TIMESTAMPTZ NOT NULL,
    gap_end_utc TIMESTAMPTZ NOT NULL,
    missing_bars INTEGER NOT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'detected',
    detected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    resolved_at TIMESTAMPTZ,
    UNIQUE (exchange, symbol, timeframe, gap_start_utc, gap_end_utc)
);

CREATE INDEX IF NOT EXISTS idx_data_gap_logs_status
    ON data_gap_logs (status, detected_at DESC);
