from datetime import datetime, timezone
from fastapi import FastAPI
from app.config import settings

app = FastAPI(title="TIH Python Quant Worker", version="0.1.0")


@app.get("/health")
def health() -> dict[str, str]:
    return {
        "status": "UP",
        "service": settings.service_name,
        "timestampUtc": datetime.now(timezone.utc).isoformat(),
    }
