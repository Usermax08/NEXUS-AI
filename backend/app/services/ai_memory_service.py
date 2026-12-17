"""Orchestration service combining SQLite incidents, Groq inference, and Hindsight memory."""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app.database.db import db_session
from app.integrations.exceptions import IntegrationError
from app.integrations.groq_client import GroqIntegration
from app.integrations.hindsight_client_adapter import HindsightIntegration
from app.schemas import (
    AITriageResult,
    CopilotChatResponse,
    IncidentActionCreate,
    MemoryAuditItemOut,
)
from app.services.incident_service import IncidentService


def _utc_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


class AIMemoryService:
    """Coordinates Groq AI analysis with Hindsight persistent memory and SQLite audit logs."""

    def __init__(
        self,
        incident_service: IncidentService | None = None,
        groq: GroqIntegration | None = None,
        hindsight: HindsightIntegration | None = None,
        db_path: Path | None = None,
    ) -> None:
        self.db_path = db_path
        self.incidents = incident_service or IncidentService(db_path=db_path)
        self.groq = groq or GroqIntegration()
        self.hindsight = hindsight or HindsightIntegration()

    async def _log_memory_audit(
        self,
        *,
        operation: str,
        bank_id: str,
        incident_id: str | None,
        query_or_summary: str,
        status: str,
        detail: str | None = None,
    ) -> None:
        async with db_session(self.db_path) as conn:
            await conn.execute(
                """
                INSERT INTO memory_audit_log (
                    operation, bank_id, incident_id, query_or_summary, status, detail, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (operation, bank_id, incident_id, query_or_summary[:500], status, detail, _utc_now()),
            )

    async def list_memory_audit(self, limit: int = 30) -> list[MemoryAuditItemOut]:
        async with db_session(self.db_path) as conn:
            cur = await conn.execute(
                "SELECT * FROM memory_audit_log ORDER BY id DESC LIMIT ?",
                (limit,),
            )
            rows = await cur.fetchall()
            return [
                MemoryAuditItemOut(
                    id=r["id"],
                    operation=r["operation"],
                    bank_id=r["bank_id"],
                    incident_id=r["incident_id"],
                    query_or_summary=r["query_or_summary"],
                    status=r["status"],
                    detail=r["detail"],
                    created_at=r["created_at"],
                )
                for r in rows
            ]

    async def run_incident_triage(
        self,
        incident_id: str,
        *,
        include_hindsight_memory: bool = True,
        extra_context: str = "",
        add_mitigations_to_checklist: bool = True,
    ) -> AITriageResult:
        detail = await self.incidents.get_incident(incident_id)
        if not detail:
            raise KeyError(f"Incident '{incident_id}' not found.")

        recalled: list[dict[str, Any]] = []
        if include_hindsight_memory and self.hindsight.settings.is_hindsight_configured:
            query = f"{detail.service} {detail.title} {detail.summary[:240]}"
            bank_id = self.hindsight.resolve_bank_id()
            try:
                recalled = await self.hindsight.recall(query=query, bank_id=bank_id, limit=5)
                await self._log_memory_audit(
                    operation="recall",
                    bank_id=bank_id,
                    incident_id=incident_id,
                    query_or_summary=query,
                    status="success",
                    detail=f"Recalled {len(recalled)} memories for AI triage.",
                )
            except IntegrationError as exc:
                await self._log_memory_audit(
                    operation="recall",
                    bank_id=bank_id,
                    incident_id=incident_id,
                    query_or_summary=query,
                    status="error",
                    detail=str(exc),
                )

        triage = await self.groq.triage_incident(
            incident=detail.model_dump(),
            events=[e.model_dump() for e in detail.events],
            recalled_memories=recalled,
            extra_context=extra_context,
        )
        await self.incidents.save_triage_result(incident_id, triage)

        if add_mitigations_to_checklist:
            existing_titles = {a.title.strip().lower() for a in detail.actions}
            for step in triage.immediate_mitigations[:3]:
                if step.strip().lower() not in existing_titles:
                    await self.incidents.add_action(
                        incident_id,
                        IncidentActionCreate(
                            title=step.strip(),
                            owner=detail.commander,
                            source="groq_ai",
                        ),
                    )
        return triage

    async def generate_incident_postmortem(self, incident_id: str) -> str:
        detail = await self.incidents.get_incident(incident_id)
        if not detail:
            raise KeyError(f"Incident '{incident_id}' not found.")

        recalled: list[dict[str, Any]] = []
        if self.hindsight.settings.is_hindsight_configured:
            bank_id = self.hindsight.resolve_bank_id()
            try:
                recalled = await self.hindsight.recall(
                    query=f"postmortem root cause {detail.service} {detail.title}",
                    bank_id=bank_id,
                    limit=4,
                )
            except IntegrationError:
                recalled = []

        postmortem = await self.groq.generate_postmortem(
            incident=detail.model_dump(),
            events=[e.model_dump() for e in detail.events],
            actions=[a.model_dump() for a in detail.actions],
            recalled_memories=recalled,
        )
        await self.incidents.save_postmortem(incident_id, postmortem, self.groq.settings.groq_model)
        return postmortem

    async def copilot_chat(
        self,
        *,
        message: str,
        incident_id: str | None = None,
        include_hindsight_memory: bool = True,
    ) -> CopilotChatResponse:
        incident_data: dict[str, Any] | None = None
        recall_query = message

        if incident_id:
            detail = await self.incidents.get_incident(incident_id)
            if not detail:
                raise KeyError(f"Incident '{incident_id}' not found.")
            incident_data = detail.model_dump()
            recall_query = f"{detail.service} {detail.title} {message}"

        recalled: list[dict[str, Any]] = []
        if include_hindsight_memory and self.hindsight.settings.is_hindsight_configured:
            bank_id = self.hindsight.resolve_bank_id()
            try:
                recalled = await self.hindsight.recall(query=recall_query, bank_id=bank_id, limit=5)
                await self._log_memory_audit(
                    operation="recall",
                    bank_id=bank_id,
                    incident_id=incident_id,
                    query_or_summary=recall_query,
                    status="success",
                    detail=f"Copilot recalled {len(recalled)} memories.",
                )
            except IntegrationError as exc:
                await self._log_memory_audit(
                    operation="recall",
                    bank_id=bank_id,
                    incident_id=incident_id,
                    query_or_summary=recall_query,
                    status="error",
                    detail=str(exc),
                )

        return await self.groq.copilot_chat(
            message=message,
            incident=incident_data,
            recalled_memories=recalled,
        )

    async def retain_memory(
        self,
        *,
        content: str,
        incident_id: str | None = None,
        context: str | None = None,
        bank_id: str | None = None,
    ) -> dict[str, Any]:
        target_bank = self.hindsight.resolve_bank_id(bank_id)
        metadata: dict[str, str] = {"source": "nexus-ai"}
        tags = ["incident-response"]

        if incident_id:
            detail = await self.incidents.get_incident(incident_id)
            if not detail:
                raise KeyError(f"Incident '{incident_id}' not found.")
            metadata["incident_id"] = detail.id
            metadata["service"] = detail.service
            metadata["severity"] = detail.severity
            tags.extend([detail.service, detail.severity.lower()])

        try:
            result = await self.hindsight.retain(
                content=content,
                bank_id=target_bank,
                context=context or f"NEXUS AI incident memory ({incident_id or 'global'})",
                document_id=incident_id,
                metadata=metadata,
                tags=tags,
            )
            await self._log_memory_audit(
                operation="retain",
                bank_id=target_bank,
                incident_id=incident_id,
                query_or_summary=content,
                status="success",
                detail=f"Retained {result.get('items_count', 1)} item(s).",
            )
            if incident_id:
                await self.incidents.mark_hindsight_retained(incident_id, target_bank)
            return result
        except IntegrationError as exc:
            await self._log_memory_audit(
                operation="retain",
                bank_id=target_bank,
                incident_id=incident_id,
                query_or_summary=content,
                status="unconfigured" if "not configured" in str(exc).lower() else "error",
                detail=str(exc),
            )
            raise

    async def recall_memory(
        self,
        *,
        query: str,
        bank_id: str | None = None,
        limit: int = 6,
    ) -> dict[str, Any]:
        target_bank = self.hindsight.resolve_bank_id(bank_id)
        try:
            results = await self.hindsight.recall(query=query, bank_id=target_bank, limit=limit)
            await self._log_memory_audit(
                operation="recall",
                bank_id=target_bank,
                incident_id=None,
                query_or_summary=query,
                status="success",
                detail=f"Returned {len(results)} memory matches.",
            )
            return {"bank_id": target_bank, "query": query, "results": results}
        except IntegrationError as exc:
            await self._log_memory_audit(
                operation="recall",
                bank_id=target_bank,
                incident_id=None,
                query_or_summary=query,
                status="unconfigured" if "not configured" in str(exc).lower() else "error",
                detail=str(exc),
            )
            raise

    async def reflect_memory(
        self,
        *,
        query: str,
        bank_id: str | None = None,
    ) -> dict[str, Any]:
        target_bank = self.hindsight.resolve_bank_id(bank_id)
        try:
            result = await self.hindsight.reflect(query=query, bank_id=target_bank)
            await self._log_memory_audit(
                operation="reflect",
                bank_id=target_bank,
                incident_id=None,
                query_or_summary=query,
                status="success",
                detail="Reflection synthesized.",
            )
            return result
        except IntegrationError as exc:
            await self._log_memory_audit(
                operation="reflect",
                bank_id=target_bank,
                incident_id=None,
                query_or_summary=query,
                status="unconfigured" if "not configured" in str(exc).lower() else "error",
                detail=str(exc),
            )
            raise
