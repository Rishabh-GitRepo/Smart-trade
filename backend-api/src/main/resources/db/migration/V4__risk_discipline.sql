-- Phase 5: Risk and Trading Discipline Engine Schema
CREATE TABLE IF NOT EXISTS risk_profiles (
    id UUID PRIMARY KEY,
    account_id UUID NOT NULL UNIQUE REFERENCES trading_accounts(id) ON DELETE CASCADE,
    max_risk_per_trade_pct NUMERIC(8, 4) NOT NULL DEFAULT 2.0000,
    min_risk_reward_ratio NUMERIC(8, 4) NOT NULL DEFAULT 1.5000,
    max_daily_loss_pct NUMERIC(8, 4) NOT NULL DEFAULT 5.0000,
    max_drawdown_pct NUMERIC(8, 4) NOT NULL DEFAULT 15.0000,
    max_exposure_pct NUMERIC(8, 4) NOT NULL DEFAULT 100.0000,
    consecutive_loss_cooldown_limit INTEGER NOT NULL DEFAULT 3,
    cooldown_minutes INTEGER NOT NULL DEFAULT 30,
    max_trades_per_day INTEGER NOT NULL DEFAULT 10,
    allowed_sessions VARCHAR(128) NOT NULL DEFAULT 'ASIA,LONDON,NEW_YORK,OFF_HOURS',
    kill_switch_active BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS pre_trade_questionnaires (
    id UUID PRIMARY KEY,
    account_id UUID NOT NULL REFERENCES trading_accounts(id) ON DELETE CASCADE,
    symbol VARCHAR(32) NOT NULL,
    side VARCHAR(8) NOT NULL,
    setup_thesis TEXT NOT NULL,
    invalidation_reason TEXT NOT NULL,
    planned_entry NUMERIC(18, 8) NOT NULL,
    planned_sl NUMERIC(18, 8) NOT NULL,
    planned_tp NUMERIC(18, 8) NOT NULL,
    calculated_rr NUMERIC(8, 4) NOT NULL,
    emotional_state VARCHAR(32) NOT NULL,
    session_name VARCHAR(32) NOT NULL,
    checklist_passed BOOLEAN NOT NULL DEFAULT TRUE,
    consumed_by_order_id UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_questionnaires_account_created
    ON pre_trade_questionnaires (account_id, created_at DESC);

ALTER TABLE orders
    ADD COLUMN IF NOT EXISTS questionnaire_id UUID REFERENCES pre_trade_questionnaires(id) ON DELETE SET NULL;
