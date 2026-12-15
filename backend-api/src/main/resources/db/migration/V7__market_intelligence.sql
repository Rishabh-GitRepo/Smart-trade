-- Phase 8: Market Intelligence Engine Schema
CREATE TABLE IF NOT EXISTS market_regimes (
    id UUID PRIMARY KEY,
    symbol VARCHAR(32) NOT NULL,
    timeframe VARCHAR(8) NOT NULL,
    ts_utc TIMESTAMPTZ NOT NULL,
    regime_label VARCHAR(48) NOT NULL,
    volatility_state VARCHAR(16) NOT NULL,
    trend_state VARCHAR(16) NOT NULL,
    structure_bias VARCHAR(24) NOT NULL,
    recommended_strategy VARCHAR(64) NOT NULL,
    calibrated_win_prob NUMERIC(6, 4),
    confidence_low NUMERIC(6, 4),
    confidence_high NUMERIC(6, 4),
    brier_score NUMERIC(8, 4),
    oos_sample_count INTEGER NOT NULL DEFAULT 0,
    insufficient_evidence BOOLEAN NOT NULL DEFAULT TRUE,
    evidence_summary TEXT NOT NULL,
    details_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_market_regimes_lookup
    ON market_regimes (symbol, timeframe, created_at DESC);
