from fastapi.testclient import TestClient
from app.main import app


def test_health_returns_up() -> None:
    client = TestClient(app)
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "UP"
    assert body["service"] == "tih-python-worker"
    assert body["timestampUtc"]
