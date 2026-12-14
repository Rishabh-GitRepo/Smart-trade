# Database Design — Trade Intelligence Hub (TIH)

**Engines:** Native PostgreSQL 16/17 (+ TimescaleDB hypertables when installed) + Native Memurai/Redis 7  
**Precision Standard:** UTC `TIMESTAMPTZ`, `NUMERIC(18, 4)` for currency/P&L/fees, `NUMERIC(18, 8)` for prices/quantities/funding rates. Managed via **Flyway** in `backend-api/`.

---

## 1. Core Schema Groups (Across Phases 1–12)

### Group A — Identity, Auth, Settings & Audit (Phase 1)
- `users` (`id`, `email`, `password_hash`, `role`, `timezone`, `ai_external_consent`, `created_at`)
- `user_sessions` (`id`, `user_id`, `refresh_token_hash`, `expires_at`, `revoked_at`)
- `chart_workspaces` (`id`, `user_id`, `name`, `layout_json`, `indicator_configs_json`, `drawings_json`, `theme`)
- `audit_events` (`id`, `user_id`, `account_id`, `event_type`, `severity`, `payload_redacted`, `created_at`)

### Group B — Binance Perpetuals Market Data (Phase 2)
- `symbols` (`id`, `exchange` ['binance_perp'|'mt5'|'exness'], `symbol` ['BTCUSDT','ETHUSDT','SOLUSDT',...], `base_asset`, `quote_asset`, `tick_size`, `step_size`, `contract_size`, `pip_size`, `active`)
- `market_candles` *(TimescaleDB Hypertable on `ts_utc`)*: `(exchange, symbol, timeframe, ts_utc)` PK, `open`, `high`, `low`, `close`, `volume`, `quote_volume`, `is_closed`, `ingested_at`
- `funding_rates` *(TimescaleDB Hypertable on `funding_time_utc`)*: `(exchange, symbol, funding_time_utc)` PK, `funding_rate`, `mark_price`
- `data_gap_logs` (`id`, `exchange`, `symbol`, `timeframe`, `gap_start_utc`, `gap_end_utc`, `status` ['detected'|'backfilled'|'unresolved'])

### Group C — Paper Trading, Risk & Discipline (Phases 4–5)
- `trading_accounts` (`id`, `user_id`, `account_mode` ['PAPER'|'MT5_DEMO'|'MT5_LIVE'], `broker` ['paper'|'binance_sim'|'exness_mt5'], `currency`, `initial_balance`, `balance`, `equity`, `is_read_only`, `external_account_masked`)
- `risk_profiles` (`id`, `account_id`, `max_risk_per_trade_pct`, `min_risk_reward_ratio`, `max_daily_loss_pct`, `max_drawdown_pct`, `max_exposure_pct`, `consecutive_loss_cooldown_limit`, `cooldown_minutes`, `max_trades_per_day`, `allowed_sessions_json`, `kill_switch_active`)
- `pre_trade_questionnaires` (`id`, `account_id`, `symbol`, `side`, `setup_thesis`, `invalidation_reason`, `planned_entry`, `planned_sl`, `planned_tp`, `calculated_rr`, `emotional_state`, `session_name`, `checklist_passed`, `created_at`)
- `orders` (`id`, `account_id`, `questionnaire_id`, `idempotency_key UNIQUE`, `broker_order_id`, `symbol`, `order_type`, `side`, `qty_requested`, `qty_filled`, `price_requested`, `stop_loss`, `take_profit`, `status`, `created_at`)
- `fills` / `deals` (`id`, `account_id`, `order_id`, `broker_deal_id`, `symbol`, `side`, `qty`, `price`, `fee`, `funding_cost`, `slippage`, `realized_pnl`, `executed_at`, `UNIQUE(account_id, broker_deal_id)`)
- `positions` (`id`, `account_id`, `symbol`, `side`, `status`, `qty`, `avg_entry_price`, `avg_exit_price`, `sl`, `tp`, `realized_pnl`, `unrealized_pnl`, `fees_total`, `funding_total`, `opened_at`, `closed_at`)
- `account_snapshots` *(TimescaleDB Hypertable on `ts_utc`)*: `(account_id, ts_utc)` PK, `balance`, `equity`, `drawdown_pct`, `margin_used`

### Group D — Journal, Chart Notes & Analytics (Phase 6)
- `journal_entries` (`id`, `position_id UNIQUE`, `strategy_tag`, `session_name`, `entry_rationale`, `exit_rationale`, `discipline_score`, `rule_violations_json`, `notes`, `screenshot_path`, `ai_review_json`, `updated_at`)
- `journal_revisions` (`id`, `journal_entry_id`, `diff_json`, `created_at`)
- `chart_comments` (`id`, `user_id`, `symbol`, `ts_utc`, `price`, `position_id`, `category`, `body`, `diagnostic_reply`, `resolved`)
- `alerts` (`id`, `user_id`, `symbol`, `alert_type`, `condition_json`, `active`, `last_triggered_at`)

### Group E — Quant Research, Market Intelligence & AI (Phases 7–9)
- `strategies` (`id`, `name`, `version`, `parameters_schema_json`, `code_ref`)
- `backtest_experiments` (`id`, `strategy_id`, `symbol`, `timeframe`, `start_utc`, `end_utc`, `config_hash`, `metrics_json`, `pbo_score`, `monte_carlo_json`, `purged_cv_json`, `walk_forward_json`, `is_oos_validated`, `created_at`)
- `market_regimes` (`id`, `symbol`, `timeframe`, `ts_utc`, `regime_label`, `volatility_state`, `trend_state`, `structure_bias`, `calibrated_prob`, `uncertainty_band`)
- `ai_analysis_logs` (`id`, `user_id`, `query_type`, `cited_ids_json`, `structured_response_json`, `prompt_injection_flagged`, `created_at`)

### Group F — MT5 Integration, Trade Copier (§9A) & Automation (Phases 10–11)
- `broker_connections` (`id`, `user_id`, `provider`, `server_name`, `environment`, `credential_ref`, `status`, `last_sync_at`, `last_error_sanitized`)
- `copy_rules` (`id`, `master_account_id`, `secondary_account_id`, `enabled`, `lot_multiplier`, `use_master_pip_sl_tp`, `symbol_map_json`, `max_slippage_pips`)
- `copy_trade_executions` (`id`, `copy_rule_id`, `master_deal_id`, `secondary_order_id`, `master_sl_pips`, `master_tp_pips`, `status`, `error_sanitized`, `created_at`)
- `automation_schedules` (`id`, `account_id`, `strategy_id`, `symbol`, `timeframe`, `cron_or_event`, `mode` ['PAPER'|'MANUAL_APPROVAL'|'LIVE_DISABLED'], `enabled`)

---

## 2. Redis Keyspace
- `tih:tick:{exchange}:{symbol}` — latest quote/kline state + staleness timestamp
- `tih:pubsub:candles:{exchange}:{symbol}:{timeframe}` — real-time candle broadcast channel
- `tih:killswitch:{account_id}` — emergency kill-switch flag (`0` / `1`)
- `tih:cooldown:{account_id}` — active consecutive-loss cooldown TTL key
- `tih:ratelimit:binance` — token-bucket weight tracker
