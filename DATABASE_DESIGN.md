# Database Design — Trade Intelligence Hub (TIH)

**Engines:** PostgreSQL 16 + TimescaleDB (time-series hypertables) + Redis 7 (ephemeral ticks, sessions, kill-switch)  
**Precision Standard:** All timestamps stored as `TIMESTAMPTZ` (UTC). All monetary amounts use `NUMERIC(18, 4)`. Prices, lots, and rates use `NUMERIC(18, 8)`.

---

## 1. Entity Relationship Overview

```mermaid
erDiagram
    users ||--o{ broker_connections : owns
    users ||--o{ workspaces : saves
    users ||--o{ alerts : configures
    broker_connections ||--o{ trading_accounts : exposes
    trading_accounts ||--o{ account_snapshots : records
    trading_accounts ||--o{ cashflow_transactions : logs
    trading_accounts ||--o{ orders : places
    trading_accounts ||--o{ deals : executes
    trading_accounts ||--o{ positions : holds
    instruments ||--o{ market_candles : has_bars
    instruments ||--o{ positions : traded_on
    positions ||--o| journal_entries : auto_drafts
    journal_entries ||--o{ journal_revisions : audits
    journal_entries ||--o{ journal_attachments : attaches
    strategies ||--o{ positions : tags
    strategies ||--o{ backtest_runs : evaluates
    trading_accounts ||--o{ copy_rules : master_or_slave
```

---

## 2. Core Relational & TimescaleDB Tables

### A. Identity, Security & Workspaces
- **`users`**: `id (UUID PK)`, `email (UNIQUE)`, `password_hash`, `display_name`, `preferred_timezone`, `ai_external_consent (BOOLEAN DEFAULT false)`, `created_at`, `updated_at`.
- **`user_sessions`**: `id (UUID PK)`, `user_id (FK)`, `token_hash`, `expires_at`, `revoked_at`, `ip_address`.
- **`workspaces`**: `id (UUID PK)`, `user_id (FK)`, `name`, `layout_json (JSONB)`, `indicator_settings_json (JSONB)`, `theme`, `updated_at` (also mirrorable to local browser storage for offline local-first mode).
- **`audit_events`**: `id (BIGSERIAL PK)`, `user_id`, `account_id`, `event_type`, `severity`, `payload_redacted (JSONB)`, `created_at` (append-only).

### B. Broker Connections, Accounts & Instruments
- **`broker_connections`**:
  - `id (UUID PK)`, `user_id (FK)`, `provider ('mt5_ipc' | 'mt5_report_import' | 'exness_web_api' | 'metaapi')`, `broker_name ('Exness' | ...)`, `server_name`, `environment ('DEMO' | 'LIVE')`, `credential_ref (TEXT — OS keychain/vault alias, NEVER raw password)`, `status ('connected' | 'disconnected' | 'degraded' | 'error')`, `last_sync_at`, `last_error_sanitized`.
- **`trading_accounts`**:
  - `id (UUID PK)`, `connection_id (FK)`, `external_account_masked (TEXT, e.g. '****4821')`, `external_account_hash (TEXT UNIQUE)`, `account_currency (CHAR(3))`, `leverage (INTEGER)`, `is_read_only (BOOLEAN DEFAULT true)`, `created_at`.
- **`instruments`**:
  - `id (UUID PK)`, `broker_name`, `symbol (TEXT)`, `canonical_symbol (TEXT, e.g. 'EURUSD' vs 'EURUSDm')`, `asset_class`, `base_currency`, `quote_currency`, `digits`, `pip_size (NUMERIC(18,8))`, `tick_size (NUMERIC(18,8))`, `contract_size (NUMERIC(18,4))`, `volume_min`, `volume_max`, `volume_step`, `UNIQUE(broker_name, symbol)`.

### C. Time-Series Data (TimescaleDB Hypertables)
- **`market_candles`** *(TimescaleDB Hypertable partitioned by `ts_utc`)*:
  - `provider (TEXT)`, `symbol (TEXT)`, `timeframe (TEXT)`, `ts_utc (TIMESTAMPTZ NOT NULL)`, `open (NUMERIC(18,8))`, `high`, `low`, `close`, `volume (NUMERIC(18,4))`, `is_delayed (BOOLEAN DEFAULT false)`, `PRIMARY KEY (provider, symbol, timeframe, ts_utc)`.
  - *Continuous Aggregates:* Materialized rollups from `1m` → `5m`, `15m`, `1h`, `4h`, `1d`.
  - *Retention & Compression:* TimescaleDB native compression after 7 days on `1m` bars.
- **`account_snapshots`** *(TimescaleDB Hypertable partitioned by `ts_utc`)*:
  - `account_id (UUID)`, `ts_utc (TIMESTAMPTZ NOT NULL)`, `balance (NUMERIC(18,4))`, `equity`, `margin_used`, `margin_free`, `margin_level_pct (NUMERIC(10,2))`, `unrealized_pnl`, `PRIMARY KEY (account_id, ts_utc)`.

### D. Idempotent Trading Ledger (Orders, Deals, Positions, Cashflows)
- **`orders`**:
  - `id (UUID PK)`, `account_id (FK)`, `broker_order_id (TEXT)`, `idempotency_key (TEXT UNIQUE)`, `symbol`, `order_type ('market'|'limit'|'stop'|'stop_limit')`, `side ('buy'|'sell')`, `volume_requested (NUMERIC(18,4))`, `volume_filled`, `price_requested`, `stop_loss`, `take_profit`, `status`, `environment ('DEMO'|'LIVE')`, `placed_at`, `updated_at`, `UNIQUE(account_id, broker_order_id)`.
- **`deals`** *(Immutable execution fills)*:
  - `id (UUID PK)`, `account_id (FK)`, `order_id (FK NULLABLE)`, `position_external_id (TEXT)`, `broker_deal_id (TEXT)`, `import_batch_id (UUID)`, `symbol`, `side`, `entry_type ('in'|'out'|'in_out'|'out_by')`, `volume (NUMERIC(18,4))`, `price (NUMERIC(18,8))`, `commission (NUMERIC(18,4))`, `swap (NUMERIC(18,4))`, `fee (NUMERIC(18,4))`, `profit (NUMERIC(18,4))`, `executed_at (TIMESTAMPTZ)`, `UNIQUE(account_id, broker_deal_id)`.
- **`positions`** *(Logical reconstructed lifecycle from opening deal to full close)*:
  - `id (UUID PK)`, `account_id (FK)`, `broker_position_id (TEXT)`, `symbol`, `side ('long'|'short')`, `status ('open'|'closed')`, `qty_opened`, `qty_closed`, `avg_entry_price`, `avg_exit_price`, `initial_stop_loss`, `initial_take_profit`, `planned_risk_amount (NUMERIC(18,4))`, `gross_pnl`, `commission_total`, `swap_total`, `net_pnl`, `slippage_total`, `mae`, `mfe`, `opened_at`, `closed_at`, `strategy_id (FK NULLABLE)`, `entry_source ('manual'|'ea'|'tih_order'|'copy')`, `UNIQUE(account_id, broker_position_id)`.
- **`cashflow_transactions`**:
  - `id (UUID PK)`, `account_id (FK)`, `broker_tx_id (TEXT)`, `tx_type ('deposit'|'withdrawal'|'credit'|'adjustment')`, `amount (NUMERIC(18,4))`, `currency`, `occurred_at`, `UNIQUE(account_id, broker_tx_id)`. *(Excluded from trading profit/Sharpe calculations.)*

### E. Automatic Journal, Tags & Chart Comments
- **`strategies`**: `id (UUID PK)`, `user_id`, `name`, `version`, `rules_markdown`, `created_at`.
- **`journal_entries`**:
  - `id (UUID PK)`, `position_id (FK UNIQUE)`, `setup_name`, `timeframe`, `market_regime`, `indicator_snapshot (JSONB)`, `entry_rationale`, `exit_rationale`, `planned_vs_actual_notes`, `emotion_tag`, `discipline_score (SMALLINT)`, `rule_violations (JSONB)`, `ai_review_draft (TEXT)`, `is_ai_hypothesis (BOOLEAN DEFAULT true)`, `reviewed_at`, `updated_at`.
- **`journal_revisions`**: `id (BIGSERIAL PK)`, `journal_entry_id (FK)`, `changed_by`, `diff_json (JSONB)`, `created_at` *(preserves full edit history while keeping `positions`/`deals` untouched)*.
- **`chart_comments`**: `id (UUID PK)`, `user_id`, `run_or_account_id`, `symbol`, `ts_utc`, `price`, `position_id (FK NULLABLE)`, `category ('question'|'bug'|'hypothesis'|'upgrade-idea')`, `body`, `diagnostic_reply`, `resolved (BOOLEAN DEFAULT false)`, `created_at`.
- **`tags`** & **`journal_tags`**: Many-to-many tagging.
- **`journal_attachments`**: `id (UUID PK)`, `journal_entry_id (FK)`, `file_path`, `mime_type`, `sha256`, `created_at`.

### F. Risk Rules, Trade Copier (§9A), Alerts & Strategy Lab
- **`risk_profiles`**:
  - `id (UUID PK)`, `account_id (FK UNIQUE)`, `max_risk_per_trade_pct`, `max_daily_loss_amount`, `max_open_exposure_lots`, `max_concurrent_positions`, `max_margin_utilization_pct`, `kill_switch_active (BOOLEAN DEFAULT false)`, `updated_at`.
- **`copy_rules`** *(§9A Trade Copying)*:
  - `id (UUID PK)`, `master_account_id (FK)`, `secondary_account_id (FK)`, `enabled (BOOLEAN DEFAULT false)`, `lot_multiplier (NUMERIC(10,4))`, `use_master_pip_sl_tp (BOOLEAN DEFAULT true)`, `symbol_map_json (JSONB)`, `max_slippage_pips`, `created_at`.
- **`copy_trade_executions`**:
  - `id (UUID PK)`, `copy_rule_id (FK)`, `master_deal_id`, `secondary_order_id`, `master_sl_pips`, `master_tp_pips`, `status ('pending'|'copied'|'rejected'|'skipped')`, `error_sanitized`, `created_at`.
- **`alerts`**: `id (UUID PK)`, `user_id`, `account_id`, `alert_type ('price'|'indicator'|'risk'|'drawdown')`, `condition_json (JSONB)`, `active`, `last_triggered_at`.
- **`backtest_runs`**: `id (UUID PK)`, `strategy_id (FK)`, `symbol`, `timeframe`, `start_utc`, `end_utc`, `is_out_of_sample`, `spread_model`, `commission_model`, `slippage_model`, `metrics_json (JSONB)`, `created_at`.

---

## 3. Redis Keyspace Design

| Key Pattern | Type | TTL | Purpose |
| :--- | :--- | :--- | :--- |
| `tih:tick:{provider}:{symbol}` | Hash / PubSub | 60s | Latest Bid/Ask/Last + timestamp + staleness check |
| `tih:killswitch:{account_id}` | String (`0`/`1`) | None | Sub-millisecond pre-trade order block check |
| `tih:ratelimit:myfxbook:{user_id}` | Counter | 24h | Prevents exceeding Myfxbook API daily/minute limits |
| `tih:analytics:summary:{account_id}` | JSON String | 30s | Cached dashboard KPIs invalidated on new deal ingest |

---

## 4. Migration & Idempotency Rules
- **Flyway** in Spring Boot manages all schema DDL (`db/migration/V1__init.sql`, `V2__timescaledb_hypertables.sql`, etc.).
- Every broker import runs inside a transaction keyed by `import_batch_id`; `ON CONFLICT (account_id, broker_deal_id) DO NOTHING` guarantees zero duplicate trades on re-imports or reconnects.
