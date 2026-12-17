"""Groq AI triage/copilot/postmortem and Hindsight persistent memory endpoints."""

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query

from app.api.dependencies import get_ai_memory_service
from app.integrations.exceptions import (
    IntegrationNotConfiguredError,
    IntegrationRequestError,
)
from app.schemas import (
    AITriageResult,
    CopilotChatRequest,
    CopilotChatResponse,
    MemoryAuditItemOut,
    MemoryRecallRequest,
    MemoryReflectRequest,
    MemoryRetainRequest,
    TriageRequest,
)
from app.services.ai_memory_service import AIMemoryService

router = APIRouter(tags=["ai-memory"])


def _handle_integration_error(exc: Exception) -> HTTPException:
    if isinstance(exc, KeyError):
        return HTTPException(status_code=404, detail=str(exc))
    if isinstance(exc, IntegrationNotConfiguredError):
        return HTTPException(status_code=503, detail=str(exc))
    if isinstance(exc, IntegrationRequestError):
        return HTTPException(status_code=502, detail=str(exc))
    return HTTPException(status_code=500, detail=str(exc))


@router.post("/incidents/{incident_id}/triage", response_model=AITriageResult)
async def run_triage(
    incident_id: str,
    payload: TriageRequest,
    service: AIMemoryService = Depends(get_ai_memory_service),
) -> AITriageResult:
    try:
        return await service.run_incident_triage(
            incident_id,
            include_hindsight_memory=payload.include_hindsight_memory,
            extra_context=payload.extra_context,
        )
    except (KeyError, IntegrationNotConfiguredError, IntegrationRequestError) as exc:
        raise _handle_integration_error(exc) from exc


@router.post("/incidents/{incident_id}/postmortem")
async def generate_postmortem(
    incident_id: str,
    service: AIMemoryService = Depends(get_ai_memory_service),
) -> dict[str, str]:
    try:
        markdown = await service.generate_incident_postmortem(incident_id)
        return {"incident_id": incident_id, "postmortem": markdown}
    except (KeyError, IntegrationNotConfiguredError, IntegrationRequestError) as exc:
        raise _handle_integration_error(exc) from exc


@router.post("/copilot/chat", response_model=CopilotChatResponse)
async def copilot_chat(
    payload: CopilotChatRequest,
    service: AIMemoryService = Depends(get_ai_memory_service),
) -> CopilotChatResponse:
    try:
        return await service.copilot_chat(
            message=payload.message,
            incident_id=payload.incident_id,
            include_hindsight_memory=payload.include_hindsight_memory,
        )
    except (KeyError, IntegrationNotConfiguredError, IntegrationRequestError) as exc:
        raise _handle_integration_error(exc) from exc


@router.post("/memory/retain")
async def retain_memory(
    payload: MemoryRetainRequest,
    service: AIMemoryService = Depends(get_ai_memory_service),
) -> dict[str, Any]:
    try:
        return await service.retain_memory(
            content=payload.content,
            incident_id=payload.incident_id,
            context=payload.context,
            bank_id=payload.bank_id,
        )
    except (KeyError, IntegrationNotConfiguredError, IntegrationRequestError) as exc:
        raise _handle_integration_error(exc) from exc


@router.post("/memory/recall")
async def recall_memory(
    payload: MemoryRecallRequest,
    service: AIMemoryService = Depends(get_ai_memory_service),
) -> dict[str, Any]:
    try:
        return await service.recall_memory(
            query=payload.query,
            bank_id=payload.bank_id,
            limit=payload.limit,
        )
    except (IntegrationNotConfiguredError, IntegrationRequestError) as exc:
        raise _handle_integration_error(exc) from exc


@router.post("/memory/reflect")
async def reflect_memory(
    payload: MemoryReflectRequest,
    service: AIMemoryService = Depends(get_ai_memory_service),
) -> dict[str, Any]:
    try:
        return await service.reflect_memory(
            query=payload.query,
            bank_id=payload.bank_id,
        )
    except (IntegrationNotConfiguredError, IntegrationRequestError) as exc:
        raise _handle_integration_error(exc) from exc


@router.get("/memory/units")
async def list_memory_units(
    bank_id: str | None = Query(default=None),
    limit: int = Query(default=20, ge=1, le=100),
    service: AIMemoryService = Depends(get_ai_memory_service),
) -> dict[str, Any]:
    try:
        return await service.hindsight.list_memories(bank_id=bank_id, limit=limit)
    except (IntegrationNotConfiguredError, IntegrationRequestError) as exc:
        raise _handle_integration_error(exc) from exc


@router.get("/memory/audit", response_model=list[MemoryAuditItemOut])
async def list_memory_audit(
    limit: int = Query(default=30, ge=1, le=100),
    service: AIMemoryService = Depends(get_ai_memory_service),
) -> list[MemoryAuditItemOut]:
    return await service.list_memory_audit(limit=limit)
