-- Phase 7: Quantitative Research & Backtesting Engine Schema
CREATE TABLE IF NOT EXISTS strategies (
    id UUID PRIMARY KEY,
    code VARCHAR(64) NOT NULL UNIQUE,
    name VARCHAR(120) NOT NULL,
    version VARCHAR(32) NOT NULL,
    description TEXT NOT NULL,
    parameters_schema_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    code_ref VARCHAR(120) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO strategies (id, code, name, version, description, parameters_schema_json, code_ref)
VALUES
    (
        '11111111-1111-4111-8111-111111111101',
        'EMA_CROSS',
        'Causal EMA Cross + RSI Filter',
        '1.0.0',
        'Trend-following crossover entering on causal EMA(fast)/EMA(slow) cross with RSI exhaustion guard and next-bar open execution.',
        '{"fast_period":{"type":"integer","default":12,"min":2,"max":100},"slow_period":{"type":"integer","default":26,"min":5,"max":300},"rsi_period":{"type":"integer","default":14,"min":5,"max":50},"rsi_max":{"type":"number","default":72.0}}'::jsonb,
        'app.quant.strategy:EmaCrossStrategy'
    ),
    (
        '11111111-1111-4111-8111-111111111102',
        'RSI_MEAN_REVERSION',
        'Causal RSI Mean Reversion',
        '1.0.0',
        'Counter-trend mean reversion entering on Wilder RSI oversold/overbought extremes with midpoint exits and next-bar open fills.',
        '{"rsi_period":{"type":"integer","default":14,"min":5,"max":50},"oversold":{"type":"number","default":30.0,"min":5.0,"max":45.0},"overbought":{"type":"number","default":70.0,"min":55.0,"max":95.0},"exit_mid":{"type":"number","default":50.0}}'::jsonb,
        'app.quant.strategy:RsiMeanReversionStrategy'
    )
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS backtest_experiments (
    id UUID PRIMARY KEY,
    strategy_id UUID NOT NULL REFERENCES strategies(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    symbol VARCHAR(32) NOT NULL,
    timeframe VARCHAR(8) NOT NULL,
    start_utc TIMESTAMPTZ,
    end_utc TIMESTAMPTZ,
    config_hash VARCHAR(64) NOT NULL,
    params_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    metrics_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    walk_forward_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    purged_cv_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    monte_carlo_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    sensitivity_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    pbo_score NUMERIC(8, 4) NOT NULL DEFAULT 0,
    is_oos_validated BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_backtest_experiments_hash ON backtest_experiments (config_hash, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_backtest_experiments_user ON backtest_experiments (user_id, created_at DESC);
