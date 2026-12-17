"""Incident command, dashboard overview, timeline events, and action item endpoints."""

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.api.dependencies import get_incident_service
from app.schemas import (
    DashboardOverviewOut,
    IncidentActionCreate,
    IncidentActionOut,
    IncidentActionUpdate,
    IncidentCreate,
    IncidentDetailOut,
    IncidentEventCreate,
    IncidentEventOut,
    IncidentOut,
    IncidentUpdate,
)
from app.services.incident_service import IncidentService

router = APIRouter(tags=["incidents"])


@router.get("/dashboard/overview", response_model=DashboardOverviewOut)
async def get_dashboard_overview(
    service: IncidentService = Depends(get_incident_service),
) -> DashboardOverviewOut:
    return await service.get_dashboard_overview()


@router.get("/incidents", response_model=list[IncidentOut])
async def list_incidents(
    incident_status: str | None = Query(default=None, alias="status"),
    severity: str | None = Query(default=None),
    search: str | None = Query(default=None),
    service: IncidentService = Depends(get_incident_service),
) -> list[IncidentOut]:
    return await service.list_incidents(
        status=incident_status,
        severity=severity,
        search=search,
    )


@router.post("/incidents", response_model=IncidentDetailOut, status_code=status.HTTP_201_CREATED)
async def create_incident(
    payload: IncidentCreate,
    service: IncidentService = Depends(get_incident_service),
) -> IncidentDetailOut:
    return await service.create_incident(payload)


@router.get("/incidents/{incident_id}", response_model=IncidentDetailOut)
async def get_incident(
    incident_id: str,
    service: IncidentService = Depends(get_incident_service),
) -> IncidentDetailOut:
    detail = await service.get_incident(incident_id)
    if not detail:
        raise HTTPException(status_code=404, detail=f"Incident '{incident_id}' not found.")
    return detail


@router.patch("/incidents/{incident_id}", response_model=IncidentDetailOut)
async def update_incident(
    incident_id: str,
    payload: IncidentUpdate,
    service: IncidentService = Depends(get_incident_service),
) -> IncidentDetailOut:
    detail = await service.update_incident(incident_id, payload)
    if not detail:
        raise HTTPException(status_code=404, detail=f"Incident '{incident_id}' not found.")
    return detail


@router.post("/incidents/{incident_id}/events", response_model=IncidentEventOut, status_code=status.HTTP_201_CREATED)
async def add_incident_event(
    incident_id: str,
    payload: IncidentEventCreate,
    service: IncidentService = Depends(get_incident_service),
) -> IncidentEventOut:
    event = await service.add_event(incident_id, payload)
    if not event:
        raise HTTPException(status_code=404, detail=f"Incident '{incident_id}' not found.")
    return event


@router.post("/incidents/{incident_id}/actions", response_model=IncidentActionOut, status_code=status.HTTP_201_CREATED)
async def add_incident_action(
    incident_id: str,
    payload: IncidentActionCreate,
    service: IncidentService = Depends(get_incident_service),
) -> IncidentActionOut:
    action = await service.add_action(incident_id, payload)
    if not action:
        raise HTTPException(status_code=404, detail=f"Incident '{incident_id}' not found.")
    return action


@router.patch("/incidents/{incident_id}/actions/{action_id}", response_model=IncidentActionOut)
async def toggle_incident_action(
    incident_id: str,
    action_id: int,
    payload: IncidentActionUpdate,
    service: IncidentService = Depends(get_incident_service),
) -> IncidentActionOut:
    action = await service.toggle_action(incident_id, action_id, payload.completed)
    if not action:
        raise HTTPException(status_code=404, detail="Action item or incident not found.")
    return action
