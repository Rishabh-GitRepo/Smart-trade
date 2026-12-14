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
