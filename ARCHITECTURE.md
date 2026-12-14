# System Architecture — Trade Intelligence Hub (TIH)

## 1. Architectural Strategy

TIH uses a **modular monolith + Python quant/broker sidecar** running **natively on Windows 11** (Docker remains optional for Phase 12 deployment, avoiding Windows-to-Docker IPC limitations with MT5):

1. **`frontend/` (`web-ui`) — React 19 + TypeScript + Tailwind CSS + `lightweight-charts` v5 (Apache-2.0)**  
   Renders 60fps candlesticks, indicators (Volume, EMA, RSI, MACD, ATR, FVG, Sessions/Killzones), drawing tools, Bar Replay, Trade Reason Drawer, Risk Questionnaire & Order Ticket, Journal, Analytics, Quant Lab, and AI Assistant panels.
2. **`backend-api/` (`core-api`) — Spring Boot 3.x (Java 21, Apache Maven)**  
   Owns authentication/JWT/RBAC, PostgreSQL/TimescaleDB persistence (Flyway), paper trading ledger (`BigDecimal`), **backend-enforced Risk & Discipline Engine** (questionnaire, cooldown, overtrading, session caps, kill switch), Trade Copier orchestration (§9A), WebSocket fan-out, centralized logging/error handling, and Redis caching/pub-sub.
3. **`python-worker/` (`quant-service`) — Python 3 FastAPI + Async Workers**  
   Owns Binance Perpetuals REST/WebSocket market data & funding ingestion (Phase 2), Quantitative Research & Backtesting Engine (Phase 7: event-driven, purged CV, Monte Carlo, PBO), Market Intelligence Engine (Phase 8), grounded AI tool service (Phase 9), and Windows MT5 IPC connector (Phase 10).
4. **Data & Cache Tier (Native Windows Services; Zero Temporary DB Fallbacks)**  
   - **PostgreSQL 16/17 (+ TimescaleDB)** on `127.0.0.1:5432`  
   - **Memurai / Redis** on `127.0.0.1:6379`

---

## 2. High-Level System Architecture

```mermaid
flowchart TB
    User["Trader / Quant Researcher"]
    UI["frontend/ (React + TS + Tailwind + Lightweight Charts v5)"]

    subgraph Core["backend-api/ (Spring Boot Java 21 / Maven)"]
        Auth["Auth & RBAC (JWT)"]
        Paper["Paper Trading & Ledger (BigDecimal)"]
        Risk["Backend Risk & Discipline Engine (Questionnaire, Cooldown, Kill Switch)"]
        Journal["Journal, Analytics & Reconciliation"]
        WS["WebSocket Hub (Live Candles, Orders, Alerts)"]
        Copier["MT5 Trade Copier (§9A Master -> Secondary)"]
        Audit["Audit Trail & Exception Handler"]
    end

    subgraph Py["python-worker/ (FastAPI + Quant + Connectors)"]
        Binance["Phase 2: Binance Perp Feed (BTC/ETH/SOL + Funding)"]
        Quant["Phase 7: Event-Driven Backtester (Walk-Forward, Purged CV, PBO)"]
        Intel["Phase 8: Market Intelligence (Regime, Calibrated Probabilities)"]
        AI["Phase 9: Grounded AI Assistant (Prompt-Injection Guarded)"]
        MT5["Phase 10: Windows MT5 IPC & Report Importer"]
    end

    subgraph Storage["Native Windows Services (Docker Optional in Phase 12)"]
        PG["PostgreSQL 16/17 + TimescaleDB (127.0.0.1:5432)"]
        Redis["Memurai / Redis (127.0.0.1:6379)"]
        Vault["OS Credential Store (Windows Keyring)"]
    end

    BinAPI["Binance Futures REST/WSS"]
    MT5Term["Local Exness MT5 Terminal (terminal64.exe)"]

    User <--> UI
    UI <-->|REST + JWT| Core
    UI <-->|WebSocket| WS

    Core <-->|JDBC / Flyway| PG
    Core <-->|Lettuce / PubSub| Redis
    Core <-->|Internal Service Token| Py

    Binance <-->|HTTPS / WSS| BinAPI
    Binance -->|Store Bars & Funding| PG
    Binance -->|Publish Live Ticks| Redis
    MT5 <-->|Local Windows IPC| MT5Term
    Py -->|Secrets Read Only| Vault
    Py <-->|Query/Store Experiments| PG
```

---

## 3. Data Flows & Module Dependencies

1. **Phase 2–3 Live Market Data Flow:** `Binance` worker ingests historical OHLCV + funding rates into `market_candles` / `funding_rates`, detects gaps/duplicates, streams live klines over **Redis Pub/Sub**, and `backend-api` WebSocket pushes delta bars to `lightweight-charts`.
2. **Phase 4–5 Paper Order & Risk Flow:** `UI` submits pre-trade questionnaire + order request → `backend-api` `Risk` validates questionnaire completeness, R:R, daily loss, drawdown, exposure, loss cooldown, session window, and Redis Kill Switch → `Paper` executes simulated fill (fees + funding + slippage) idempotently → updates `positions`, `equity_snapshots`, and auto-drafts `journal_entries`.
3. **Phase 7–9 Quant, Intelligence & AI Flow:** `python-worker` runs reproducible backtests (no-lookahead event loop, purged CV, PBO) and regime probability calibration; `AI` queries read-only PostgreSQL views + returns structured JSON annotations (`entry`, `sl`, `tp`, citations) with prompt-injection defenses.
4. **Phase 10–11 MT5 & Automation Flow:** `MT5` Python IPC syncs authorized Exness/MT5 accounts into the same reconciliation ledger and supports §9A Master → Secondary pip-normalized Trade Copying; Phase 11 scheduler runs paper-first with manual approval required for live execution.

---

## 4. Integration Feasibility Matrix

| Integration | Route | Feasibility | License / Constraint |
| :--- | :--- | :--- | :--- |
| **Charting UI** | `lightweight-charts` v5 (Apache-2.0) + custom TS overlays | **High** | Free commercial/personal use (keep attribution); FVG, Killzones, drawings built in-house. |
| **Binance Perpetuals** | Official Binance USD-M Futures REST & WSS (`btcusdt`, `ethusdt`, `solusdt`) | **High** | Public market data + funding rates free; respect weight/IP rate limits & reconnect backoff. |
| **MT5 / Exness** | Windows `MetaTrader5` Python IPC + HTML/CSV importer | **High (Windows)** | Free MetaQuotes client; requires `terminal64.exe` running locally; symbol suffix mapping (`.m`, `pro`). |
| **Myfxbook** | Local deterministic analytics engine (no Myfxbook API dependency) | **High** | Avoids Myfxbook REST rate limits (~100 req/24h) and non-commercial API restrictions. |
