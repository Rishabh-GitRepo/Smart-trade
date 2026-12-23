# Smart Trade — Trade Intelligence Hub (TIH)

![React](https://img.shields.io/badge/React-19-20232a?logo=react&logoColor=61dafb)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-6-646cff?logo=vite&logoColor=white)
![Spring Boot](https://img.shields.io/badge/Spring%20Boot-3.4%20(Java%2021)-6db33f?logo=springboot&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-Python-009688?logo=fastapi&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169e1?logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-7-dc382d?logo=redis&logoColor=white)

A **TradingView-inspired quantitative trading terminal, bar-replay engine, paper trading simulator, and multi-strategy backtesting lab** built as a modular monorepo.

It gives traders and quant developers one unified workspace to inspect **live crypto perpetuals**, size trades visually with **Risk/Reward Position Zones**, enforce **backend-validated trading discipline**, replay every trade bar-by-bar with **exact entry/exit reasoning**, and compare **strictly causal backtests** with walk-forward, purged cross-validation, Monte Carlo, and Probability of Backtest Overfitting (PBO) checks — all with **IST (`UTC+05:30`)** timestamps across charts and reports.

---

## Key Highlights

- **Two Dedicated Workspaces** — *Trading Terminal* for live charting & paper execution, and *Strategy Engine* for replay diagnostics, trade-reason audits, and Quant Lab research.
- **Instant Frontend Startup** — Runs standalone directly in the browser using public, keyless Binance market data (1,000-bar historical candles + live WebSocket streaming) with zero login required for charting, replay, drawings, screener, alerts, and Order Ticket sizing.
- **TradingView-Style Position Zone Overlays** — Clean shaded green profit (`Entry → TP`) and red stop (`Entry → SL`) zones on both live order previews and historical/replay trades, with detailed P&L, R:R, and reasoning popups shown **only on hover or click**.
- **Strict Anti-Lookahead Quant Research** — Next-bar open execution, fee/slippage/8h funding drag, SHA-256 reproducible `config_hash`, walk-forward OOS folds, purged K-fold CV with embargo gaps, Monte Carlo bootstrap, and CSCV PBO scoring across **5 built-in strategies**.
- **Backend-Enforced Risk Discipline** — Mandatory pre-trade checklist, minimum R:R validation, max risk per trade, daily loss/drawdown caps, exposure limits, consecutive-loss cooldown, UTC session rules, and an emergency kill switch enforced in Spring Boot (not just the UI).

---

## Architecture

```mermaid
flowchart LR
    U[Browser / Trader] --> FE["frontend/\nReact 19 + TS + Vite 6\nLightweight Charts v5"]
    FE -- "Live WS + Public REST\n(Keyless)" --> BN[(Binance Market Data)]
    FE -- "REST + /ws/market\n(JWT Auth)" --> BE["backend-api/\nSpring Boot 3.4 · Java 21"]
    BE -- "HTTP/1.1 + X-Internal-Token" --> PY["python-worker/\nFastAPI Quant & ML Worker"]
    BE --> PG[(PostgreSQL 16 + Flyway)]
    BE --> RD[(Redis 7)]
    PY --> PG
    PY --> RD
    PY -- "History & Funding Sync" --> BN
```

---

## Core Features

### 1. Trading Terminal (Live Charting & Execution)
- **Charting Engine (`lightweight-charts` v5):** Candlesticks, OHLC Bars, Hollow Candles, Heikin-Ashi, Line, Area, Baseline, Volume Candles, and more — with reactive **Day / Night theme**, resizable split panels everywhere, and **1 / 2 / 4 multi-chart layouts**.
- **Live Market Data:** Public Binance perpetuals WebSocket streaming + 1,000-bar historical loading + pan-left backfill + automatic reconnect and `Live / Stale / Reconnecting` status badge.
- **IST Timestamps (`UTC+05:30`):** Consistent IST formatting across x-axis ticks, crosshair tooltips, OHLCV legend, replay scrubber, trade drawers, comments, alerts, and exported Markdown notes.
- **Multi-Timeframe & Symbol Switching:** `1m`, `5m`, `15m`, `1h`, `4h`, `1d` with watchlists, symbol search, and live **Crypto Perpetuals Screener** + **Local Price/RSI Alerts**.
- **Interactive Drawing Tools:** Cursor, Trend Line, Horizontal Line, Fib Retracement, 5-Point Polyline, and Callout/Range — anchored to data coordinates with draggable handles and per-symbol/timeframe persistence.
- **Indicators & ICT Overlays:** EMA, SMA, RSI, MACD, ATR, Fair Value Gaps (FVG) with causal mitigation tracking, Asia/London/NY Killzones, and an expandable indicator catalog + `custom-indicators/` support.
- **Order Ticket with Auto P&L Calculator:** Enter **Entry Price**, **Capital %** (slider + presets), **Stop Distance %**, and **Win/Loss (`R:R`) Ratio** to auto-calculate Quantity, Stop Loss, Take Profit, Estimated Profit, and Max Loss — synced live to the chart's Position Zone preview.
- **Paper Trading & Discipline:** Virtual perpetuals accounts with `MARKET` / `LIMIT` / `STOP` orders, SL/TP triggers, fees/slippage/funding simulation, `Idempotency-Key` protection, live Redis mark-price sync, quick inline Risk Check / Pre-Trade Questionnaire modal, and Emergency Kill Switch.
- **Trading Journal, Analytics & Market Intelligence:** Auto-journaled closed positions, strategy tags, screenshot uploads, reconciled equity curve, Sharpe/Sortino, win rate, profit factor, max drawdown, calendar P&L, and causal regime/volatility analysis.

### 2. Strategy Engine & Quant Research Lab
- **Bar Replay Playback:** Play/pause, step forward/backward 1 candle, speed control (`1x–20x`), timeline scrubber, and jump-to-trade with zero look-ahead.
- **Full 1,000-Bar History & All Timeframes:** Switch `1m`, `5m`, `15m`, `1h`, `4h`, and `1d` directly inside Strategy Engine or load custom `.json` / `.csv` engine output files.
- **Trade Reason Inspector:** Click or hover any Position Zone to inspect exact **Buy Basis**, **Sell Basis**, **R:R**, **Net P&L**, **MAE/MFE**, and rule evidence (`PASS`/`FAIL`).
- **Chart Comment Pinning:** Pin questions, bugs, or upgrade ideas directly onto any candle, generate a structured **AI Debug Prompt** with full candle + trade context, and export notes as Markdown.
- **Multi-Strategy Quant Lab (`5` Causal Strategies):**
  - `EMA_CROSS` — Causal EMA Cross + RSI Filter
  - `RSI_MEAN_REVERSION` — Wilder RSI Oversold/Overbought Mean Reversion
  - `MACD_TREND` — Causal MACD(12,26,9) Momentum Crossover
  - `BOLLINGER_REVERSION` — 20-Period ±2σ Mean Reversion
  - `DONCHIAN_BREAKOUT` — N-Bar Channel Breakout with M-Bar Trailing Exit
- **Side-by-Side Comparison & Load to Chart:** Run multiple strategies across up to **1,000 bars**, compare Trades, Win %, Profit Factor, Sharpe, Max DD %, Net P&L, PBO, and OOS status on a normalized equity curve overlay, then click **Load Chart** to inspect every simulated trade visually inside Strategy Engine.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | React 19, TypeScript, Vite 6, Tailwind CSS v4, `lightweight-charts` v5, Vitest |
| **Backend API** | Java 21, Spring Boot 3.4.4, Spring Security (JWT + BCrypt), Flyway, Maven |
| **Quant Worker** | Python, FastAPI, Uvicorn, `psycopg`, `redis`, `pytest` |
| **Database & Cache** | PostgreSQL 16 (Flyway migrations `V1`–`V8`), Redis 7 |
| **Market Data** | Binance Futures/Spot public REST & WebSocket streams (keyless) |

---

## Project Structure

```text
TradingView/
├── frontend/               # React 19 + TS + Vite 6 trading UI (standalone-capable)
│   ├── src/
│   │   ├── components/     # Chart canvas, Position Zone primitive, Order Ticket, Quant Lab, modals
│   │   ├── workspaces/     # TradingTerminalWorkspace & StrategyEngineWorkspace
│   │   ├── hooks/          # Live WS feed, replay controller, drawings, paper trading, engine data
│   │   ├── services/       # API client, Binance public feed, screener, comment/JSON/CSV adapters
│   │   └── utils/          # IST formatters, indicators, sizing calculator, metrics, stream sync
├── backend-api/            # Spring Boot 3.4.4 (Java 21) API & Flyway migrations (V1–V8)
│   └── src/main/java/com/tih/core/
│       ├── auth/           # JWT auth, sessions, RBAC
│       ├── market/         # Market symbols, candles, funding, WebSocket relay
│       ├── paper/          # Paper execution, positions, orders, fills, funding
│       ├── risk/           # Backend risk & trading discipline enforcement
│       ├── journal/        # Trade journal & reconciled portfolio analytics
│       ├── quant/          # Strategy registry & HTTP/1.1 FastAPI proxy
│       └── intelligence/   # Market regime snapshot API & FastAPI proxy
├── python-worker/          # FastAPI quant research & market ingestion worker
│   └── app/
│       ├── market/         # Binance REST/WS ingestion, rate limiter, gap detector
│       ├── quant/          # Event-driven backtester, 5 strategies, WF / Purged CV / MC / PBO
│       └── intelligence/   # Regime, volatility, structure & calibrated signal evaluator
├── custom-indicators/      # JSON custom indicator definitions
├── .github/workflows/      # CI workflow
└── start.bat               # One-click Windows launcher for the frontend
```

---

## Quick Start

### Option A: Frontend Only (Fastest — No Database Required)
Runs the live Trading Terminal, Strategy Engine (1,000-bar history + replay + Position Zones), Order Ticket P&L calculator, Drawings, Screener, and Alerts immediately:

```powershell
cd frontend
pnpm.cmd install
pnpm.cmd run dev
```

Open `http://localhost:5173` (or double-click `start.bat` on Windows).

### Option B: Full-Stack Local Setup (Auth, Paper Trading, Risk Engine & Quant Lab)
Requires **PostgreSQL 16** (`127.0.0.1:5432`), **Redis 7** (`127.0.0.1:6379`), **Java 21 + Maven**, and **Python 3.11+**.

1. **Configure Environment:**
   ```powershell
   Copy-Item .env.example .env
   ```
   Set `POSTGRES_PASSWORD`, `JWT_SECRET`, and `INTERNAL_WORKER_TOKEN` in `.env` (never commit `.env`).

2. **Start PostgreSQL 16 & Redis 7** (e.g. native Windows services or WSL2 `Ubuntu-24.04`):
   ```powershell
   wsl -d Ubuntu-24.04 -u root -- bash -lc "service postgresql start && service redis-server start && tail -f /dev/null"
   ```

3. **Run All 3 Services:**
   ```powershell
   # Terminal 1 — Python Quant Worker (:8090)
   cd python-worker
   .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8090

   # Terminal 2 — Spring Boot Backend (:8080, auto-runs Flyway migrations V1–V8)
   cd backend-api
   mvn spring-boot:run

   # Terminal 3 — Vite Frontend (:5173)
   cd frontend
   pnpm.cmd run dev -- --port 5173
   ```

---

## Verification & Testing

```powershell
# Frontend build & unit tests (Vitest: 15 files, 47 tests)
cd frontend
pnpm.cmd run build
pnpm.cmd test

# Python worker unit & integration tests (pytest: 17 tests)
cd python-worker
.\.venv\Scripts\python.exe -m pytest -q

# Spring Boot backend integration tests (Maven + Flyway + Postgres/Redis)
cd backend-api
mvn test -q
```

---

## Security & Design Principles

- **Secrets Hygiene:** `.env` and key files are gitignored; internal worker routes require `X-Internal-Token`.
- **Auth & RBAC:** JWT access/refresh tokens with BCrypt password hashing and sanitized error responses.
- **Idempotency & Integrity:** `Idempotency-Key` prevents duplicate order fills; backend risk rules cannot be bypassed by direct API calls.
- **Anti-Lookahead Guarantee:** All backtest strategies receive strictly causal history slices (`bars[0..t]`) and execute at the next bar open.

---

## Disclaimer

This platform is built strictly for **research, quantitative testing, visualization, and simulated paper trading**. It does **not** connect to real-money brokerage execution or provide financial advice.

## Additional Documentation
- [`ARCHITECTURE.md`](./ARCHITECTURE.md) · [`REQUIREMENTS.md`](./REQUIREMENTS.md) · [`DATABASE_DESIGN.md`](./DATABASE_DESIGN.md) · [`SECURITY.md`](./SECURITY.md) · [`IMPLEMENTATION_PLAN.md`](./IMPLEMENTATION_PLAN.md) · [`PROGRESS.md`](./PROGRESS.md)
