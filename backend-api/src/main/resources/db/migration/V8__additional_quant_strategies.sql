-- Phase 7 Extension: Additional causal quantitative research strategies
INSERT INTO strategies (id, code, name, version, description, parameters_schema_json, code_ref)
VALUES
    (
        '11111111-1111-4111-8111-111111111103',
        'MACD_TREND',
        'Causal MACD Momentum Trend',
        '1.0.0',
        'Momentum trend strategy entering on causal MACD(12,26,9) signal crossovers and exiting on opposing histogram reversal.',
        '{"fast_period":{"type":"integer","default":12,"min":4,"max":50},"slow_period":{"type":"integer","default":26,"min":10,"max":120},"signal_period":{"type":"integer","default":9,"min":3,"max":40}}'::jsonb,
        'app.quant.strategy:MacdTrendStrategy'
    ),
    (
        '11111111-1111-4111-8111-111111111104',
        'BOLLINGER_REVERSION',
        'Causal Bollinger Band Mean Reversion',
        '1.0.0',
        'Volatility mean-reversion strategy entering on band excursions back inside +/-k sigma and taking profit at the moving average midline.',
        '{"period":{"type":"integer","default":20,"min":8,"max":100},"std_mult":{"type":"number","default":2.0,"min":1.0,"max":3.5}}'::jsonb,
        'app.quant.strategy:BollingerReversionStrategy'
    ),
    (
        '11111111-1111-4111-8111-111111111105',
        'DONCHIAN_BREAKOUT',
        'Causal Donchian Channel Breakout',
        '1.0.0',
        'Systematic turtle-style channel breakout entering on N-bar high/low expansion with M-bar trailing channel exit.',
        '{"entry_lookback":{"type":"integer","default":20,"min":8,"max":100},"exit_lookback":{"type":"integer","default":10,"min":4,"max":60}}'::jsonb,
        'app.quant.strategy:DonchianBreakoutStrategy'
    )
ON CONFLICT (code) DO NOTHING;
