"""Unit tests for Stage 1 health and metrics endpoints."""

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_endpoint_returns_ok() -> None:
    response = client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert data["service"] == "SignBridge AI"
    assert data["stage"] in {"phase-1-hardened", "phase-1-local"}
    assert "timestamp" in data
    assert "X-Request-ID" in response.headers
    assert response.headers.get("X-Content-Type-Options") == "nosniff"


def test_metrics_endpoint_exposes_prometheus_text() -> None:
    client.get("/health")
    response = client.get("/metrics")
    assert response.status_code == 200
    assert "signbridge_health_checks_total" in response.text
