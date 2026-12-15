-- Phase 6: Trading Journal, Chart Notes Persistence, and Reconciled Portfolio Analytics
CREATE TABLE IF NOT EXISTS journal_entries (
    id UUID PRIMARY KEY,
    account_id UUID NOT NULL REFERENCES trading_accounts(id) ON DELETE CASCADE,
    position_id UUID NOT NULL UNIQUE REFERENCES positions(id) ON DELETE CASCADE,
    strategy_tag VARCHAR(64) NOT NULL DEFAULT 'DISCRETIONARY',
    session_name VARCHAR(32) NOT NULL,
    entry_rationale TEXT,
    exit_rationale TEXT,
    discipline_score INTEGER NOT NULL DEFAULT 100,
    rule_violations_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    notes TEXT,
    screenshot_path VARCHAR(512),
    screenshot_data TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_journal_entries_account_updated
    ON journal_entries (account_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS journal_revisions (
    id BIGSERIAL PRIMARY KEY,
    journal_entry_id UUID NOT NULL REFERENCES journal_entries(id) ON DELETE CASCADE,
    previous_strategy_tag VARCHAR(64),
    new_strategy_tag VARCHAR(64),
    previous_notes TEXT,
    new_notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_journal_revisions_entry
    ON journal_revisions (journal_entry_id, created_at DESC);

CREATE TABLE IF NOT EXISTS chart_comments (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    account_id UUID REFERENCES trading_accounts(id) ON DELETE SET NULL,
    symbol VARCHAR(32) NOT NULL,
    ts_utc BIGINT NOT NULL,
    price NUMERIC(18, 8),
    position_id UUID REFERENCES positions(id) ON DELETE SET NULL,
    category VARCHAR(32) NOT NULL,
    body TEXT NOT NULL,
    diagnostic_reply TEXT,
    resolved BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chart_comments_user_symbol
    ON chart_comments (user_id, symbol, ts_utc DESC);
