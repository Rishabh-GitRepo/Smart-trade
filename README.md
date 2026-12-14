# Quant Engine Visual Replay & Backtest Inspector

Local, standalone TradingView-style charting, Bar Replay, Trade-Reason Inspector, and Chart Comment Pinning app built with **React + TypeScript + `lightweight-charts` v5**. Designed to connect exclusively to your own quant engine's output files as you upgrade from **Step 1 → Step 7**.

## Features
- **Bar Replay Playback:** Play, pause, step forward/backward 1 candle, adjust speed (`1x–20x`), scrub timeline, or jump straight to any trade/note—with zero future-data lookahead.
- **Buy → Sell Trade Visualization:** Entry/exit markers, dashed win/loss trade connectors, and Stop Loss / Take Profit price lines on the candles.
- **Click Trade → "Why Did My Engine Take This Trade?":** Opens the Trade Reason Drawer showing the exact **Buy Basis**, **Sell Basis**, **Research Thesis**, **Rule Evidence Checklist** (`PASS`/`FAIL`), MAE/MFE, and costs.
- **Pin Comments & Ask Engine Why:** Click **Pin Comment** (or `Shift + Click` any candle) to attach questions, engine bugs, or Step 2–7 upgrade ideas directly onto the chart, copy a pre-built **AI Debug Prompt** with full candle + trade context, and export all notes as Markdown.
- **Skipped Signals Audit:** View signals blocked by risk/position rules directly on the timeline.

## Quick Start (Current Chart Prototype)

```powershell
pnpm.cmd install
pnpm.cmd run dev
```

Open the local URL printed by Vite (default `http://localhost:5173`). A built-in **Step 1 / 7 Demo Run** loads automatically.

---

## Native Windows Database & Cache Setup (Phase 2 Prerequisite — No Docker)

TIH uses native Windows services for production-compatible PostgreSQL + Redis without temporary DB fallbacks (Docker remains optional for future deployment).

### 1. Install Native PostgreSQL 16/17 (+ Optional TimescaleDB)
1. Download and run the **PostgreSQL 16 or 17 Windows x64 installer** (EDB), keeping port `5432` and installing `psql` + `pgAdmin`.
2. *(Optional for hypertables)* Download the matching **TimescaleDB Windows release**, run its installer/setup against `postgresql.conf`, and restart the PostgreSQL Windows service.
3. Create the local application database and user using `psql -U postgres`:
   ```sql
   CREATE USER tih_app WITH PASSWORD 'CHANGE_ME_LOCAL_PG_PASSWORD';
   CREATE DATABASE tih_db OWNER tih_app;
   \c tih_db
   -- Run only if TimescaleDB extension is installed:
   CREATE EXTENSION IF NOT EXISTS timescaledb;
   ```

### 2. Start PostgreSQL 16 & Redis 7 (Configured in WSL2 `Ubuntu-24.04`)
PostgreSQL 16.16 (`tih_db`) and Redis 7.0.15 are provisioned in WSL2 `Ubuntu-24.04` and forwarded to Windows `127.0.0.1:5432` and `127.0.0.1:6379`. To ensure WSL2 stays active across sessions, keep one WSL terminal/background session running:
```powershell
wsl -d Ubuntu-24.04 -u root -- bash -lc "service postgresql start && service redis-server start && tail -f /dev/null"
```

### 3. Configure Environment & Verify Connectivity
1. Copy placeholders to `.env` (never commit `.env`):
   ```powershell
   Copy-Item .env.example .env
   ```
2. Update `POSTGRES_PASSWORD`, `JWT_SECRET`, and `INTERNAL_WORKER_TOKEN` in `.env`.
3. Verify both native services before running Phase 2 backend code:
   ```powershell
   # PostgreSQL check
   psql -h 127.0.0.1 -p 5432 -U tih_app -d tih_db -c "SELECT version();"

   # Redis / Memurai check (or test TCP port 6379)
   memurai-cli -h 127.0.0.1 -p 6379 ping
   ```
   Expected outputs: PostgreSQL version row and `PONG`.

---

## Connecting Your Step-1 Engine Output
Click **Load Engine File** in the top bar and select a `.json` or `.csv` file exported by your engine.

Minimal JSON schema (supports both `camelCase` and `snake_case`):

```json
{
  "run_id": "step1-run-01",
  "engine_version": "Step 1 / 7",
  "strategy_name": "My Strategy",
  "symbol": "BTCUSDT",
  "timeframe": "15m",
  "initial_capital": 100000,
  "bars": [
    { "time": 1735689600, "open": 62400, "high": 62510, "low": 62320, "close": 62480, "volume": 1200 }
  ],
  "indicators": [
    {
      "id": "ema20",
      "name": "EMA 20",
      "color": "#38bdf8",
      "pane": "price",
      "points": [{ "time": 1735689600, "value": 62410 }]
    }
  ],
  "trades": [
    {
      "id": "T-001",
      "side": "long",
      "entry_time": 1735689600,
      "entry_price": 62480,
      "exit_time": 1735693200,
      "exit_price": 62910,
      "qty": 0.5,
      "fee": 12.5,
      "slippage": 4.0,
      "entry_reason": "EMA(20) crossed above EMA(50) with volume > 1.2x SMA",
      "exit_reason": "Take profit target hit",
      "research_basis": "Momentum Trend Cross",
      "evidence": [
        { "label": "EMA(20) > EMA(50)", "value": "62410 > 62290", "passed": true }
      ]
    }
  ]
}
```

## Scalable Folder Structure

```text
src/
├── types/          # Core domain models (CandleBar, TradeRecord, EngineRun, ChartComment)
├── services/       # File parsers (JSON/CSV), localStorage notes & AI debug prompt builder
├── hooks/          # Bar Replay controller & Engine Run state management
├── components/
│   ├── chart/      # lightweight-charts v5 candlestick, overlays, and synced equity curve
│   ├── inspector/  # Trade Reason Drawer & Chart Comment / Ask-Why Composer
│   └── layout/     # Top Replay Toolbar & Bottom Strategy Tester Panel
└── utils/          # Replay-scoped performance metrics & formatters
```
