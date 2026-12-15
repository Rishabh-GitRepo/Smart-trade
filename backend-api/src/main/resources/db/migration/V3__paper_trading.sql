-- Phase 4: Paper Trading Engine Schema (Accounts, Orders, Fills, Positions, Equity Snapshots)
CREATE TABLE IF NOT EXISTS trading_accounts (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(80) NOT NULL DEFAULT 'Binance Perp Paper',
    account_mode VARCHAR(24) NOT NULL DEFAULT 'PAPER',
    broker VARCHAR(32) NOT NULL DEFAULT 'binance_sim',
    currency VARCHAR(16) NOT NULL DEFAULT 'USDT',
    initial_balance NUMERIC(18, 4) NOT NULL,
    balance NUMERIC(18, 4) NOT NULL,
    equity NUMERIC(18, 4) NOT NULL,
    peak_equity NUMERIC(18, 4) NOT NULL,
    leverage INTEGER NOT NULL DEFAULT 5,
    taker_fee_bps NUMERIC(10, 4) NOT NULL DEFAULT 5.0000,
    maker_fee_bps NUMERIC(10, 4) NOT NULL DEFAULT 2.0000,
    slippage_bps NUMERIC(10, 4) NOT NULL DEFAULT 2.0000,
    is_read_only BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_trading_accounts_user_id ON trading_accounts(user_id);

CREATE TABLE IF NOT EXISTS positions (
    id UUID PRIMARY KEY,
    account_id UUID NOT NULL REFERENCES trading_accounts(id) ON DELETE CASCADE,
    symbol VARCHAR(32) NOT NULL,
    side VARCHAR(8) NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'OPEN',
    qty NUMERIC(18, 8) NOT NULL,
    avg_entry_price NUMERIC(18, 8) NOT NULL,
    avg_exit_price NUMERIC(18, 8),
    sl NUMERIC(18, 8),
    tp NUMERIC(18, 8),
    realized_pnl NUMERIC(18, 4) NOT NULL DEFAULT 0,
    unrealized_pnl NUMERIC(18, 4) NOT NULL DEFAULT 0,
    fees_total NUMERIC(18, 4) NOT NULL DEFAULT 0,
    funding_total NUMERIC(18, 4) NOT NULL DEFAULT 0,
    opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    closed_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_open_position_per_symbol
    ON positions (account_id, symbol) WHERE status = 'OPEN';
CREATE INDEX IF NOT EXISTS idx_positions_account_status
    ON positions (account_id, status, opened_at DESC);

CREATE TABLE IF NOT EXISTS orders (
    id UUID PRIMARY KEY,
    account_id UUID NOT NULL REFERENCES trading_accounts(id) ON DELETE CASCADE,
    idempotency_key VARCHAR(160) NOT NULL UNIQUE,
    symbol VARCHAR(32) NOT NULL,
    order_type VARCHAR(16) NOT NULL,
    side VARCHAR(8) NOT NULL,
    qty_requested NUMERIC(18, 8) NOT NULL,
    qty_filled NUMERIC(18, 8) NOT NULL DEFAULT 0,
    price_requested NUMERIC(18, 8),
    trigger_price NUMERIC(18, 8),
    stop_loss NUMERIC(18, 8),
    take_profit NUMERIC(18, 8),
    reduce_only BOOLEAN NOT NULL DEFAULT FALSE,
    status VARCHAR(24) NOT NULL,
    reject_reason VARCHAR(255),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_orders_account_status_created
    ON orders (account_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS fills (
    id UUID PRIMARY KEY,
    account_id UUID NOT NULL REFERENCES trading_accounts(id) ON DELETE CASCADE,
    order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    position_id UUID REFERENCES positions(id) ON DELETE SET NULL,
    symbol VARCHAR(32) NOT NULL,
    side VARCHAR(8) NOT NULL,
    qty NUMERIC(18, 8) NOT NULL,
    price NUMERIC(18, 8) NOT NULL,
    fee NUMERIC(18, 4) NOT NULL,
    funding_cost NUMERIC(18, 4) NOT NULL DEFAULT 0,
    slippage NUMERIC(18, 4) NOT NULL DEFAULT 0,
    realized_pnl NUMERIC(18, 4) NOT NULL DEFAULT 0,
    executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_fills_account_executed
    ON fills (account_id, executed_at DESC);

CREATE TABLE IF NOT EXISTS account_snapshots (
    account_id UUID NOT NULL REFERENCES trading_accounts(id) ON DELETE CASCADE,
    ts_utc TIMESTAMPTZ NOT NULL,
    balance NUMERIC(18, 4) NOT NULL,
    equity NUMERIC(18, 4) NOT NULL,
    drawdown_pct NUMERIC(10, 4) NOT NULL DEFAULT 0,
    margin_used NUMERIC(18, 4) NOT NULL DEFAULT 0,
    PRIMARY KEY (account_id, ts_utc)
);
