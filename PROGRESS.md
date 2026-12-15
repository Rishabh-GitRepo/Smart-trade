# Project Progress Log (`PROGRESS.md`)

**Project:** Trade Intelligence Hub (TIH) — 12-Phase Roadmap + Retained MT5 & §9A Trade Copier  
**Deployment Mode:** Native Windows + WSL2 services (PostgreSQL 16.16 & Redis 7.0.15). Docker optional in Phase 12. No temporary DB fallbacks.

---

## Current Status Summary
- **Active Phase:** **Phase 6 — Trading Journal and Portfolio Analytics (In Progress)**
- **Completed in Phase 6:**
  - [x] **Feature 6.1 — Auto-Journaling Schema, Revision Audit, Chart Notes & Reconciled Analytics API:** Flyway `V5__journal_analytics.sql` (`journal_entries`, `journal_revisions`, `chart_comments`), `com.tih.core.journal` (`JournalDtos`, `JournalRepository` joining relationally via `fills -> orders -> pre_trade_questionnaires` by `position_id`, `JournalAnalyticsService`, `JournalController`), auto-drafting journal entries whenever paper positions close in `PaperExecutionService`, PNG/JPEG/WebP screenshot data URI validation (blocking unsafe HTML/SVG payloads), and 1:1 reconciled portfolio KPIs (`winRatePct`, `profitFactor`, `expectancyUsd`, `sharpeRatio`, `sortinoRatio`, `maxDrawdownPct`, `equityCurve`, `sessionBreakdown`, `calendarDays`, `avgDisciplineScore`).
    - Verified: `backend-api` `mvn.cmd test` **8/8 tests passed** (including `JournalAnalyticsIntegrationTest`).
- **Completed in Phase 5 (`5795508`):**
  - [x] **Feature 5.1 (`5fe797e`) — Risk Profile Schema, Pre-Trade Questionnaire & Backend Risk Gate:** Flyway `V4__risk_discipline.sql` (`risk_profiles`, `pre_trade_questionnaires`, `orders.questionnaire_id`), `com.tih.core.risk` (`RiskDtos`, `RiskRepository`, `RiskAuditLogger` with `REQUIRES_NEW` transaction for rejected attempts, `RiskDisciplineService`, `RiskDisciplineController`), Redis Emergency Kill Switch (`tih:killswitch:{accountId}`) & Consecutive-Loss Cooldown (`tih:cooldown:{accountId}` TTL), UTC session enforcement, daily trade/loss/drawdown/exposure caps, mandatory pre-trade questionnaire + R:R + SL risk validation inside `PaperExecutionService.placeOrder` (while permitting `reduceOnly` closes).
    - Verified: `backend-api` `mvn.cmd test` **7/7 tests passed** (including `RiskDisciplineIntegrationTest` and updated `PaperTradingIntegrationTest`).
  - [x] **Feature 5.2 — Pre-Trade Questionnaire Modal, Risk Rules Config & Kill Switch UI:** Extended `apiClient.ts` & `usePaperTrading.ts` with Risk & Discipline endpoints, added `PreTradeQuestionnaireModal` (directional SL/TP R:R check, setup thesis, invalidation condition, emotional state block), `RiskSettingsModal` (live daily trades/loss/drawdown/streak telemetry + editable rules & UTC session selector + cooldown reset), and wired Kill Switch toggle, Risk Rules badge, and mandatory Checklist gate into `PaperOrderTicket`.
    - Verified: `frontend` `pnpm.cmd run build` passed + `vitest run` **7/7 files, 21/21 tests passed**; `backend-api` `mvn.cmd test` **7/7 passed**; `python-worker` `pytest` **8/8 passed**; REA `audit_release_exposure` (`ev_c0955fb3...`): `0` exposed.
- **Completed in Phase 4 (`af1755e`):**
  - [x] **Feature 4.1 (`c4e20a6`) — Virtual Accounts, Orders, Positions, SL/TP & Perpetual Funding Engine:** Flyway `V3__paper_trading.sql` (`trading_accounts`, `positions` with partial unique open-position index, `orders` with `UNIQUE` `idempotency_key`, `fills`, `account_snapshots`), `com.tih.core.paper` (`PaperDtos`, `PaperRepository` with `SELECT ... FOR UPDATE`, `PaperExecutionService`, `PaperTradingController`), live Redis tick evaluation in `RedisMarketSubscriber`, `MARKET`/`LIMIT`/`STOP` order matching, Long/Short netting/flipping, SL/TP auto-triggers, taker/maker fee + slippage modeling, perpetual funding settlement, and CORS `Idempotency-Key` header allowance.
    - Verified: `backend-api` `mvn.cmd test` **6/6 tests passed** (including `PaperTradingIntegrationTest`).
  - [x] **Feature 4.2 — Paper Trading Client, Risk Sizing, Order Ticket & Portfolio Panel:** Added Paper REST clients in `apiClient.ts`, quantitative risk sizing & fee estimation in `utils/paperSizing.ts` + `paperSizing.test.ts`, double-submit guarded `usePaperTrading.ts` hook with client `Idempotency-Key`, `PaperOrderTicket` (BUY/SELL, MARKET/LIMIT/STOP, quick `0.5%`/`1%`/`2%` risk sizer, SL/TP, R:R preview, mark sync), `PaperPortfolioPanel` (Open Positions with live unrealized P&L + close, Orders + cancel, Fills, Closed Trades), and Entry/SL/TP chart price lines on `TradingChartCanvas`.
    - Verified: `frontend` `pnpm.cmd run build` passed + `vitest run` **7/7 files, 20/20 tests passed**; `backend-api` `mvn.cmd test` **6/6 passed**; `python-worker` `pytest` **8/8 passed**; REA `audit_release_exposure` on `frontend/dist` (`ev_f08bba03...`): `0` exposed.
- **Completed in Phase 3 (`b615b57`):**
  - [x] **Feature 3.1 (`cb76568`) — Technical Indicators & ICT Overlays Engine:** Causal indicator calculations (`utils/indicators.ts`: SMA, EMA, RSI, MACD, ATR, Fair Value Gaps with causal mitigation tracking, UTC Asia/London/NY Killzone session detector, persisted `IndicatorConfig`), `lightweight-charts` v5 custom series primitives (`ictPrimitives.ts`: `FvgBoxesPrimitive`, `KillzoneBandsPrimitive`) with clean detach/remove lifecycle, multi-pane indicator series (`schemaKey` prevents chart teardown on candle updates), Volume histogram toggle, and `IndicatorConfigModal`.
    - Verified: `pnpm.cmd run build` (`tsc -b && vite build`) passed; `pnpm.cmd test` (`vitest run`) **4 test files / 10 tests passed** (including 3 unit tests in `indicators.test.ts`).
  - [x] **Feature 3.2 (`9ce2606`) — Symbol Search, Watchlists, Multi-Timeframe REST & Live `/ws/market` Streaming:** Vite `/ws` proxy (`ws: true`), authenticated `/api/market/symbols` / `/candles` / `/funding-rates` client methods, `WatchlistSidebar` (`BTCUSDT`, `ETHUSDT`, `SOLUSDT` + symbol search + `Engine Replay`/`Live Market` mode toggle), multi-timeframe bar (`1m`, `5m`, `15m`, `1h`, `4h`, `1d`), exponential-backoff `/ws/market` hook with clean unmount teardown (`useLiveMarketFeed.ts`), duplicate-free candle merging (`utils/marketStream.ts`), and `WeakMap`-tracked incremental `series.update()` chart synchronization in `TradingChartCanvas`.
    - Verified: `pnpm.cmd run build` (`tsc -b && vite build`) passed; `pnpm.cmd test` (`vitest run`) **5 test files / 15 tests passed** (`marketStream.test.ts`, `apiClient.test.ts`).
  - [x] **Feature 3.3 (`774c3c7`) — Interactive Drawing Tools & Workspace Persistence:** `DrawingToolbar` (Cursor, Horizontal Level, Trend Line, Fib Retracement, Undo, Clear All, `Esc` cancel), `DrawingsPrimitive` (`lightweight-charts` v5 canvas renderer with crosshair draft preview and Fibonacci `0.382`–`0.618` golden zone fill), scoped `localStorage` persistence (`utils/drawings.ts` per `live:<symbol>:<tf>` or `replay:<runId>`), and clean primitive detach lifecycle.
    - Verified: `pnpm.cmd run build` (`tsc -b && vite build`) passed; `pnpm.cmd test` (`vitest run`) **6 test files / 17 tests passed** (including `drawings.test.ts`).
- **Phase 3 Verification Summary (2026-12-15):**
  - `frontend`: `pnpm.cmd run build` passed; `pnpm.cmd test` **6/6 files, 17/17 tests passed**.
  - `backend-api`: `mvn.cmd test` **5/5 tests passed** (incl. live-DB-safe `MarketDataIntegrationTest` and `MarketWebSocketIntegrationTest`).
  - `python-worker`: `pytest -v` **8/8 tests passed** (isolated `test_gap_detector.py` from live ingested rows).
  - REA `audit_release_exposure` on `frontend/dist` (`ev_c9368b6c...`): `exposed: 0`, `no_exposure_observed_in_assessed_checks: true`.
- **Completed in Phase 2:**
  - [x] **Feature 2.1 (`1b0b356`) — Market Data Schema & Symbol/Timeframe Registry:** Flyway `V2__market_data.sql` (`symbols`, `market_candles`, `funding_rates`, `data_gap_logs`; seeded `BTCUSDT`, `ETHUSDT`, `SOLUSDT` Binance perpetuals) and Spring Boot `/api/market/symbols`, `/candles`, `/funding-rates`.
  - [x] **Feature 2.2 (`db0fa91`) — Binance Perpetuals REST Ingestion & Rate Limiter:** `BinanceWeightRateLimiter` (`X-MBX-USED-WEIGHT-1M` + `429` backoff), `BinanceFuturesRestClient` (`/fapi/v1/klines`, `/fapi/v1/fundingRate`), idempotent PostgreSQL upserts, and `/internal/market/ingest/history` + `/funding`.
  - [x] **Feature 2.3 (`f9af31f`) — Missing Candle & Duplicate Detection + Gap Backfill:** `gap_detector.py` (`detect_gaps`, `count_duplicates`, `scan_and_backfill_gaps`), `/internal/market/gaps/repair`, and Spring Boot `GET /api/market/gaps`.
  - [x] **Feature 2.4 — Real-Time WebSocket Streamer, Reconnect Recovery & WS Relay:** `BinanceWsStreamer` (combined `kline` + `markPrice` frames, exponential-backoff reconnect + automatic gap recovery, Redis Pub/Sub `tih:pubsub:candles:*` + `tih:tick:*` + closed-bar PostgreSQL persistence), `/internal/market/stream/*`, and Spring Boot `/ws/market` relay (`MarketStreamHandler` + `RedisMarketSubscriber`).
    - Verified: `python-worker` `pytest` **8/8 passed**; `backend-api` `mvn test` **5/5 passed** (incl. `MarketWebSocketIntegrationTest`); `frontend` build + Vitest **7/7 passed**; live Binance REST sync verified `50` 15m bars + `5` funding rates with `0` gaps for `BTCUSDT`, `ETHUSDT`, `SOLUSDT`.
- **Completed in Phase 1:**
  - [x] **Feature 1.1 — Modular Monorepo Structure & Skeletons:** `frontend/` (React 19 + TS + Tailwind v4 + `lightweight-charts` v5.4.0), `backend-api/` (Spring Boot 3.4.4, Java 21, Maven), `python-worker/` (FastAPI + `.venv`).
  - [x] **Feature 1.2 — Native PostgreSQL 16 (+ Flyway) & Redis 7 Wiring:** PostgreSQL 16.16 (`tih_db` / `tih_app`) and password-protected Redis 7.0.15 running in WSL2 `Ubuntu-24.04` on `127.0.0.1:5432` and `127.0.0.1:6379`; Flyway `V1__foundation_auth.sql` (`users`, `user_sessions`, `audit_events`); strict UTC JDBC/JVM; live `/api/health` + `/health`.
  - [x] **Feature 1.3 — Authentication, RBAC & Centralized Error Handling:** JWT + BCrypt (`/api/auth/register`, `login`, `refresh`, `logout`, `me`), `TRADER`/`ADMIN` RBAC (`/api/admin/**`), `CorrelationIdFilter` MDC logging, `@RestControllerAdvice` sanitized errors, `audit_events`, and `X-Internal-Token` guard on `python-worker`.
  - [x] **Feature 1.4 — Frontend Integration, CI & Release Audit:** Vite `/api` proxy, `apiClient.ts`, `AuthStatusModal` + live backend health pill in `TopToolbar`, `.github/workflows/ci.yml`, REA `audit_release_exposure` on `frontend/dist` (`0` exposed findings), and live 3-service E2E smoke test.

---

## Phase 1 Verification Summary (2026-12-15)
- **Frontend:** `pnpm.cmd run build` (`tsc -b && vite build`) passed; `pnpm.cmd test` (`vitest run`) **3 test files / 7 tests passed**.
- **Backend (`backend-api/`):** `mvn test` **3 test classes / 3 tests passed** (`AuthIntegrationTest`, `DatabaseAndRedisIntegrationTest`, `HealthControllerTest`).
- **Python Worker (`python-worker/`):** `pytest -v` **2/2 passed** (`test_health_reports_live_postgres_and_redis`, `test_internal_endpoint_requires_valid_token`).
- **Live 3-Service Smoke Test:** `127.0.0.1:5173/` (`200`), `127.0.0.1:8090/health` (`200 UP`), `127.0.0.1:8080/api/health` (`200 UP`), `127.0.0.1:5173/api/health` Vite proxy (`200 UP`), `/api/auth/register` → `/api/auth/me` (`200 OK`) → `/api/auth/logout` (`204 No Content`).
- **REA Release Exposure Audit:** `audit_release_exposure` (`ev_d32758e2...`) on `frontend/dist` reported `exposed: 0`, `no_exposure_observed_in_assessed_checks: true`.

---

## Technical Debt & Unresolved Non-Blocking Items
1. **TimescaleDB Extension:** PostgreSQL 16.16 is active and production-compatible; `timescaledb` extension is not yet installed inside WSL2 Postgres (`TIMESCALEDB_ENABLED=false` in `.env`). Hypertable migration can be added when TimescaleDB apt package is enabled.
2. **Docker Compose:** Deferred per user decision ("no docker fine"); optional container packaging scheduled for Phase 12.
3. **JWT Access Token Storage in Frontend:** Kept in React memory only during Phase 1 (auto-clears on refresh); persistent silent refresh via `HttpOnly` cookie or secure storage can be hardened in Phase 12.
4. **WSL2 Service Keepalive:** PostgreSQL 16 and Redis 7 run inside WSL2 `Ubuntu-24.04`, which auto-stops if no WSL session stays open. Keep a background WSL keepalive running during dev.
