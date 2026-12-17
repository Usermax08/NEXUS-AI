"""SQLite-backed incident command, timeline, action items, and telemetry service."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import aiosqlite

from app.database.db import db_session
from app.schemas import (
    AITriageResult,
    DashboardOverviewOut,
    IncidentActionCreate,
    IncidentActionOut,
    IncidentCreate,
    IncidentDetailOut,
    IncidentEventCreate,
    IncidentEventOut,
    IncidentOut,
    IncidentUpdate,
    TelemetryPointOut,
)


def _utc_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _row_to_incident(row: aiosqlite.Row) -> IncidentOut:
    triage = None
    if row["ai_triage_json"]:
        try:
            triage = AITriageResult.model_validate_json(row["ai_triage_json"])
        except Exception:
            triage = None

    return IncidentOut(
        id=row["id"],
        title=row["title"],
        summary=row["summary"],
        severity=row["severity"],
        status=row["status"],
        service=row["service"],
        environment=row["environment"],
        commander=row["commander"],
        error_rate=float(row["error_rate"]),
        latency_p99_ms=int(row["latency_p99_ms"]),
        impacted_users=int(row["impacted_users"]),
        ai_triage=triage,
        ai_postmortem=row["ai_postmortem"],
        hindsight_retained=bool(row["hindsight_retained"]),
        hindsight_last_retained_at=row["hindsight_last_retained_at"],
        created_at=row["created_at"],
        updated_at=row["updated_at"],
        resolved_at=row["resolved_at"],
    )


def _row_to_event(row: aiosqlite.Row) -> IncidentEventOut:
    meta = None
    if row["metadata_json"]:
        try:
            meta = json.loads(row["metadata_json"])
        except Exception:
            meta = None
    return IncidentEventOut(
        id=row["id"],
        incident_id=row["incident_id"],
        event_type=row["event_type"],
        actor=row["actor"],
        message=row["message"],
        metadata=meta,
        created_at=row["created_at"],
    )


def _row_to_action(row: aiosqlite.Row) -> IncidentActionOut:
    return IncidentActionOut(
        id=row["id"],
        incident_id=row["incident_id"],
        title=row["title"],
        owner=row["owner"],
        completed=bool(row["completed"]),
        source=row["source"],
        created_at=row["created_at"],
    )


class IncidentService:
    """Manages incidents, timeline events, remediation checklists, and dashboard telemetry."""

    def __init__(self, db_path: Path | None = None) -> None:
        self.db_path = db_path

    async def list_incidents(
        self,
        *,
        status: str | None = None,
        severity: str | None = None,
        search: str | None = None,
    ) -> list[IncidentOut]:
        query = "SELECT * FROM incidents WHERE 1=1"
        params: list[Any] = []

        if status:
            query += " AND status = ?"
            params.append(status)
        if severity:
            query += " AND severity = ?"
            params.append(severity)
        if search:
            like = f"%{search.strip()}%"
            query += " AND (id LIKE ? OR title LIKE ? OR service LIKE ? OR summary LIKE ?)"
            params.extend([like, like, like, like])

        query += " ORDER BY CASE status WHEN 'resolved' THEN 1 ELSE 0 END, created_at DESC"

        async with db_session(self.db_path) as conn:
            cursor = await conn.execute(query, params)
            rows = await cursor.fetchall()
            return [_row_to_incident(row) for row in rows]

    async def get_incident(self, incident_id: str) -> IncidentDetailOut | None:
        async with db_session(self.db_path) as conn:
            cur = await conn.execute("SELECT * FROM incidents WHERE id = ?", (incident_id,))
            row = await cur.fetchone()
            if not row:
                return None

            ev_cur = await conn.execute(
                "SELECT * FROM incident_events WHERE incident_id = ? ORDER BY created_at DESC, id DESC",
                (incident_id,),
            )
            events = [_row_to_event(r) for r in await ev_cur.fetchall()]

            act_cur = await conn.execute(
                "SELECT * FROM incident_actions WHERE incident_id = ? ORDER BY completed ASC, id ASC",
                (incident_id,),
            )
            actions = [_row_to_action(r) for r in await act_cur.fetchall()]

            base = _row_to_incident(row)
            return IncidentDetailOut(**base.model_dump(), events=events, actions=actions)

    async def create_incident(self, payload: IncidentCreate) -> IncidentDetailOut:
        now = _utc_now()
        async with db_session(self.db_path) as conn:
            cur = await conn.execute("SELECT id FROM incidents")
            existing_ids = {r["id"] for r in await cur.fetchall()}
            seq = 42
            while f"INC-2026-{seq:03d}" in existing_ids:
                seq += 1
            incident_id = f"INC-2026-{seq:03d}"

            await conn.execute(
                """
                INSERT INTO incidents (
                    id, title, summary, severity, status, service, environment, commander,
                    error_rate, latency_p99_ms, impacted_users, created_at, updated_at
                ) VALUES (?, ?, ?, ?, 'investigating', ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    incident_id,
                    payload.title,
                    payload.summary,
                    payload.severity,
                    payload.service,
                    payload.environment,
                    payload.commander,
                    payload.error_rate,
                    payload.latency_p99_ms,
                    payload.impacted_users,
                    now,
                    now,
                ),
            )
            await conn.execute(
                """
                INSERT INTO incident_events (incident_id, event_type, actor, message, created_at)
                VALUES (?, 'alert', ?, ?, ?)
                """,
                (
                    incident_id,
                    payload.commander,
                    f"Incident declared ({payload.severity}) on {payload.service}: {payload.title}",
                    now,
                ),
            )

        detail = await self.get_incident(incident_id)
        assert detail is not None
        return detail

    async def update_incident(self, incident_id: str, payload: IncidentUpdate) -> IncidentDetailOut | None:
        updates = payload.model_dump(exclude_unset=True)
        if not updates:
            return await self.get_incident(incident_id)

        now = _utc_now()
        async with db_session(self.db_path) as conn:
            cur = await conn.execute("SELECT * FROM incidents WHERE id = ?", (incident_id,))
            existing = await cur.fetchone()
            if not existing:
                return None

            fields: list[str] = []
            params: list[Any] = []
            for key, value in updates.items():
                fields.append(f"{key} = ?")
                params.append(value)

            if "status" in updates:
                if updates["status"] == "resolved":
                    fields.append("resolved_at = ?")
                    params.append(now)
                elif existing["status"] == "resolved":
                    fields.append("resolved_at = NULL")

            fields.append("updated_at = ?")
            params.append(now)
            params.append(incident_id)

            await conn.execute(
                f"UPDATE incidents SET {', '.join(fields)} WHERE id = ?",
                params,
            )

            if "status" in updates and updates["status"] != existing["status"]:
                await conn.execute(
                    """
                    INSERT INTO incident_events (incident_id, event_type, actor, message, created_at)
                    VALUES (?, 'status_change', ?, ?, ?)
                    """,
                    (
                        incident_id,
                        updates.get("commander") or existing["commander"],
                        f"Status transitioned from {existing['status']} to {updates['status']}.",
                        now,
                    ),
                )

        return await self.get_incident(incident_id)

    async def add_event(self, incident_id: str, payload: IncidentEventCreate) -> IncidentEventOut | None:
        now = _utc_now()
        async with db_session(self.db_path) as conn:
            cur = await conn.execute("SELECT id FROM incidents WHERE id = ?", (incident_id,))
            if not await cur.fetchone():
                return None

            meta_json = json.dumps(payload.metadata) if payload.metadata else None
            insert_cur = await conn.execute(
                """
                INSERT INTO incident_events (incident_id, event_type, actor, message, metadata_json, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (incident_id, payload.event_type, payload.actor, payload.message, meta_json, now),
            )
            await conn.execute("UPDATE incidents SET updated_at = ? WHERE id = ?", (now, incident_id))
            event_id = insert_cur.lastrowid

            row_cur = await conn.execute("SELECT * FROM incident_events WHERE id = ?", (event_id,))
            row = await row_cur.fetchone()
            assert row is not None
            return _row_to_event(row)

    async def add_action(self, incident_id: str, payload: IncidentActionCreate) -> IncidentActionOut | None:
        now = _utc_now()
        async with db_session(self.db_path) as conn:
            cur = await conn.execute("SELECT id FROM incidents WHERE id = ?", (incident_id,))
            if not await cur.fetchone():
                return None

            insert_cur = await conn.execute(
                """
                INSERT INTO incident_actions (incident_id, title, owner, completed, source, created_at)
                VALUES (?, ?, ?, 0, ?, ?)
                """,
                (incident_id, payload.title, payload.owner, payload.source, now),
            )
            await conn.execute("UPDATE incidents SET updated_at = ? WHERE id = ?", (now, incident_id))
            action_id = insert_cur.lastrowid
            row_cur = await conn.execute("SELECT * FROM incident_actions WHERE id = ?", (action_id,))
            row = await row_cur.fetchone()
            assert row is not None
            return _row_to_action(row)

    async def toggle_action(self, incident_id: str, action_id: int, completed: bool) -> IncidentActionOut | None:
        now = _utc_now()
        async with db_session(self.db_path) as conn:
            cur = await conn.execute(
                "SELECT * FROM incident_actions WHERE id = ? AND incident_id = ?",
                (action_id, incident_id),
            )
            if not await cur.fetchone():
                return None

            await conn.execute(
                "UPDATE incident_actions SET completed = ? WHERE id = ?",
                (1 if completed else 0, action_id),
            )
            await conn.execute("UPDATE incidents SET updated_at = ? WHERE id = ?", (now, incident_id))
            row_cur = await conn.execute("SELECT * FROM incident_actions WHERE id = ?", (action_id,))
            row = await row_cur.fetchone()
            assert row is not None
            return _row_to_action(row)

    async def save_triage_result(self, incident_id: str, triage: AITriageResult) -> None:
        now = _utc_now()
        async with db_session(self.db_path) as conn:
            await conn.execute(
                "UPDATE incidents SET ai_triage_json = ?, updated_at = ? WHERE id = ?",
                (triage.model_dump_json(), now, incident_id),
            )
            await conn.execute(
                """
                INSERT INTO incident_events (incident_id, event_type, actor, message, metadata_json, created_at)
                VALUES (?, 'ai_triage', ?, ?, ?, ?)
                """,
                (
                    incident_id,
                    f"NEXUS AI ({triage.model})",
                    f"Groq triage completed (confidence {int(triage.confidence * 100)}%): {triage.root_cause_hypothesis}",
                    json.dumps({"hindsight_context_used": triage.hindsight_context_used}),
                    now,
                ),
            )

    async def save_postmortem(self, incident_id: str, postmortem: str, model: str) -> None:
        now = _utc_now()
        async with db_session(self.db_path) as conn:
            await conn.execute(
                "UPDATE incidents SET ai_postmortem = ?, updated_at = ? WHERE id = ?",
                (postmortem, now, incident_id),
            )
            await conn.execute(
                """
                INSERT INTO incident_events (incident_id, event_type, actor, message, created_at)
                VALUES (?, 'ai_triage', ?, ?, ?)
                """,
                (incident_id, f"NEXUS AI ({model})", "Generated blameless postmortem draft via Groq.", now),
            )

    async def mark_hindsight_retained(self, incident_id: str, bank_id: str) -> None:
        now = _utc_now()
        async with db_session(self.db_path) as conn:
            await conn.execute(
                "UPDATE incidents SET hindsight_retained = 1, hindsight_last_retained_at = ?, updated_at = ? WHERE id = ?",
                (now, now, incident_id),
            )
            await conn.execute(
                """
                INSERT INTO incident_events (incident_id, event_type, actor, message, created_at)
                VALUES (?, 'memory_retain', 'Hindsight Memory', ?, ?)
                """,
                (incident_id, f"Incident context retained in Hindsight bank '{bank_id}'.", now),
            )

    async def get_dashboard_overview(self) -> DashboardOverviewOut:
        async with db_session(self.db_path) as conn:
            cur = await conn.execute("SELECT * FROM incidents")
            incidents = await cur.fetchall()

            tel_cur = await conn.execute("SELECT * FROM telemetry_snapshots ORDER BY timestamp ASC")
            telemetry_rows = await tel_cur.fetchall()

        severity_breakdown = {"SEV1": 0, "SEV2": 0, "SEV3": 0, "SEV4": 0}
        status_breakdown = {"investigating": 0, "identified": 0, "monitoring": 0, "resolved": 0}

        active_count = 0
        sev1_count = 0
        resolved_count = 0
        p99_values: list[int] = []
        total_impacted = 0

        for inc in incidents:
            sev = inc["severity"]
            st = inc["status"]
            severity_breakdown[sev] = severity_breakdown.get(sev, 0) + 1
            status_breakdown[st] = status_breakdown.get(st, 0) + 1
            if st == "resolved":
                resolved_count += 1
            else:
                active_count += 1
                total_impacted += int(inc["impacted_users"])
                p99_values.append(int(inc["latency_p99_ms"]))
            if sev == "SEV1" and st != "resolved":
                sev1_count += 1

        mean_p99 = round(sum(p99_values) / len(p99_values)) if p99_values else 0

        telemetry_series = [
            TelemetryPointOut(
                timestamp=r["timestamp"],
                service=r["service"],
                error_rate=float(r["error_rate"]),
                latency_p99_ms=int(r["latency_p99_ms"]),
                throughput_rps=int(r["throughput_rps"]),
                active_alerts=int(r["active_alerts"]),
            )
            for r in telemetry_rows
        ]

        return DashboardOverviewOut(
            total_incidents=len(incidents),
            active_incidents=active_count,
            sev1_count=sev1_count,
            resolved_count=resolved_count,
            mean_p99_ms=mean_p99,
            total_impacted_users=total_impacted,
            severity_breakdown=severity_breakdown,
            status_breakdown=status_breakdown,
            telemetry_series=telemetry_series,
        )
