from fastapi.testclient import TestClient
from app.config import settings
from app.main import app


def test_health_reports_live_postgres_and_redis() -> None:
    client = TestClient(app)
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "UP"
    assert body["service"] == "tih-python-worker"
    assert body["database"] == "UP"
    assert body["redis"] == "UP"
    assert body["timestampUtc"]


def test_internal_endpoint_requires_valid_token() -> None:
    client = TestClient(app)
    assert client.get("/internal/ping").status_code == 401
    assert client.get("/internal/ping", headers={"X-Internal-Token": "wrong"}).status_code == 401
    ok = client.get("/internal/ping", headers={"X-Internal-Token": settings.internal_worker_token})
    assert ok.status_code == 200
    assert ok.json()["status"] == "ok"
