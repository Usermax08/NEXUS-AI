"""Pydantic schemas for NEXUS AI API requests and responses."""

from typing import Any, Literal
from pydantic import BaseModel, Field

SeverityLevel = Literal["SEV1", "SEV2", "SEV3", "SEV4"]
IncidentStatus = Literal["investigating", "identified", "monitoring", "resolved"]
EventType = Literal[
    "alert",
    "action",
    "ai_triage",
    "memory_retain",
    "memory_recall",
    "status_change",
    "note",
]


class IncidentActionOut(BaseModel):
    id: int
    incident_id: str
    title: str
    owner: str
    completed: bool
    source: str
    created_at: str


class IncidentActionCreate(BaseModel):
    title: str = Field(min_length=2, max_length=300)
    owner: str = Field(default="On-Call SRE", min_length=1, max_length=100)
    source: str = "manual"


class IncidentActionUpdate(BaseModel):
    completed: bool


class IncidentEventOut(BaseModel):
    id: int
    incident_id: str
    event_type: EventType
    actor: str
    message: str
    metadata: dict[str, Any] | None = None
    created_at: str


class IncidentEventCreate(BaseModel):
    event_type: EventType = "note"
    actor: str = Field(default="Incident Commander", min_length=1, max_length=100)
    message: str = Field(min_length=1, max_length=4000)
    metadata: dict[str, Any] | None = None


class AITriageResult(BaseModel):
    root_cause_hypothesis: str
    severity_assessment: str
    confidence: float
    immediate_mitigations: list[str]
    diagnostic_commands: list[str]
    customer_impact_summary: str
    model: str
    generated_at: str
    hindsight_context_used: bool = False


class IncidentOut(BaseModel):
    id: str
    title: str
    summary: str
    severity: SeverityLevel
    status: IncidentStatus
    service: str
    environment: str
    commander: str
    error_rate: float
    latency_p99_ms: int
    impacted_users: int
    ai_triage: AITriageResult | None = None
    ai_postmortem: str | None = None
    hindsight_retained: bool = False
    hindsight_last_retained_at: str | None = None
    created_at: str
    updated_at: str
    resolved_at: str | None = None


class IncidentDetailOut(IncidentOut):
    events: list[IncidentEventOut] = []
    actions: list[IncidentActionOut] = []


class IncidentCreate(BaseModel):
    title: str = Field(min_length=3, max_length=200)
    summary: str = Field(min_length=5, max_length=4000)
    severity: SeverityLevel = "SEV2"
    service: str = Field(min_length=2, max_length=100)
    environment: str = Field(default="production", min_length=2, max_length=50)
    commander: str = Field(default="On-Call SRE", min_length=2, max_length=100)
    error_rate: float = Field(default=0.0, ge=0.0, le=100.0)
    latency_p99_ms: int = Field(default=0, ge=0)
    impacted_users: int = Field(default=0, ge=0)


class IncidentUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=3, max_length=200)
    summary: str | None = Field(default=None, min_length=5, max_length=4000)
    severity: SeverityLevel | None = None
    status: IncidentStatus | None = None
    service: str | None = None
    commander: str | None = None
    error_rate: float | None = Field(default=None, ge=0.0, le=100.0)
    latency_p99_ms: int | None = Field(default=None, ge=0)
    impacted_users: int | None = Field(default=None, ge=0)


class TelemetryPointOut(BaseModel):
    timestamp: str
    service: str
    error_rate: float
    latency_p99_ms: int
    throughput_rps: int
    active_alerts: int


class DashboardOverviewOut(BaseModel):
    total_incidents: int
    active_incidents: int
    sev1_count: int
    resolved_count: int
    mean_p99_ms: int
    total_impacted_users: int
    severity_breakdown: dict[str, int]
    status_breakdown: dict[str, int]
    telemetry_series: list[TelemetryPointOut]


class IntegrationStatusItem(BaseModel):
    name: str
    configured: bool
    connected: bool
    status: Literal["connected", "unconfigured", "error"]
    detail: str
    model_or_endpoint: str | None = None


class IntegrationsStatusOut(BaseModel):
    database: IntegrationStatusItem
    groq: IntegrationStatusItem
    hindsight: IntegrationStatusItem


class TriageRequest(BaseModel):
    include_hindsight_memory: bool = True
    extra_context: str = ""


class CopilotChatRequest(BaseModel):
    incident_id: str | None = None
    message: str = Field(min_length=1, max_length=4000)
    include_hindsight_memory: bool = True


class CopilotChatResponse(BaseModel):
    reply: str
    model: str
    hindsight_memories_used: int = 0
    usage: dict[str, Any] | None = None


class MemoryRetainRequest(BaseModel):
    incident_id: str | None = None
    content: str = Field(min_length=3, max_length=10000)
    context: str | None = None
    bank_id: str | None = None


class MemoryRecallRequest(BaseModel):
    query: str = Field(min_length=2, max_length=2000)
    bank_id: str | None = None
    limit: int = Field(default=6, ge=1, le=25)


class MemoryReflectRequest(BaseModel):
    query: str = Field(min_length=2, max_length=2000)
    bank_id: str | None = None


class MemoryAuditItemOut(BaseModel):
    id: int
    operation: str
    bank_id: str
    incident_id: str | None = None
    query_or_summary: str
    status: str
    detail: str | None = None
    created_at: str
