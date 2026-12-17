"""Health and integration connectivity endpoints."""

from fastapi import APIRouter, Depends, Query

from app.api.dependencies import (
    get_groq_integration,
    get_hindsight_integration,
    get_incident_service,
)
from app.config import get_settings
from app.database.db import db_session
from app.integrations.groq_client import GroqIntegration
from app.integrations.hindsight_client_adapter import HindsightIntegration
from app.schemas import IntegrationsStatusOut, IntegrationStatusItem
from app.services.incident_service import IncidentService

router = APIRouter(tags=["system"])


@router.get("/health")
async def health_check() -> dict[str, str]:
    return {"status": "ok", "service": get_settings().app_name}


@router.get("/integrations/status", response_model=IntegrationsStatusOut)
async def get_integrations_status(
    verify_live: bool = Query(default=False, description="Probe external APIs live"),
    incident_service: IncidentService = Depends(get_incident_service),
    groq: GroqIntegration = Depends(get_groq_integration),
    hindsight: HindsightIntegration = Depends(get_hindsight_integration),
) -> IntegrationsStatusOut:
    db_status: IntegrationStatusItem
    try:
        async with db_session(incident_service.db_path) as conn:
            cur = await conn.execute("SELECT COUNT(*) AS cnt FROM incidents")
            row = await cur.fetchone()
            cnt = row["cnt"] if row else 0
        db_status = IntegrationStatusItem(
            name="SQLite Storage",
            configured=True,
            connected=True,
            status="connected",
            detail=f"Operational ({cnt} incident records persisted).",
            model_or_endpoint=str(get_settings().resolved_database_path.name),
        )
    except Exception as exc:
        db_status = IntegrationStatusItem(
            name="SQLite Storage",
            configured=True,
            connected=False,
            status="error",
            detail=f"Database error: {exc}",
            model_or_endpoint=None,
        )

    groq_status = await groq.check_status(verify_live=verify_live)
    hindsight_status = await hindsight.check_status(verify_live=verify_live)

    return IntegrationsStatusOut(
        database=db_status,
        groq=groq_status,
        hindsight=hindsight_status,
    )
