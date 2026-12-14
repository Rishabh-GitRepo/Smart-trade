# Implementation Plan — Trade Intelligence Hub (TIH)

**Alignment:** Maps all 10 Milestones from [`morluto/rea` Discussion #7460](https://github.com/morluto/rea/discussions/7460) onto our multi-phase engineering workflow (each feature implemented, tested, security-reviewed, documented in `PROGRESS.md`, and committed before moving on).

---

## Baseline Already Present in Workspace
- `TradingView/src/` currently contains a standalone React 19 + TypeScript + Tailwind v4 + `lightweight-charts` v5.4.0 local **Bar Replay + Trade Reason Drawer + Chart Comment Pinning** prototype (`tsc -b && vite build` and 4 Vitest unit tests passing).
- **Phase 1 (Current):** Architecture, requirements, REA verification, database design, security model, and planning only (**no application code written in Phase 1**).

---

## Phased Roadmap (MVP = Phases 2–7 · Advanced = Phases 8–10)

### Phase 2 — Working Foundation & Native Infrastructure (Milestone 2 · **MVP**)
*Complexity: Medium · Prereq: Native PostgreSQL 16/17 (+ optional TimescaleDB) on `127.0.0.1:5432` and Memurai/Redis on `127.0.0.1:6379` (no temporary H2/in-memory DB fallbacks)*
1. **Feature 2.1 — Repo Layout & Native Configuration:** Organize Maven/Spring Boot + Python worker + React frontend layout (`frontend/`, `backend-api/`, `python-worker/`), keep `.env.example` / `.gitignore` updated, and verify native PostgreSQL & Redis connectivity before writing application code.
2. **Feature 2.2 — Native PostgreSQL (+ TimescaleDB) & Redis Verification:** Provision `tih_db` and `tih_app` role on native Windows PostgreSQL, verify `TIMESCALEDB_ENABLED` extension availability, and verify Memurai/Redis `PING` response on `127.0.0.1:6379`.
3. **Feature 2.3 — Spring Boot Core Shell (Java 21 / Maven):** Spring Boot 3.x app wired directly to native PostgreSQL + Redis, Flyway migrations (`V1`–`V2` from `DATABASE_DESIGN.md`), Spring Security JWT/session boundary, `/api/health` (checking real DB + Redis health), and integration tests against PostgreSQL.
4. **Feature 2.4 — Python Quant/MT5 Sidecar Shell:** FastAPI service skeleton (`uvicorn`) with internal shared-token auth, health endpoint, PostgreSQL/Redis connectivity, and `pytest` suite.
- **Phase 2 Acceptance Criteria:** Native PostgreSQL and Memurai/Redis are reachable on `127.0.0.1:5432` and `127.0.0.1:6379`; Flyway migrates cleanly against PostgreSQL; Spring Boot & Python `/health` endpoints report real `UP` status for DB and Redis; unauthenticated requests to protected endpoints return `401`.

### Phase 3 — Historical Data Ingestion & Myfxbook Analytics Engine (Milestone 3 · **MVP**)
*Complexity: High*
1. **Feature 3.1 — Idempotent MT5 Report Importer (HTML/CSV/XML):** Parses MT5 deal/order/cashflow statements, converts to canonical UTC + `BigDecimal`, deduplicates via `broker_deal_id`.
2. **Feature 3.2 — Position Reconstruction Engine:** Reconstructs logical positions from deals (handling partial fills, partial closes, reversals, commissions, swaps, and deposits/withdrawals separation).
3. **Feature 3.3 — Deterministic Analytics Calculator:** Unit-tested formulas for Net/Gross P&L, Return on Balance vs. Equity, Profit Factor, Expectancy, Max Drawdown ($ and %), Recovery Factor, Sharpe/Sortino, Consecutive Wins/Losses, and Dimensional Breakdowns.
4. **Feature 3.4 — Dashboard, Trade History & Analytics UI Screens:** Connect React screens to Spring Boot REST APIs with synthetic labeled sample dataset.
- **Phase 3 Acceptance Criteria:** Re-importing the same MT5 report yields zero duplicate deals; long/short P&L, partial closes, swaps, and drawdown pass unit tests against hand-calculated reference fixtures.

### Phase 4 — Automatic Trading Journal & Chart Comments Persistence (Milestone 4 · **MVP**)
*Complexity: Medium*
1. **Feature 4.1 — Auto-Draft Journal Generator:** Automatically creates `journal_entries` on closed/imported positions, flagging missing stop-losses and planned-vs-actual risk deviations.
2. **Feature 4.2 — Journal Revisions & Tagging:** Full CRUD for rationale, emotion/discipline checklist, tags, and immutable `journal_revisions` edit log (broker records remain read-only).
3. **Feature 4.3 — Backend-Persisted Chart Comments:** Migrate local `chart_comments` from `localStorage` to PostgreSQL API + Markdown/CSV export with PII redaction.
- **Phase 4 Acceptance Criteria:** Editing a journal entry records a diff in `journal_revisions` without altering `positions`/`deals`; missing SL rules are flagged deterministically.

### Phase 5 — Full TradingView-Inspired Charting & Strategy Lab Viewer (Milestone 5 · **MVP**)
*Complexity: High*
1. **Feature 5.1 — TimescaleDB Market Data Service:** `market_candles` hypertable + continuous aggregates (`1m`→`1D`) + data-integrity metadata (`provider`, `ts_utc`, `is_delayed`, `is_stale`, Bid/Ask separation).
2. **Feature 5.2 — Technical Indicator Library:** Python/TS indicator computations (EMA, SMA, RSI, MACD, Bollinger Bands, ATR, VWAP, Volume) with locally persisted versioned settings.
3. **Feature 5.3 — Chart Workspace & Drawings:** Upgrade existing `TradingChartCanvas` with multi-layout support, watchlists, symbol search, dark/light themes, horizontal/trendline drawing primitives, and Bar Replay streamed from backend.
4. **Feature 5.4 — Price & Indicator Alerts:** Configurable alert rules persisted in PostgreSQL + WebSocket toast notifications.
- **Phase 5 Acceptance Criteria:** Timeframe switches load from TimescaleDB aggregates; stale feeds display warning badge; replay cursor never leaks future candles or trades.

### Phase 6 — Read-Only MT5 & Exness Broker Connectivity (Milestone 6 · **MVP**)
*Complexity: Medium–High · Prereq: Windows host with Exness MT5 terminal logged in*
1. **Feature 6.1 — Python MT5 IPC Connector (Read-Only):** Connects to local `terminal64.exe` (`MetaTrader5` package), reads account info, symbols, open positions, orders, and historical deals; stores credential aliases in OS credential store only.
2. **Feature 6.2 — Outage Catch-Up & Redis Live Tick Stream:** Streams quotes over Redis Pub/Sub → Spring Boot WebSocket → React `lightweight-charts`; reconciles missed deals after reconnect.
3. **Feature 6.3 — Accounts & Connection Diagnostics Screen:** Shows live connection state, last sync, Exness server & `DEMO`/`LIVE` badge, data freshness, symbol suffix mapping, and sanitized errors.
- **Phase 6 Acceptance Criteria:** Live Exness Demo terminal sync matches MT5 terminal deal history 1:1; terminal disconnect marks UI `DISCONNECTED` within 5 seconds and recovers cleanly on restart.

### Phase 7 — Paper Trading Simulator & Pre-Trade Risk Guardrails (Milestone 7 · **MVP**)
*Complexity: Medium–High*
1. **Feature 7.1 — Paper Order Execution Engine:** Simulates Market, Limit, Stop, and Stop-Limit orders using live spread/slippage/margin rules.
2. **Feature 7.2 — Pre-Trade Risk Calculator & Kill Switch:** Enforces max risk/trade, max daily loss, max open exposure, max concurrent positions, min stop distance, and Redis-backed instant Global Kill Switch.
3. **Feature 7.3 — Positions & Risk UI Screen:** Live unrealized P&L, margin meter, and interactive order ticket with `DEMO` / `PAPER` badge.
- **Phase 7 Acceptance Criteria:** Orders breaching any risk limit or active kill switch are deterministically rejected and logged in `audit_events`.

### Phase 8 — Optional Live Execution & MT5 Trade Copier (Milestone 8 + §9A · **Advanced**)
*Complexity: High · Requires explicit security sign-off & user opt-in*
1. **Feature 8.1 — Opt-In Live Order Gate:** Two-step explicit confirmation modal + idempotency key + live broker order reconciliation.
2. **Feature 8.2 — Master → Secondary MT5 Trade Copier (§9A):** Copies trades from Master MT5 account to Secondary MT5 accounts using **Master SL/TP pip distance** converted to Secondary symbol specs and lot sizing.
- **Phase 8 Acceptance Criteria:** Duplicate clicks never submit twice; live orders cannot fire while `is_read_only=true` or kill switch active; copier SL/TP matches master pip distance within symbol tick rounding.

### Phase 9 — Grounded AI Research Assistant & Walk-Forward Strategy Lab (Milestone 9 · **Advanced**)
*Complexity: Medium–High*
1. **Feature 9.1 — Python Walk-Forward Backtester:** Out-of-sample splits, spread/commission/slippage modeling, lookahead-bias assertions.
2. **Feature 9.2 — Grounded AI Assistant:** Read-only tool queries citing real `trade_id`s, date ranges, and sample sizes; strict PII/account redaction and explicit user consent gate before any external LLM call.

### Phase 10 — Release Readiness, Optional Docker Packaging & REA Security Audit (Milestone 10 · **Advanced**)
*Complexity: Medium*
- Full regression + E2E suite, DB backup/restore drill, OWASP dependency checks, optional `docker-compose.yml` / container packaging for cloud/Linux deployment, REA `audit_release_exposure` + `analyze_javascript_application` bundle audit, and deployment runbooks.
