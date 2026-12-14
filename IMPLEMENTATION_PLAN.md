# Implementation Plan — 12-Phase Roadmap (TIH)

**Execution Policy:** No temporary DB fallbacks. Native Windows PostgreSQL (`127.0.0.1:5432`) and Memurai/Redis (`127.0.0.1:6379`) must be running before backend implementation. Docker Compose remains optional for Phase 12 deployment. Each feature follows: implement → test → verify → security/perf review → `PROGRESS.md` update → Git commit.

---

## Phase 1 — Project Foundation (Current — Ready for Plan Approval Once DB Installed)
*Complexity: Medium · Blocker: Native PostgreSQL (`5432`) & Memurai/Redis (`6379`) not yet installed/listening*
- **Feature 1.1 — Modular Monorepo Structure & Env Config:** Refactor existing Vite React app into `frontend/`, initialize `backend-api/` (Spring Boot 3.x, Java 21, Maven) and `python-worker/` (Python FastAPI), configure `.env` validation.
- **Feature 1.2 — PostgreSQL + Flyway & Redis Wiring:** Wire HikariCP + Flyway initial migration (`V1__foundation_auth.sql`) and Spring Data Redis + FastAPI health checks against native Windows services.
- **Feature 1.3 — Authentication, RBAC & Centralized Error Handling:** JWT + refresh session handling, password hashing (`BCrypt`), `@RestControllerAdvice` structured errors, correlation-ID logging, `/api/health` readiness endpoint.
- **Feature 1.4 — Frontend Shell & CI Pipeline:** Wire React frontend to `/api/health` & `/api/auth`, add GitHub Actions CI (`frontend` build/vitest, `backend-api` `mvn test`, `python-worker` `pytest`).
- **Acceptance Criteria:** Spring Boot, Python FastAPI, and React start cleanly; Postgres & Redis health checks return `UP`; auth integration tests pass; frontend communicates with backend over REST.

## Phase 2 — Market Data Engine (Binance Perpetuals: BTC/USDT, ETH/USDT, SOL/USDT)
*Complexity: High*
- **Feature 2.1:** Binance USD-M Futures REST historical OHLCV + funding rate ingestor with token-bucket rate limiting.
- **Feature 2.2:** Real-time WebSocket stream consumer with automatic exponential-backoff reconnection and Redis Pub/Sub broadcast.
- **Feature 2.3:** Missing candle & duplicate detection + automated historical gap backfill into PostgreSQL/TimescaleDB.
- **Acceptance Criteria:** Historical + live data remain gap-free, deduplicated, and auto-recover after simulated WS disconnects.

## Phase 3 — Trading Terminal and Charting
*Complexity: High*
- **Feature 3.1:** Wire existing `lightweight-charts` v5 canvas to live backend REST + WebSocket bars without duplicate candles or re-render leaks.
- **Feature 3.2:** Symbol search, watchlists (`BTC/USDT`, `ETH/USDT`, `SOL/USDT`), multi-timeframe switcher, saved local/DB settings.
- **Feature 3.3:** Technical indicators: Volume, EMA, SMA, RSI, MACD, ATR, **Fair Value Gap (FVG)**, **Trading Session & Killzone overlays**.
- **Feature 3.4:** Drawing tools (trendlines, horizontal levels, channels, Fib) + Bar Replay connected to historical DB.
- **Acceptance Criteria:** Smooth 60fps updates, zero duplicate bars or memory leaks over prolonged streaming.

## Phase 4 — Paper Trading Engine
*Complexity: High*
- **Feature 4.1:** Virtual accounts, Market/Limit/Stop order engine, SL/TP triggers, long/short position accounting.
- **Feature 4.2:** Fee, perpetual funding, and slippage simulation; idempotency keys; live realized/unrealized P&L & equity snapshots.
- **Acceptance Criteria:** Simulated fills reconcile with account balances; duplicate HTTP requests never create duplicate trades.

## Phase 5 — Risk and Trading Discipline Engine
*Complexity: High*
- **Feature 5.1:** Mandatory pre-trade questionnaire schema & API enforcement.
- **Feature 5.2:** Backend Risk Gate (R:R ratio, max risk/trade, daily loss, max drawdown, exposure caps, consecutive-loss cooldown, overtrading daily cap, session restrictions, Redis Kill Switch).
- **Acceptance Criteria:** Direct API order calls violating any rule are deterministically rejected with audit log entries.

## Phase 6 — Trading Journal and Portfolio Analytics
*Complexity: Medium–High*
- **Feature 6.1:** Auto-draft journal entries from paper/broker executions + manual notes, strategy tags, screenshots, chart comment persistence.
- **Feature 6.2:** Reconciled analytics API & UI (Win Rate, PF, Expectancy, Sharpe, Sortino, Max DD, Equity Curve, Session Breakdown, Calendar Heatmap, Discipline Score).
- **Acceptance Criteria:** Every portfolio KPI reconciles 1:1 with underlying fills and balance history.

## Phase 7 — Quantitative Research Engine (Python)
*Complexity: Very High*
- **Feature 7.1:** Event-driven backtester with strategy interface/registry, strict anti-lookahead data feed, cost/funding/slippage models.
- **Feature 7.2:** Walk-forward, out-of-sample, **Purged Cross-Validation**, Monte Carlo, parameter sensitivity, **Probability of Backtest Overfitting (PBO)**, and experiment tracking.
- **Acceptance Criteria:** Baseline strategy executes a reproducible end-to-end backtest with net-of-cost metrics stored in `backtest_experiments`.

## Phase 8 — Market Intelligence Engine
*Complexity: High*
- **Feature 8.1:** Regime, volatility, trend/momentum, and market-structure statistical classifiers.
- **Feature 8.2:** Strategy selection engine, statistical signal evaluation, calibrated probability estimates, and explicit uncertainty reporting.
- **Acceptance Criteria:** Evaluations report measurable OOS performance or explicitly report insufficient statistical evidence.

## Phase 9 — AI Trading Assistant
*Complexity: Medium–High*
- **Feature 9.1:** Read-only LLM tool-calling layer with strict prompt-injection defenses and PII redaction.
- **Feature 9.2:** Grounded trade/journal/questionnaire reviews, behavioral pattern detection, strategy comparisons, structured responses, and chart entry/SL/TP annotations.
- **Acceptance Criteria:** AI outputs cite verified DB records, never fabricate numbers, and cannot submit orders.

## Phase 10 — MT5, Exness & Broker Integration (Retained + §9A Trade Copier)
*Complexity: High*
- **Feature 10.1:** Windows `MetaTrader5` Python IPC connector + MT5 HTML/CSV report import + Exness account diagnostics.
- **Feature 10.2:** Read-only position/balance/equity sync and reconciliation engine against platform records.
- **Feature 10.3:** Retained §9A Multi-Account MT5 Trade Copier (Master → Secondary with pip-normalized SL/TP).
- **Acceptance Criteria:** Synced MT5/Exness records reconcile accurately; unsupported broker paths are explicitly marked unsupported.

## Phase 11 — Automated Trading
*Complexity: High*
- **Feature 11.1:** Strategy scheduler, signal pipeline, mandatory backend risk approval, idempotent execution, restart recovery, audit logs, manual approval workflow (paper default; live disabled until opt-in).
- **Acceptance Criteria:** Survives service restarts, WS drops, and duplicate events without unintended orders.

## Phase 12 — Production Readiness
*Complexity: Medium–High*
- Security & REA release exposure audits, load testing, DB index/Timescale tuning, monitoring, backup/restore drill, OS secrets management, optional `docker-compose.yml` deployment bundle, OpenAPI docs, E2E & failure-recovery tests, and final readiness report.
