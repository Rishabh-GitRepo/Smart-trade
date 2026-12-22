import asyncio
from datetime import datetime, timezone
import hmac
import logging
import psycopg
import redis
from fastapi import Depends, FastAPI, Header, HTTPException, Request, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from app.config import settings
from app.market.binance_rest import ALLOWED_INTERVALS, BinanceFuturesRestClient, SUPPORTED_SYMBOLS
from dataclasses import asdict
from app.intelligence.evaluator import evaluate_market_intelligence, save_intelligence_to_postgres
from app.quant.backtester import run_event_driven_backtest
from app.quant.data_validator import HistoricalDataError, load_bars_from_postgres
from app.quant.models import Bar, CostConfig
from app.quant.strategy import get_strategy, list_strategies
from app.quant.validation import (
    list_experiments_from_postgres,
    run_monte_carlo,
    run_purged_cv,
    run_sensitivity_and_pbo,
    run_walk_forward,
    save_experiment_to_postgres,
)
from app.market.binance_ws import BinanceWsStreamer
from app.market.gap_detector import scan_and_backfill_gaps
from app.market.rate_limiter import BinanceWeightRateLimiter
from app.market.repository import upsert_candles, upsert_funding_rates

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s - %(message)s",
)
logger = logging.getLogger("tih.python_worker")

app = FastAPI(title="TIH Python Quant Worker", version="0.1.0")


@app.exception_handler(Exception)
async def unhandled_exception_handler(_request: Request, exc: Exception) -> JSONResponse:
    logger.exception("Unhandled error in python-worker: %s", type(exc).__name__)
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"error": "Internal Server Error", "message": "Unexpected worker failure"},
    )


def require_internal_token(x_internal_token: str | None = Header(default=None)) -> None:
    expected = settings.internal_worker_token
    if not expected or not x_internal_token or not hmac.compare_digest(x_internal_token, expected):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing internal worker token",
        )


def check_postgres() -> str:
    try:
        with psycopg.connect(settings.postgres_dsn) as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT 1")
                row = cur.fetchone()
                return "UP" if row and row[0] == 1 else "DOWN"
    except Exception:
        return "DOWN"


def check_redis() -> str:
    try:
        client = redis.Redis(
            host=settings.redis_host,
            port=settings.redis_port,
            password=settings.redis_password or None,
            socket_connect_timeout=2,
        )
        return "UP" if client.ping() else "DOWN"
    except Exception:
        return "DOWN"


@app.get("/health")
def health() -> JSONResponse:
    db_status = check_postgres()
    redis_status = check_redis()
    all_up = db_status == "UP" and redis_status == "UP"
    payload = {
        "status": "UP" if all_up else "DEGRADED",
        "service": settings.service_name,
        "database": db_status,
        "redis": redis_status,
        "timestampUtc": datetime.now(timezone.utc).isoformat(),
    }
    return JSONResponse(
        status_code=status.HTTP_200_OK if all_up else status.HTTP_503_SERVICE_UNAVAILABLE,
        content=payload,
    )


@app.get("/internal/ping", dependencies=[Depends(require_internal_token)])
def internal_ping() -> dict[str, str]:
    return {"status": "ok", "service": settings.service_name}


class IngestHistoryRequest(BaseModel):
    symbol: str = Field(..., min_length=3, max_length=32)
    timeframe: str = Field(default="15m")
    limit: int = Field(default=500, ge=1, le=1500)


class IngestFundingRequest(BaseModel):
    symbol: str = Field(..., min_length=3, max_length=32)
    limit: int = Field(default=100, ge=1, le=1000)


_rest_limiter = BinanceWeightRateLimiter(settings.binance_max_weight_per_minute)


@app.post("/internal/market/ingest/history", dependencies=[Depends(require_internal_token)])
async def ingest_history(req: IngestHistoryRequest) -> dict[str, object]:
    symbol = req.symbol.strip().upper()
    if symbol not in SUPPORTED_SYMBOLS:
        raise HTTPException(status_code=400, detail=f"Unsupported symbol: {symbol}")
    if req.timeframe not in ALLOWED_INTERVALS:
        raise HTTPException(status_code=400, detail=f"Unsupported timeframe: {req.timeframe}")
    client = BinanceFuturesRestClient(settings.binance_fapi_base_url, rate_limiter=_rest_limiter)
    rows = await client.fetch_klines(symbol, req.timeframe, limit=req.limit)
    stored = upsert_candles(settings.postgres_dsn, rows)
    return {"symbol": symbol, "timeframe": req.timeframe, "fetched": len(rows), "processed": stored}


@app.post("/internal/market/ingest/funding", dependencies=[Depends(require_internal_token)])
async def ingest_funding(req: IngestFundingRequest) -> dict[str, object]:
    symbol = req.symbol.strip().upper()
    if symbol not in SUPPORTED_SYMBOLS:
        raise HTTPException(status_code=400, detail=f"Unsupported symbol: {symbol}")
    client = BinanceFuturesRestClient(settings.binance_fapi_base_url, rate_limiter=_rest_limiter)
    rows = await client.fetch_funding_rates(symbol, limit=req.limit)
    stored = upsert_funding_rates(settings.postgres_dsn, rows)
    return {"symbol": symbol, "fetched": len(rows), "processed": stored}


class RepairGapsRequest(BaseModel):
    symbol: str = Field(..., min_length=3, max_length=32)
    timeframe: str = Field(default="15m")
    scan_limit: int = Field(default=2000, ge=2, le=10000)


@app.post("/internal/market/gaps/repair", dependencies=[Depends(require_internal_token)])
async def repair_gaps(req: RepairGapsRequest) -> dict[str, object]:
    symbol = req.symbol.strip().upper()
    if symbol not in SUPPORTED_SYMBOLS:
        raise HTTPException(status_code=400, detail=f"Unsupported symbol: {symbol}")
    if req.timeframe not in ALLOWED_INTERVALS:
        raise HTTPException(status_code=400, detail=f"Unsupported timeframe: {req.timeframe}")
    client = BinanceFuturesRestClient(settings.binance_fapi_base_url, rate_limiter=_rest_limiter)
    result = await scan_and_backfill_gaps(
        settings.postgres_dsn,
        client,
        symbol=symbol,
        timeframe=req.timeframe,
        scan_limit=req.scan_limit,
    )
    return {"symbol": symbol, "timeframe": req.timeframe, **result}


_streamer: BinanceWsStreamer | None = None
_stream_task: asyncio.Task[None] | None = None


@app.post("/internal/market/stream/start", dependencies=[Depends(require_internal_token)])
async def start_market_stream() -> dict[str, object]:
    global _streamer, _stream_task
    if _stream_task is not None and not _stream_task.done():
        return {"running": True, "alreadyRunning": True}
    _streamer = BinanceWsStreamer(
        postgres_dsn=settings.postgres_dsn,
        redis_host=settings.redis_host,
        redis_port=settings.redis_port,
        redis_password=settings.redis_password,
        rest_client=BinanceFuturesRestClient(settings.binance_fapi_base_url, rate_limiter=_rest_limiter),
    )
    _stream_task = asyncio.create_task(_streamer.run())
    return {"running": True, "alreadyRunning": False}


@app.post("/internal/market/stream/stop", dependencies=[Depends(require_internal_token)])
async def stop_market_stream() -> dict[str, object]:
    global _stream_task
    if _streamer is not None:
        _streamer.stop()
    if _stream_task is not None and not _stream_task.done():
        _stream_task.cancel()
        try:
            await _stream_task
        except asyncio.CancelledError:
            pass
    _stream_task = None
    return {"running": False}


@app.get("/internal/market/stream/status", dependencies=[Depends(require_internal_token)])
def market_stream_status() -> dict[str, object]:
    running = _stream_task is not None and not _stream_task.done()
    return {
        "running": running,
        "reconnectCount": _streamer.reconnect_count if _streamer else 0,
        "messagesProcessed": _streamer.messages_processed if _streamer else 0,
    }


class InlineBarInput(BaseModel):
    time: int
    open: float
    high: float
    low: float
    close: float
    volume: float = 0.0
    fundingRate: float = 0.0


class BacktestRequest(BaseModel):
    userId: str | None = None
    strategyCode: str = Field(default="EMA_CROSS")
    symbol: str = Field(default="BTCUSDT")
    timeframe: str = Field(default="15m")
    limit: int = Field(default=500, ge=30, le=2000)
    initialCapital: float = Field(default=10000.0, gt=0)
    takerFeeBps: float = Field(default=5.0, ge=0)
    slippageBps: float = Field(default=2.0, ge=0)
    fundingRatePer8h: float = Field(default=0.0001)
    positionFraction: float = Field(default=0.5, gt=0, le=1.0)
    params: dict[str, object] = Field(default_factory=dict)
    bars: list[InlineBarInput] | None = None


@app.get("/internal/quant/strategies", dependencies=[Depends(require_internal_token)])
def get_quant_strategies() -> list[dict[str, object]]:
    return list_strategies()


@app.get("/internal/quant/experiments", dependencies=[Depends(require_internal_token)])
def get_quant_experiments(user_id: str | None = None, limit: int = 30) -> list[dict[str, object]]:
    return list_experiments_from_postgres(settings.postgres_dsn, user_id=user_id, limit=min(100, max(1, limit)))


@app.post("/internal/quant/backtest", dependencies=[Depends(require_internal_token)])
async def execute_backtest(req: BacktestRequest) -> dict[str, object]:
    symbol = req.symbol.strip().upper()
    if req.timeframe not in ALLOWED_INTERVALS:
        raise HTTPException(status_code=400, detail=f"Unsupported timeframe: {req.timeframe}")
    try:
        strategy = get_strategy(req.strategyCode)
    except ValueError as err:
        raise HTTPException(status_code=400, detail=str(err)) from err

    if req.bars:
        bars = [
            Bar(
                ts_utc=datetime.fromtimestamp(b.time, tz=timezone.utc),
                open=b.open,
                high=b.high,
                low=b.low,
                close=b.close,
                volume=b.volume,
                funding_rate=b.fundingRate,
            )
            for b in req.bars
        ]
    else:
        bars = load_bars_from_postgres(settings.postgres_dsn, symbol=symbol, timeframe=req.timeframe, limit=req.limit)
        if len(bars) < min(req.limit, 120) and symbol in SUPPORTED_SYMBOLS:
            try:
                client = BinanceFuturesRestClient(settings.binance_fapi_base_url, rate_limiter=_rest_limiter)
                rows = await client.fetch_klines(symbol, req.timeframe, limit=min(1000, max(req.limit, 300)))
                if rows:
                    upsert_candles(settings.postgres_dsn, rows)
                    bars = load_bars_from_postgres(settings.postgres_dsn, symbol=symbol, timeframe=req.timeframe, limit=req.limit)
            except Exception as exc:
                logger.warning("Backtest fallback history fetch skipped (%s): %s", symbol, exc)

    costs = CostConfig(
        initial_capital=req.initialCapital,
        taker_fee_bps=req.takerFeeBps,
        slippage_bps=req.slippageBps,
        funding_rate_per_8h=req.fundingRatePer8h,
        position_fraction=req.positionFraction,
    )
    merged_params = strategy.merge_params(req.params)
    try:
        result = run_event_driven_backtest(bars, strategy, merged_params, costs, symbol, req.timeframe)
    except HistoricalDataError as err:
        raise HTTPException(status_code=400, detail=str(err)) from err

    walk_forward = run_walk_forward(bars, strategy, merged_params, costs, symbol, req.timeframe)
    purged_cv = run_purged_cv(bars, strategy, merged_params, costs, symbol, req.timeframe)
    monte_carlo = run_monte_carlo([t.net_pnl for t in result.trades], initial_capital=req.initialCapital)
    sensitivity, pbo_score = run_sensitivity_and_pbo(bars, strategy, merged_params, costs, symbol, req.timeframe)

    metrics = {
        "totalBars": result.total_bars,
        "tradesCount": result.trades_count,
        "wins": result.wins,
        "losses": result.losses,
        "winRatePct": result.win_rate_pct,
        "profitFactor": result.profit_factor,
        "expectancyUsd": result.expectancy_usd,
        "sharpeRatio": result.sharpe_ratio,
        "sortinoRatio": result.sortino_ratio,
        "maxDrawdownPct": result.max_drawdown_pct,
        "totalReturnPct": result.total_return_pct,
        "grossProfitUsd": result.gross_profit_usd,
        "netProfitUsd": result.net_profit_usd,
        "totalFeesUsd": result.total_fees_usd,
        "totalSlippageUsd": result.total_slippage_usd,
        "totalFundingUsd": result.total_funding_usd,
        "endingEquity": result.ending_equity,
    }

    is_oos_validated = bool(walk_forward.get("isOosValidated")) and pbo_score <= 0.50
    experiment_id = save_experiment_to_postgres(
        settings.postgres_dsn,
        strategy_code=strategy.code,
        user_id=req.userId,
        symbol=symbol,
        timeframe=req.timeframe,
        start_utc=bars[0].ts_utc,
        end_utc=bars[-1].ts_utc,
        config_hash=result.config_hash,
        params=merged_params,
        metrics=metrics,
        walk_forward=walk_forward,
        purged_cv=purged_cv,
        monte_carlo=monte_carlo,
        sensitivity=sensitivity,
        pbo_score=pbo_score,
        is_oos_validated=is_oos_validated,
    )

    return {
        "experimentId": experiment_id,
        "configHash": result.config_hash,
        "strategyCode": result.strategy_code,
        "strategyName": strategy.name,
        "symbol": result.symbol,
        "timeframe": result.timeframe,
        "params": merged_params,
        "metrics": metrics,
        "walkForward": walk_forward,
        "purgedCv": purged_cv,
        "monteCarlo": monte_carlo,
        "sensitivity": sensitivity,
        "pboScore": pbo_score,
        "isOosValidated": is_oos_validated,
        "trades": [asdict(t) for t in result.trades[-200:]],
        "equityCurve": [asdict(p) for p in result.equity_curve],
    }


class IntelligenceRequest(BaseModel):
    symbol: str = Field(default="BTCUSDT")
    timeframe: str = Field(default="15m")
    limit: int = Field(default=300, ge=30, le=1500)
    bars: list[InlineBarInput] | None = None


@app.post("/internal/intelligence/analyze", dependencies=[Depends(require_internal_token)])
async def analyze_intelligence(req: IntelligenceRequest) -> dict[str, object]:
    symbol = req.symbol.strip().upper()
    if req.timeframe not in ALLOWED_INTERVALS:
        raise HTTPException(status_code=400, detail=f"Unsupported timeframe: {req.timeframe}")

    if req.bars:
        bars = [
            Bar(
                ts_utc=datetime.fromtimestamp(b.time, tz=timezone.utc),
                open=b.open,
                high=b.high,
                low=b.low,
                close=b.close,
                volume=b.volume,
                funding_rate=b.fundingRate,
            )
            for b in req.bars
        ]
    else:
        bars = load_bars_from_postgres(settings.postgres_dsn, symbol=symbol, timeframe=req.timeframe, limit=req.limit)
        if len(bars) < min(req.limit, 120) and symbol in SUPPORTED_SYMBOLS:
            try:
                client = BinanceFuturesRestClient(settings.binance_fapi_base_url, rate_limiter=_rest_limiter)
                rows = await client.fetch_klines(symbol, req.timeframe, limit=min(1000, max(req.limit, 300)))
                if rows:
                    upsert_candles(settings.postgres_dsn, rows)
                    bars = load_bars_from_postgres(settings.postgres_dsn, symbol=symbol, timeframe=req.timeframe, limit=req.limit)
            except Exception as exc:
                logger.warning("Backtest fallback history fetch skipped (%s): %s", symbol, exc)

    if len(bars) < 30:
        raise HTTPException(
            status_code=400,
            detail=f"Insufficient historical bars for {symbol} {req.timeframe}: got {len(bars)}, need >= 30",
        )

    report = evaluate_market_intelligence(bars, symbol=symbol, timeframe=req.timeframe)
    record_id = save_intelligence_to_postgres(settings.postgres_dsn, report)
    return {"id": record_id, **report}
