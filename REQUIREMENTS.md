# Requirements Specification — Trade Intelligence Hub (TIH)

**Reference Source:** [`morluto/rea` Discussion #7460 — *"I Want Combine Tradingview+MT5+Myfxbook (Journal)"*](https://github.com/morluto/rea/discussions/7460)  
**Working Name:** Trade Intelligence Hub (TIH)  
**Target Stack:** React + TypeScript + Tailwind CSS + Lightweight Charts · Spring Boot (Java 21) · Python Quant & MT5 Worker · PostgreSQL + TimescaleDB · Redis · WebSocket · Docker  

---

## 1. Core Operating Principles (Non-Negotiable Constraints)

1. **Authorized & Official Interfaces First:** Prefer documented APIs, official SDKs, supported broker protocols, and legal open-source libraries. Never scrape private broker portals or imitate TradingView/Myfxbook branding.
2. **Zero Credential Exposure:** Never store broker passwords, OTPs, recovery codes, or API secrets in source code, logs, screenshots, or unencrypted configuration files.
3. **Human-in-the-Loop Execution:** Read-only by default. Live trading remains disabled until paper-trading validation, risk checks, and an explicit multi-field confirmation workflow pass.
4. **No Fabricated Data:** Never invent historical trades, market prices, account metrics, or test/integration verification results. Synthetic sample datasets must be explicitly labeled as synthetic.
5. **Deterministic Financial Math:** Use UTC timestamps, explicit account currency, decimal-safe numeric types (`NUMERIC`/`BigDecimal`/`Decimal`), and unit-tested formulas that separate deposits/withdrawals from trading P&L.

---

## 2. Functional Requirements (Extracted from Discussion #7460)

### FR-1: TradingView-Inspired Charting & Market Analysis (§4)
- **FR-1.1 Chart Types:** Candlestick, OHLC, line, area, and volume charts.
- **FR-1.2 Timeframes:** Multi-timeframe support from tick data (where supported by datafeed) through `1m`, `5m`, `15m`, `1h`, `4h`, `1D`, `1W`, `1M`.
- **FR-1.3 Interaction:** Zoom, pan, crosshair, synchronized multi-pane cursors, price/time scale controls, configurable light/dark themes.
- **FR-1.4 Layouts & Watchlists:** Multiple chart layouts, local workspace persistence, watchlists, symbol search, and Exness instrument metadata.
- **FR-1.5 Technical Indicators:** Built-in EMA, SMA, RSI, MACD, Bollinger Bands, ATR, VWAP, and Volume indicators; plus a custom indicator interface with locally saved versioned indicator settings.
- **FR-1.6 Drawing Tools & Alerts:** Trend lines, horizontal levels, channels, Fibonacci retracements, annotations; configurable alerts on price, indicator values, and custom conditions.
- **FR-1.7 Bar Replay:** Historical candle replay (where supported by data source) with play/pause/step controls.
- **FR-1.8 Data Integrity Labels:** Show market-data provider name and timestamp; clearly distinguish live, delayed, missing, and stale feeds; handle timezones/DST/sessions/market closures; separate broker Bid/Ask from chart-provider prices.

### FR-2: MetaTrader 5 (MT5) Account Connectivity (§5)
- **FR-2.1 Connection Modes:** Support local Windows `MetaTrader5` Python IPC connector, approved broker bridge/API, and fallback read-only MT5 HTML/CSV/XML report import when live terminal connectivity is unavailable.
- **FR-2.2 Account Telemetry:** Connection health, login status, broker server, account currency, leverage, balance, equity, free margin, used margin, margin level.
- **FR-2.3 Trading State Sync:** Open positions, pending orders, deal history, closed trades, symbol specifications (tick size, contract size, volume step/min/max), spread, commission, swap, slippage, realized/unrealized P&L.
- **FR-2.4 Resilience & Multi-Account:** Reconnection/catch-up sync after outages; explicit account selector keeping multi-account data strictly isolated.

### FR-3: Exness Broker Integration (§6)
- **FR-3.1 Account Verification & Routing:** Detect account type (Exness MT5 vs. Exness Web API-compatible account), environment (`DEMO` vs. `LIVE`), exact server identifier (e.g., `Exness-MT5Trial*` / `Exness-MT5Real*`), and symbol suffixes (e.g., `.m`, `pro`).
- **FR-3.2 Connection Diagnostics Screen:** Display connection state, last successful sync timestamp, broker server/account type, data freshness, missing permissions/unsupported operations, and sanitized error messages.
- **FR-3.3 Graceful Offline Fallback:** If live Exness connectivity is unavailable or unsupported, explicitly mark account as disconnected and allow MT5 report import.

### FR-4: Order Management & Pre-Trade Risk Controls (§7)
- **FR-4.1 Order Types:** Market, limit, stop, and stop-limit orders (gated by connected broker capability).
- **FR-4.2 Pre-Trade Ticket & Validation:** Display instrument, side, volume, order type, entry/trigger, SL, TP, estimated spread/commission/swap/margin impact/potential loss; validate trading permissions, volume steps, minimum stop distance, margin, and prominent **`DEMO` vs. `LIVE`** badge.
- **FR-4.3 Execution Safety:** Explicit user confirmation on every live order, idempotency keys to prevent duplicate submissions, full order lifecycle reconciliation (rejected, partially filled, cancelled, filled).
- **FR-4.4 Configurable Risk Guardrails:** Max risk per trade, max daily realized/unrealized loss, max open exposure, max concurrent positions, max leverage/margin utilization, and a **Global Kill Switch** blocking new orders.

### FR-5: Myfxbook-Inspired Performance Analytics Engine (§8)
- **FR-5.1 Core Metrics:** Starting/ending balance, equity curve, drawdown curve, net/gross profit & loss, return on balance vs. equity, profit factor, win/loss rate, avg win/loss, avg R:R, expectancy, max drawdown ($ and %), recovery factor, Sharpe & Sortino ratios, consecutive wins/losses, avg trade duration, commissions/swaps/costs, and cashflow isolation (deposits/withdrawals excluded from trading return).
- **FR-5.2 Dimensional Breakdowns:** By instrument/asset class, long vs. short, trading session/day/hour, holding duration, strategy/setup, risk bucket/size, market regime/volatility, broker/account, manual vs. automated, and planned vs. actual execution.
- **FR-5.3 Time-Series & Distribution Analytics:** Daily/weekly/monthly/quarterly/annual returns, peak-to-trough drawdown, drawdown/recovery duration, return distributions, rolling statistics, trade clustering/concentration risk, benchmark comparison.
- **FR-5.4 Accounting Accuracy:** Distinguish orders, deals, and positions; prevent double-counting partial closes, commissions, or reversals.

### FR-6: Automatic Trading Journal (§9)
- **FR-6.1 Rich Trade Entries:** Auto-generated draft per logical trade/position with trade/broker IDs, instrument, side, qty, timestamps, entry/exit/SL/TP, planned risk vs. realized P&L, setup/strategy/timeframe, market conditions/indicator snapshot, entry/exit rationale, planned vs. actual execution, permissioned screenshots, emotional state/discipline checklist, rule violations, lessons learned, tags, attachments, and editable AI review.
- **FR-6.2 Behavioral & Audit Integrity:** Match partial fills/closes accurately; flag missing SL or risk deviations; allow user edits while preserving immutable original broker records and journal edit history; label inferred emotions/setups as hypotheses.

### FR-7: Trade Copying Mechanism (§9A)
- **FR-7.1 Multi-Account Copy:** Support multiple MT5 accounts with Master → Secondary account trade copying on setup.
- **FR-7.2 Pip-Normalized SL/TP:** Calculate and copy Stop Loss and Take Profit to secondary accounts using the **pip distance** of the master account's SL/TP (adjusted for secondary account contract/lot sizing and symbol specs).

### FR-8: AI Trade Review, Research Assistant & Strategy Lab (§10)
- **FR-8.1 Grounded Q&A:** Answer portfolio/journal questions (best expectancy setups, drawdown contributors, cost erosion, session splits, SL deviations, rule correlations, period-over-period shifts, unreviewed entries) by querying real DB records, showing date ranges, formulas, cited Trade/Journal IDs, and separating facts from hypotheses.
- **FR-8.2 Strict AI Guardrails:** Disclose small sample sizes/uncertainty; never promise profits; **never execute trades autonomously**; require explicit user consent before sending trading/account data to external LLM providers.
- **FR-8.3 Strategy Lab (Backtesting):** Backtesting and strategy comparisons with out-of-sample validation, realistic spread/commission/slippage modeling, and safeguards against look-ahead bias and overfitting.

### FR-9: Workstation UI Screens (§14)
10 core screens with responsive layout, keyboard accessibility, explicit currency/timezone formatting, and clear error states:
1. `Dashboard` · 2. `Charts` · 3. `Accounts` · 4. `Positions` · 5. `Trade History` · 6. `Analytics` · 7. `Journal` · 8. `Strategy Lab` · 9. `Alerts` · 10. `Settings`.

---

## 3. Non-Functional Requirements (NFRs)

| Category | Requirement | Target / Enforcement |
| :--- | :--- | :--- |
| **Security & Privacy** | Encryption in transit (TLS) & at rest (OS keychain / encrypted secrets vault); zero credentials in logs/exports; PII & account-number redaction; parameterized SQL; RBAC/least privilege; session timeout & explicit logout; audit trail for account/order mutations. | Verified before Milestone 8 (Live) |
| **Data Integrity** | Idempotent ingestion (unique broker deal/order keys); UTC storage; `NUMERIC(18,8)` for prices/volumes and `NUMERIC(18,4)` for money; immutable raw broker records separate from editable journal records. | Enforced at DB schema + ingestion service |
| **Performance & Latency** | 60fps Canvas charting via Lightweight Charts; TimescaleDB hypertables + continuous aggregates for OHLCV rollups; Redis pub/sub & caching for live ticks, active positions, and rate-limited API responses. | <100ms chart timeframe load from local cache; <200ms analytics summary query |
| **Reliability** | Circuit breakers, retry with exponential backoff, heartbeat/staleness detection on MT5/Exness streams, transactional outbox or idempotent state sync on reconnect. | Automatic degraded/disconnected banner on stream drop |
| **Testability** | Unit, integration, and E2E coverage across P&L math, swaps/commissions/FX conversion, partial closes, reversals, duplicate imports, DST/timezone edges, risk limits, DB migrations, and paper-order lifecycle. | CI gate per feature |
| **Legal & Licensing** | No proprietary TradingView/Myfxbook code/assets/logos; Apache-2.0 `lightweight-charts` attribution preserved; explicit consent for external AI data transmission. | Audited in `SECURITY.md` |

---

## 4. MVP vs. Advanced Feature Scope Separation

| Domain | MVP Scope (Phases 2–7 / Milestones 1–7) | Advanced / Post-MVP Scope (Phases 8–10+) |
| :--- | :--- | :--- |
| **Charting** | Candlestick/OHLC/Line/Area/Volume; timeframes `1m`–`1D`; EMA/SMA/RSI/MACD/BB/ATR/VWAP; crosshair, zoom, pan, dark/light theme; Bar Replay (from local DB/files); local workspace & indicator settings; trade markers + click-for-reason inspector. | Tick-level sub-minute charts; multi-chart synchronized grid layouts; Fibonacci/channel drawing suite; server-side indicator alert evaluator; custom user-scripted indicator sandbox. |
| **Broker / Account** | Read-only MT5 HTML/CSV/XML report importer (zero terminal dependency) + read-only Windows `MetaTrader5` Python IPC connector for Exness MT5 Demo/Live sync + Connection Diagnostics screen. | Official Exness Web API connector; Cloud MT5 bridge (`MetaApi`) for Linux/VPS headless deployments; multi-broker adapter plugins. |
| **Analytics & Journal** | Core Myfxbook-style metrics (Balance/Equity curves, Drawdown, PF, Win Rate, Expectancy, Sharpe/Sortino, Costs, Cashflow separation); Trade History table; Auto-draft Journal entries with tags, rationale, rule checklist, Markdown/CSV export. | Return distributions, rolling statistics, benchmark comparisons, clustering/concentration heatmaps; automated chart screenshot capture & behavioral pattern mining. |
| **Orders, Copy & Risk** | Paper-trading simulator + pre-trade risk calculator + configurable limits + Global Kill Switch + order/deal audit log. | Authorized live order execution (opt-in); Master → Secondary **MT5 Trade Copier** (§9A) with pip-normalized SL/TP & cross-account reconciliation. |
| **Strategy Lab & AI** | Historical backtest viewer + replay + structured AI diagnostic prompt export / local read-only SQL/metric Q&A with Trade ID citations. | Walk-forward / out-of-sample optimizer in Python; automated AI journal reviewer with strict PII redaction & user consent gate. |
