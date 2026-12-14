# Requirements Specification — Trade Intelligence Hub (TIH)

**Sources:** [`morluto/rea` Discussion #7460](https://github.com/morluto/rea/discussions/7460) + Approved **12-Phase Roadmap** (Binance Perps First · Native Windows PostgreSQL/Redis · Retained MT5 & §9A Trade Copier)  
**Target Stack:** React + TypeScript + Tailwind CSS + Lightweight Charts · Spring Boot (Java 21, Maven) · Python 3 Quant & MT5 Sidecar · PostgreSQL + TimescaleDB · Redis/Memurai · WebSocket · (Docker optional in Phase 12)

---

## 1. Core Operating Principles

1. **Authorized Interfaces Only:** Prefer documented APIs, official SDKs, and Apache-2.0 `lightweight-charts`. Never scrape private portals or imitate proprietary TradingView/Myfxbook assets.
2. **Zero Credential Exposure:** Never store exchange/broker passwords, API keys, OTPs, or secrets in source code, logs, screenshots, or unencrypted configs.
3. **Backend-Enforced Risk & Discipline:** Mandatory pre-trade questionnaires, risk caps, cooldowns, session rules, and the kill switch must be enforced on the Spring Boot backend, never UI-only.
4. **Statistical Honesty & No Look-Ahead:** Prevent look-ahead bias and data leakage in backtests; validate statistical baselines before complex ML; AI must never fabricate prices/probabilities or execute autonomous trades.
5. **Default to Paper Trading:** Live broker execution stays disabled until Phase 10/11 verification and explicit manual approval.

---

## 2. Functional Requirements by Phase

### Phase 1 — Project Foundation
- **FR-1.1** Modular repository structure (`frontend/`, `backend-api/`, `python-worker/`).
- **FR-1.2** React TypeScript frontend, Spring Boot (Java 21) backend, Python FastAPI quant skeleton.
- **FR-1.3** Native PostgreSQL (+ TimescaleDB) & Redis/Memurai connectivity (no temporary DB fallbacks), JWT/RBAC auth, environment config (`.env`), centralized logging/exception handling, `/health` checks, CI pipeline.

### Phase 2 — Binance Market Data Engine
- **FR-2.1** Binance perpetual futures integration initially supporting **`BTC/USDT`**, **`ETH/USDT`**, and **`SOL/USDT`**.
- **FR-2.2** Historical OHLCV ingestion, real-time WebSocket candle/tick streaming, and funding rate ingestion.
- **FR-2.3** TimescaleDB/PostgreSQL historical storage, symbol/timeframe management, automatic WS reconnection, rate limiting, and missing/duplicate candle detection & gap backfill.

### Phase 3 — Trading Terminal & Charting
- **FR-3.1** Original TradingView-inspired UI: candlesticks, multiple timeframes, symbol search, watchlists, crosshair, zoom/pan, real-time candle updates without memory leaks/re-render storms/duplicate bars.
- **FR-3.2** Indicators & overlays: Volume, RSI, EMA, MACD, ATR, **Fair Value Gap (FVG)**, **Trading Session & Killzone** overlays, configurable indicator settings, drawing tools, and Bar Replay.

### Phase 4 — Paper Trading Engine
- **FR-4.1** Virtual trading accounts with market, limit, and stop orders, full order lifecycle, long/short positions, position sizing, SL/TP.
- **FR-4.2** Fees, perpetual **funding**, and slippage simulation; realized & unrealized P&L; order history; account equity tracking; idempotent order submission.

### Phase 5 — Risk & Trading Discipline Engine (Backend-Enforced)
- **FR-5.1** **Mandatory pre-trade questionnaire** persisted & validated before order acceptance.
- **FR-5.2** Risk-to-reward validation, max risk per trade, daily loss limit, max drawdown limit, position exposure limits.
- **FR-5.3** **Consecutive-loss cooldown**, **overtrading prevention**, **trading session restrictions**, and **emergency kill switch** (enforced in Spring Boot API even on direct HTTP calls).

### Phase 6 — Trading Journal & Portfolio Analytics
- **FR-6.1** Automatic trade journaling from executions, manual notes, trade screenshots, strategy tagging, and trading session analysis.
- **FR-6.2** Reconciled metrics: Win rate, Profit Factor, Expectancy, Sharpe & Sortino ratios, Max Drawdown, Equity curve, **Calendar-based performance**, and **Trading Discipline Score**.

### Phase 7 — Quantitative Research Engine (Python)
- **FR-7.1** Event-driven backtesting with pluggable strategy interface & registry, historical data validation, transaction cost, funding, and slippage modeling.
- **FR-7.2** Rigor controls: Walk-forward validation, out-of-sample testing, **Purged Cross-Validation**, Monte Carlo simulations, parameter sensitivity analysis, **Probability of Backtest Overfitting (PBO)**, reproducible experiment tracking, and strict anti-look-ahead guards.

### Phase 8 — Market Intelligence Engine
- **FR-8.1** Market regime detection, volatility analysis, trend & momentum classification, market structure analysis.
- **FR-8.2** Strategy selection engine, statistical signal evaluation, calibrated probability estimation, explicit confidence & uncertainty reporting (statistical baselines required before complex ML).

### Phase 9 — AI Trading Assistant
- **FR-9.1** Grounded LLM tool calling (read-only verified DB data), market data analysis, trade explanation generation, journal reviews, behavioral pattern detection, strategy comparison, and pre-trade questionnaire analysis.
- **FR-9.2** Chart annotations (entry, SL, TP), structured JSON responses, prompt-injection protection, explicit user consent before external LLM transmission, and zero autonomous order execution.

### Phase 10 — MT5, Exness & Broker Integration (Retained + §9A Trade Copier)
- **FR-10.1** Official Windows MT5 Python IPC connector + MT5 HTML/CSV report import + Exness account/server routing (`DEMO`/`LIVE` isolation).
- **FR-10.2** Read-only position, trade history, balance/equity synchronization, connection health monitoring, and reconciliation engine.
- **FR-10.3** **Retained §9A Multi-Account MT5 Trade Copier:** Master → Secondary account copying with **pip-normalized SL/TP** mapped to secondary symbol specs and lot scaling (gated behind paper validation & opt-in).

### Phase 11 — Automated Trading
- **FR-11.1** Strategy scheduling, signal processing, execution orchestration, mandatory risk-engine approval, idempotent order reconciliation, emergency shutdown, immutable audit logs, and manual approval workflow.
- **FR-11.2** Defaults to paper trading; live execution disabled until explicit authorization and independent validation.

### Phase 12 — Production Readiness
- **FR-12.1** Security auditing (including REA `audit_release_exposure`), load testing, DB indexing/optimization, observability, backup/recovery, secrets management, CI/CD, optional Docker deployment packaging, OpenAPI docs, E2E & failure-recovery testing, and final readiness report.

---

## 3. MVP vs. Advanced Phases
- **Core Platform MVP (Phases 1–6):** Foundation, Binance BTC/ETH/SOL market data, full Charting UI (incl. FVG & Killzones), Paper Trading, Backend Risk/Discipline (Questionnaire + Kill Switch), and Journal/Analytics.
- **Quant, AI, Broker & Live Automation (Phases 7–12):** Event-driven backtester & PBO, Market Intelligence, AI Assistant, MT5/Exness + Trade Copier (§9A), Automated Trading, and Production Readiness.
