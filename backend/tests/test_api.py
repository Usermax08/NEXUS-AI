"""API and service integration tests using an isolated temporary SQLite database."""

from __future__ import annotations

from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient

from app.api.dependencies import (
    get_ai_memory_service,
    get_groq_integration,
    get_hindsight_integration,
    get_incident_service,
)
from app.config import Settings
from app.database.db import init_database
from app.integrations.groq_client import GroqIntegration
from app.integrations.hindsight_client_adapter import HindsightIntegration
from app.main import create_app
from app.services.ai_memory_service import AIMemoryService
from app.services.incident_service import IncidentService


@pytest.fixture
async def client(tmp_path: Path):
    db_file = tmp_path / "test_nexus.db"
    await init_database(db_file)

    test_settings = Settings(
        database_path=str(db_file),
        groq_api_key="",
        hindsight_base_url="",
        hindsight_api_key="",
    )

    incident_svc = IncidentService(db_path=db_file)
    groq_int = GroqIntegration(settings=test_settings)
    hindsight_int = HindsightIntegration(settings=test_settings)
    ai_mem_svc = AIMemoryService(
        incident_service=incident_svc,
        groq=groq_int,
        hindsight=hindsight_int,
        db_path=db_file,
    )

    app = create_app()
    app.dependency_overrides[get_incident_service] = lambda: incident_svc
    app.dependency_overrides[get_groq_integration] = lambda: groq_int
    app.dependency_overrides[get_hindsight_integration] = lambda: hindsight_int
    app.dependency_overrides[get_ai_memory_service] = lambda: ai_mem_svc

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac


@pytest.mark.asyncio
async def test_health_and_integrations_status(client: AsyncClient):
    res = await client.get("/api/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"

    status_res = await client.get("/api/integrations/status")
    assert status_res.status_code == 200
    data = status_res.json()
    assert data["database"]["status"] == "connected"
    assert data["groq"]["status"] == "unconfigured"
    assert data["hindsight"]["status"] == "unconfigured"


@pytest.mark.asyncio
async def test_incident_lifecycle_and_telemetry(client: AsyncClient):
    overview_res = await client.get("/api/dashboard/overview")
    assert overview_res.status_code == 200
    overview = overview_res.json()
    assert overview["total_incidents"] >= 4
    assert len(overview["telemetry_series"]) > 0

    create_res = await client.post(
        "/api/incidents",
        json={
            "title": "Redis Cluster Failover Timeout",
            "summary": "Primary shard latency exceeded 900ms during replica promotion.",
            "severity": "SEV2",
            "service": "session-cache",
            "environment": "production",
            "commander": "Alex Rivera",
            "error_rate": 1.8,
            "latency_p99_ms": 920,
            "impacted_users": 2400,
        },
    )
    assert create_res.status_code == 201
    created = create_res.json()
    incident_id = created["id"]
    assert created["status"] == "investigating"

    # Add timeline event
    ev_res = await client.post(
        f"/api/incidents/{incident_id}/events",
        json={"event_type": "note", "actor": "Alex Rivera", "message": "Promoted standby shard."},
    )
    assert ev_res.status_code == 201

    # Add and toggle action item
    act_res = await client.post(
        f"/api/incidents/{incident_id}/actions",
        json={"title": "Verify cluster slots", "owner": "Alex Rivera"},
    )
    assert act_res.status_code == 201
    action_id = act_res.json()["id"]

    toggle_res = await client.patch(
        f"/api/incidents/{incident_id}/actions/{action_id}",
        json={"completed": True},
    )
    assert toggle_res.status_code == 200
    assert toggle_res.json()["completed"] is True

    # Transition status to resolved
    patch_res = await client.patch(
        f"/api/incidents/{incident_id}",
        json={"status": "resolved"},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["status"] == "resolved"
    assert patch_res.json()["resolved_at"] is not None


@pytest.mark.asyncio
async def test_unconfigured_groq_and_hindsight_return_503(client: AsyncClient):
    triage_res = await client.post(
        "/api/incidents/INC-2026-041/triage",
        json={"include_hindsight_memory": True, "extra_context": ""},
    )
    assert triage_res.status_code == 503
    assert "GROQ_API_KEY" in triage_res.json()["detail"]

    recall_res = await client.post(
        "/api/memory/recall",
        json={"query": "auth-gateway 503"},
    )
    assert recall_res.status_code == 503
    assert "HINDSIGHT_BASE_URL" in recall_res.json()["detail"]

    audit_res = await client.get("/api/memory/audit")
    assert audit_res.status_code == 200
    audit_items = audit_res.json()
    assert len(audit_items) >= 1
    assert audit_items[0]["status"] == "unconfigured"
