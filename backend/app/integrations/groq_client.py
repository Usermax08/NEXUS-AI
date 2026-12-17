"""Real Groq API integration using the official groq AsyncGroq SDK."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any

from groq import AsyncGroq

from app.config import Settings, get_settings
from app.integrations.exceptions import (
    IntegrationNotConfiguredError,
    IntegrationRequestError,
)
from app.schemas import AITriageResult, CopilotChatResponse, IntegrationStatusItem


class GroqIntegration:
    """Adapter around AsyncGroq for incident triage, copilot chat, and postmortems."""

    def __init__(self, settings: Settings | None = None) -> None:
        self.settings = settings or get_settings()

    def _build_client(self) -> AsyncGroq:
        if not self.settings.is_groq_configured:
            raise IntegrationNotConfiguredError(
                "GROQ_API_KEY is not configured. Set GROQ_API_KEY in backend/.env to enable Groq inference."
            )
        return AsyncGroq(
            api_key=self.settings.groq_api_key.strip(),
            timeout=float(self.settings.groq_timeout_seconds),
        )

    async def check_status(self, verify_live: bool = False) -> IntegrationStatusItem:
        if not self.settings.is_groq_configured:
            return IntegrationStatusItem(
                name="Groq Inference",
                configured=False,
                connected=False,
                status="unconfigured",
                detail="GROQ_API_KEY is not set in backend/.env.",
                model_or_endpoint=self.settings.groq_model,
            )

        if not verify_live:
            return IntegrationStatusItem(
                name="Groq Inference",
                configured=True,
                connected=True,
                status="connected",
                detail="GROQ_API_KEY configured. Ready for live inference.",
                model_or_endpoint=self.settings.groq_model,
            )

        client = self._build_client()
        try:
            models = await client.models.list()
            count = len(getattr(models, "data", []) or [])
            return IntegrationStatusItem(
                name="Groq Inference",
                configured=True,
                connected=True,
                status="connected",
                detail=f"Authenticated with Groq API ({count} models available).",
                model_or_endpoint=self.settings.groq_model,
            )
        except Exception as exc:
            return IntegrationStatusItem(
                name="Groq Inference",
                configured=True,
                connected=False,
                status="error",
                detail=f"Groq API connectivity check failed: {exc}",
                model_or_endpoint=self.settings.groq_model,
            )
        finally:
            await client.close()

    async def triage_incident(
        self,
        incident: dict[str, Any],
        events: list[dict[str, Any]],
        recalled_memories: list[dict[str, Any]] | None = None,
        extra_context: str = "",
    ) -> AITriageResult:
        client = self._build_client()
        recalled_memories = recalled_memories or []

        memory_block = (
            "\n".join(
                f"- [{m.get('type', 'memory')}] {m.get('text', '')}"
                for m in recalled_memories
                if m.get("text")
            )
            or "None available."
        )
        timeline_block = (
            "\n".join(
                f"- ({e.get('created_at')}) [{e.get('event_type')}] {e.get('actor')}: {e.get('message')}"
                for e in events[:15]
            )
            or "No timeline events recorded yet."
        )

        system_prompt = (
            "You are NEXUS AI, a principal SRE and incident commander assistant. "
            "Analyze the active incident telemetry, timeline, and any recalled Hindsight memories. "
            "Respond ONLY with a valid JSON object matching these exact keys:\n"
            "{\n"
            '  "root_cause_hypothesis": "concise technical hypothesis",\n'
            '  "severity_assessment": "recommended severity and justification",\n'
            '  "confidence": 0.0,\n'
            '  "immediate_mitigations": ["actionable step 1", "actionable step 2", "actionable step 3"],\n'
            '  "diagnostic_commands": ["command or query 1", "command or query 2"],\n'
            '  "customer_impact_summary": "concise impact summary"\n'
            "}\n"
            "Confidence must be a float between 0.0 and 1.0."
        )

        user_prompt = (
            f"Incident ID: {incident['id']}\n"
            f"Title: {incident['title']}\n"
            f"Severity: {incident['severity']} | Status: {incident['status']}\n"
            f"Service: {incident['service']} ({incident['environment']})\n"
            f"Error Rate: {incident['error_rate']}% | P99 Latency: {incident['latency_p99_ms']}ms | "
            f"Impacted Users: {incident['impacted_users']}\n"
            f"Summary:\n{incident['summary']}\n\n"
            f"Recent Timeline:\n{timeline_block}\n\n"
            f"Recalled Persistent Memories (Hindsight):\n{memory_block}\n\n"
            f"Additional Operator Context:\n{extra_context or 'None provided.'}"
        )

        try:
            completion = await client.chat.completions.create(
                model=self.settings.groq_model,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                temperature=0.2,
                max_tokens=1200,
                response_format={"type": "json_object"},
            )
            raw_content = completion.choices[0].message.content or "{}"
            parsed = json.loads(raw_content)
        except json.JSONDecodeError as exc:
            raise IntegrationRequestError(f"Groq returned non-JSON triage payload: {exc}") from exc
        except Exception as exc:
            raise IntegrationRequestError(f"Groq triage request failed: {exc}") from exc
        finally:
            await client.close()

        confidence_raw = parsed.get("confidence", 0.7)
        try:
            confidence = max(0.0, min(1.0, float(confidence_raw)))
        except (TypeError, ValueError):
            confidence = 0.7

        return AITriageResult(
            root_cause_hypothesis=str(parsed.get("root_cause_hypothesis", "Insufficient telemetry to isolate root cause.")),
            severity_assessment=str(parsed.get("severity_assessment", f"Confirmed {incident['severity']}")),
            confidence=confidence,
            immediate_mitigations=[str(item) for item in (parsed.get("immediate_mitigations") or [])[:6]],
            diagnostic_commands=[str(item) for item in (parsed.get("diagnostic_commands") or [])[:6]],
            customer_impact_summary=str(parsed.get("customer_impact_summary", "Impact assessment pending verification.")),
            model=self.settings.groq_model,
            generated_at=datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
            hindsight_context_used=len(recalled_memories) > 0,
        )

    async def generate_postmortem(
        self,
        incident: dict[str, Any],
        events: list[dict[str, Any]],
        actions: list[dict[str, Any]],
        recalled_memories: list[dict[str, Any]] | None = None,
    ) -> str:
        client = self._build_client()
        recalled_memories = recalled_memories or []

        events_text = "\n".join(
            f"- {e['created_at']} [{e['event_type']}] {e['actor']}: {e['message']}"
            for e in events
        )
        actions_text = "\n".join(
            f"- [{'x' if a['completed'] else ' '}] {a['title']} (Owner: {a['owner']})"
            for a in actions
        )
        memories_text = "\n".join(f"- {m.get('text', '')}" for m in recalled_memories if m.get("text"))

        prompt = (
            f"Draft a concise, blameless engineering postmortem in Markdown for incident {incident['id']}.\n"
            f"Title: {incident['title']}\n"
            f"Service: {incident['service']} ({incident['environment']}) | Severity: {incident['severity']} | Status: {incident['status']}\n"
            f"Commander: {incident['commander']}\n"
            f"Metrics: error_rate={incident['error_rate']}%, p99={incident['latency_p99_ms']}ms, impacted_users={incident['impacted_users']}\n\n"
            f"Summary:\n{incident['summary']}\n\n"
            f"Timeline Events:\n{events_text or 'None'}\n\n"
            f"Action Items:\n{actions_text or 'None'}\n\n"
            f"Historical Hindsight Context:\n{memories_text or 'None'}\n\n"
            "Include sections: ## Executive Summary, ## Root Cause & Contributing Factors, "
            "## Timeline Highlights, ## Mitigation & Recovery, and ## Preventative Follow-ups."
        )

        try:
            completion = await client.chat.completions.create(
                model=self.settings.groq_model,
                messages=[
                    {
                        "role": "system",
                        "content": "You are a principal reliability engineer writing crisp, blameless postmortems strictly grounded in provided facts.",
                    },
                    {"role": "user", "content": prompt},
                ],
                temperature=0.25,
                max_tokens=1600,
            )
            return (completion.choices[0].message.content or "").strip()
        except Exception as exc:
            raise IntegrationRequestError(f"Groq postmortem generation failed: {exc}") from exc
        finally:
            await client.close()

    async def copilot_chat(
        self,
        message: str,
        incident: dict[str, Any] | None = None,
        recalled_memories: list[dict[str, Any]] | None = None,
    ) -> CopilotChatResponse:
        client = self._build_client()
        recalled_memories = recalled_memories or []

        context_parts = []
        if incident:
            context_parts.append(
                f"Active Incident {incident['id']} ({incident['severity']}, {incident['status']}): "
                f"{incident['title']} on {incident['service']} ({incident['environment']}). "
                f"Error rate: {incident['error_rate']}%, P99: {incident['latency_p99_ms']}ms, "
                f"Impacted users: {incident['impacted_users']}. Summary: {incident['summary']}"
            )
        if recalled_memories:
            mem_lines = "\n".join(f"- {m.get('text', '')}" for m in recalled_memories if m.get("text"))
            context_parts.append(f"Recalled Hindsight Memories:\n{mem_lines}")

        system_prompt = (
            "You are NEXUS AI Incident Copilot, assisting on-call engineers during live production incidents. "
            "Give concise, actionable, technically grounded guidance. Never invent metrics or logs not in context."
        )
        if context_parts:
            system_prompt += "\n\nOperational Context:\n" + "\n\n".join(context_parts)

        try:
            completion = await client.chat.completions.create(
                model=self.settings.groq_model,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": message},
                ],
                temperature=0.3,
                max_tokens=1000,
            )
            usage = None
            if getattr(completion, "usage", None):
                usage = {
                    "prompt_tokens": completion.usage.prompt_tokens,
                    "completion_tokens": completion.usage.completion_tokens,
                    "total_tokens": completion.usage.total_tokens,
                }
            return CopilotChatResponse(
                reply=(completion.choices[0].message.content or "").strip(),
                model=self.settings.groq_model,
                hindsight_memories_used=len(recalled_memories),
                usage=usage,
            )
        except Exception as exc:
            raise IntegrationRequestError(f"Groq copilot request failed: {exc}") from exc
        finally:
            await client.close()
