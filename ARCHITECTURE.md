# System Architecture — Trade Intelligence Hub (TIH)

## 1. Architectural Strategy

TIH uses a **modular monolith + specialized sidecar** architecture running **natively on Windows 11** for local development (with Docker kept optional for future cloud/Linux deployment, avoiding Windows-to-Docker IPC issues with MT5):

1. **Frontend Workstation (`web-ui`)** — React 19 + TypeScript + Tailwind CSS + `lightweight-charts` v5 (Apache-2.0). Renders 60fps financial charts, Bar Replay, Trade Reason Inspectors, Myfxbook-style analytics, Journal, and Risk/Order tickets.
2. **Core Application & API Gateway (`core-api`)** — **Spring Boot 3.4+ (Java 21, Maven)**. Owns authentication, RBAC, PostgreSQL/TimescaleDB persistence, idempotent order/trade accounting (`BigDecimal`), risk-guardrail enforcement, WebSocket fan-out (STOMP / raw WS), audit trails, and Redis integration.
3. **Python Quant & Broker Bridge (`quant-mt5-worker`)** — **Python FastAPI / Worker**. Runs natively on Windows so it can communicate directly over local IPC with MetaTrader 5 (`terminal64.exe`) and run quantitative research:
   - **Windows MT5 Local IPC (`MetaTrader5` PyPI package)** + MT5 HTML/CSV/XML report parsing + Exness Web API adapter.
   - **Quantitative Research & Strategy Lab** (`pandas`/`polars`/`numpy`/`scipy`) for indicators, backtesting, out-of-sample walk-forward validation, Monte Carlo/drawdown math, and read-only grounded AI query tools.
4. **Data & Messaging Tier (Native Windows Services; Zero Temporary DB Fallbacks)** — **Native PostgreSQL 16/17 (+ TimescaleDB)** on `127.0.0.1:5432` (production-compatible schema via Flyway; TimescaleDB hypertables enabled when extension is installed) + **Native Memurai / Redis** on `127.0.0.1:6379` (pub/sub tick bus, session/rate-limit state, indicator/analytics cache, distributed kill-switch flag). Docker Compose remains an optional deployment packaging target for Phase 10.

---

## 2. High-Level System Architecture Diagram

```mermaid
flowchart TB
    User["Trader / Quant Researcher (Browser)"]
    UI["Frontend: React + TypeScript + Tailwind + Lightweight Charts v5"]

    subgraph Core["Spring Boot Core API (Java 21 / Maven)"]
        Auth["Auth & Session / RBAC"]
        REST["REST Controllers (Accounts, Analytics, Journal, Orders, Replay)"]
        WS["WebSocket Hub (Live Ticks, Positions, Alerts, Copy Events)"]
        Risk["Pre-Trade Risk Engine & Kill Switch"]
        Copier["MT5 Trade Copier Orchestrator (Master -> Secondary)"]
        Ingest["Idempotent Trade & Deal Ledger (BigDecimal)"]
        Audit["Immutable Audit Trail & Redaction Filter"]
    end

    subgraph PySidecar["Python Quant & Broker Worker (FastAPI / Async)"]
        MT5Bridge["MT5 Windows IPC Connector (Read-Only Default)"]
        ReportParser["MT5 Report Importer (HTML / CSV / XML)"]
        ExnessAdapter["Exness Official Web API / MetaApi Adapter (Optional)"]
        MyfxAdapter["Myfxbook REST Sync (Throttled / Cached)"]
        QuantLab["Strategy Lab Backtester (Walk-Forward, Slippage, No-Lookahead)"]
        AIAssistant["Grounded AI Research Service (Read-Only Tool Queries)"]
    end

    subgraph Storage["Data & Cache Infrastructure (Native Windows Services; Docker Optional)"]
        PG["PostgreSQL 16/17 + TimescaleDB (127.0.0.1:5432)"]
        Redis["Memurai / Redis 7 (127.0.0.1:6379)"]
        Vault["OS Credential Store / Encrypted Secrets Vault"]
    end

    MT5["Local Exness MT5 Terminal (Windows terminal64.exe)"]
    LLM["External LLM API (Opt-in Only, Redacted)"]

    User <--> UI
    UI <-->|HTTPS REST| REST
    UI <-->|WSS Stream| WS

    REST --> Auth
    REST --> Risk
    REST --> Ingest
    Risk --> Copier
    Ingest --> Audit

    Core <-->|JDBC / Flyway| PG
    Core <-->|Lettuce / PubSub| Redis
    Core <-->|Internal mTLS/Token HTTP + WS| PySidecar

    MT5Bridge <-->|Local Windows IPC| MT5
    PySidecar -->|Read/Write Time-Series| PG
    PySidecar -->|Publish Ticks & Events| Redis
    PySidecar -->|Read Secrets Only in Memory| Vault
    AIAssistant -.->|Explicit User Consent Only| LLM
```

---

## 3. Core Data Flows

### Flow A: Market Data, Charting & Bar Replay
1. **Live Quotes / Candles:** `MT5Bridge` (or approved Exness feed) streams quotes/bars → publishes normalized `{provider, symbol, timeframe, ts_utc, bid, ask, ohlcv, is_delayed, is_stale}` to **Redis Pub/Sub** and batches historical bars into **TimescaleDB `market_candles`**.
2. **Chart Display:** `core-api` WebSocket hub pushes live bar updates to `web-ui` (`lightweight-charts`). Broker Bid/Ask lines remain explicitly labeled and separate from chart candle feed provider metadata.
3. **Bar Replay:** `web-ui` fetches bounded historical slice `[t_0 .. t_N]` (or steps via WebSocket) and advances a local replay cursor `k`, strictly slicing `bars[0..k]` and `trades[exit <= t_k]` so zero future-bar leakage occurs.

### Flow B: Trade Ingestion, Ledger Accounting & Auto-Journal
1. **Sync / Import:** `MT5Bridge` polls deals/orders/positions (or `ReportParser` parses MT5 `.html`/`.csv` statements) → sends normalized payload to `core-api` `Ingest`.
2. **Idempotent Deduplication:** `core-api` deduplicates by `(account_id, broker_deal_id)` and reconstructs logical **Positions** from **Orders** and **Deals** (correctly handling partial fills, partial closes, reversals, commissions, swaps, and deposit/withdrawal cashflows).
3. **Auto-Journal Draft:** Each closed or newly opened position triggers an automatic `journal_entries` draft linking indicator snapshots at `entry_time`, planned SL/TP, and rule violation checks (e.g., missing SL). Immutable raw broker fields live in `broker_deals`/`broker_positions`, while user notes/tags live in `journal_entries` + `journal_revisions`.

### Flow C: Pre-Trade Risk, Execution & Master → Secondary Trade Copying (§7 & §9A)
1. **Ticket Validation:** User submits order ticket (`DEMO` or `LIVE` banner enforced) → `Risk` validates kill-switch flag (Redis), max risk %, daily loss cap, concurrent positions, margin, symbol lot steps, and min stop distance.
2. **Confirmation Gate:** For `LIVE` accounts, `core-api` creates a short-lived `order_intent` requiring explicit second-step confirmation + idempotency key before dispatching to `MT5Bridge`.
3. **Trade Copier (§9A):** When a Master MT5 account executes an entry/modification/close:
   - Master SL/TP distance is converted to **pips** (`|entry - sl| / master_pip_size`).
   - Secondary account target SL/TP is computed from **secondary execution price ± (master_pip_distance × secondary_pip_size)**, respecting secondary symbol suffix (`EURUSDm` vs `EURUSD`), tick rounding, min stop distance, and lot-size risk scaling.
   - All copy legs are tracked in `copy_trade_executions` with failure alerts if any secondary leg rejects.

### Flow D: Grounded AI Research & Backtest Lab (§10)
1. User asks a research question or clicks **"Explain This Trade"** on a chart marker.
2. `AIAssistant` executes **parameterized read-only queries** against PostgreSQL/TimescaleDB (never raw SQL from LLM output) and attaches exact `trade_id`s, date range, sample size $N$, and formula definitions.
3. External LLM calls are disabled by default; when enabled with explicit user consent, PII and broker account numbers are redacted before transmission.

---

## 4. Integration Feasibility Matrix

| Platform | Integration Route | Feasibility | Commercial / Licensing Constraint | Technical Limitations & Risks |
| :--- | :--- | :--- | :--- | :--- |
| **TradingView (UI)** | **`lightweight-charts` v5 (Apache-2.0)** + custom React/TS overlays | **High (Recommended)** | Free for commercial/personal use under Apache-2.0 (retain attribution). | No built-in indicators, drawing toolbar, or Strategy Tester UI; must build them ourselves (already started in `TradingView/src/`). |
| **TradingView (Full Library)** | Commercial Charting Library / Advanced Charts | **Conditional** | Proprietary paid commercial license (application & contract with TradingView required). | Overkill for MVP; blocked without signed TradingView vendor agreement. |
| **MetaTrader 5 (MT5)** | **Local Windows `MetaTrader5` Python IPC** + **HTML/CSV Report Import** | **High (Windows) / Medium (Linux)** | Free proprietary MetaQuotes software; requires licensed broker account (e.g., Exness); EULA restricts binary RE. | Official `MetaTrader5` PyPI lib **only runs on Windows** with `terminal64.exe` open & logged in; Docker/Linux requires Wine + RPyC bridge (`mt5linux`) which adds fragility; Python 3.14 wheel availability must be checked. |
| **Exness** | **Exness MT5 Servers** (via MT5 IPC) OR **Official Exness Web API** OR **MetaApi (3rd party)** | **High (via MT5) / Medium (Web API)** | Official Exness Web API requires verified Exness API-compatible account (stocks/indices restricted); MetaApi is paid 3rd-party SaaS. | No undocumented REST scraping allowed; Exness symbol suffixes (`.m`, `pro`) and exact server names (`Exness-MT5Real*` / `Exness-MT5Trial*`) vary per account. |
| **Myfxbook** | **Official Myfxbook REST JSON API** (optional read-only sync/import) | **Low–Medium** | Free API prohibits commercial scraping/redistribution; tiered rate limits (e.g., ~100 req/24h on free community outlook). | REST polling only (no WebSocket), opaque `"Too many requests"` throttling, and session login/logout lock issues if sessions aren't cleanly closed. **Better to compute analytics locally in TIH than depend on Myfxbook API.** |

---

## 5. Module Dependency Map

```text
web-ui (React + TS + Lightweight Charts)
  └── depends on ──> core-api (Spring Boot REST + WebSocket contracts)

core-api (Spring Boot Java 21)
  ├── depends on ──> PostgreSQL + TimescaleDB (Flyway migrations, JPA/jOOQ)
  ├── depends on ──> Redis (cache, pub/sub, kill switch)
  └── calls ───────> quant-mt5-worker (internal REST/WS contract)

quant-mt5-worker (Python 3)
  ├── depends on ──> MetaTrader5 IPC (optional Windows host service)
  ├── depends on ──> PostgreSQL + TimescaleDB (bulk candle/backtest writes)
  ├── depends on ──> Redis (quote/tick publisher)
  └── optional ────> External LLM Provider (consent-gated, redacted)
```

---

## 6. Estimated Implementation Complexity

| Subsystem | Complexity | Rationale |
| :--- | :--- | :--- |
| **Core Ledger, Accounting & Myfxbook Metrics** | **High** | Partial closes, reversals, swaps, multi-currency conversion, and separating cashflows from equity drawdown have subtle edge cases. |
| **Charting UI + Indicators + Replay + Drawings** | **High** | `lightweight-charts` handles canvas rendering, but indicators, drawing tools, synced crosshairs, and workspace persistence require careful state engineering. |
| **MT5 Windows IPC + Outage Reconciliation** | **Medium–High** | IPC itself is simple, but reconnect catch-up, Windows-only host boundary, and symbol-spec normalization require defensive handling. |
| **Trade Copier (Master → Secondary, Pip SL/TP)** | **High** | Cross-account latency, symbol suffix mapping, lot rounding, partial fills, and failure rollback are race-condition sensitive. |
| **Strategy Lab Backtester (No-Lookahead)** | **High** | Preventing lookahead bias, modeling intrabar SL/TP ordering, spreads, and walk-forward splits requires strict mathematical rigor. |
| **Grounded AI Assistant** | **Medium** | Safe read-only SQL/service tool binding + citation formatting + PII redaction is straightforward once analytics queries exist. |
