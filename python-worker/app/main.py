from datetime import datetime, timezone
import hmac
import logging
import psycopg
import redis
from fastapi import Depends, FastAPI, Header, HTTPException, Request, status
from fastapi.responses import JSONResponse
from app.config import settings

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
