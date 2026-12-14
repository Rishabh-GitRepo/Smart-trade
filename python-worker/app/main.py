from datetime import datetime, timezone
import psycopg
import redis
from fastapi import FastAPI, status
from fastapi.responses import JSONResponse
from app.config import settings

app = FastAPI(title="TIH Python Quant Worker", version="0.1.0")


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
