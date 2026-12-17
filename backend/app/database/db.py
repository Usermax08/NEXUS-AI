"""Async SQLite connection manager, schema migration, and initial operational seed."""

from __future__ import annotations

from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import AsyncIterator

import aiosqlite

from app.config import get_settings

SCHEMA_SQL = """
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS incidents (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    summary TEXT NOT NULL,
    severity TEXT NOT NULL,
    status TEXT NOT NULL,
    service TEXT NOT NULL,
    environment TEXT NOT NULL,
    commander TEXT NOT NULL,
    error_rate REAL NOT NULL DEFAULT 0.0,
    latency_p99_ms INTEGER NOT NULL DEFAULT 0,
    impacted_users INTEGER NOT NULL DEFAULT 0,
    ai_triage_json TEXT,
    ai_postmortem TEXT,
    hindsight_retained INTEGER NOT NULL DEFAULT 0,
    hindsight_last_retained_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    resolved_at TEXT
);

CREATE TABLE IF NOT EXISTS incident_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    incident_id TEXT NOT NULL,
    event_type TEXT NOT NULL,
    actor TEXT NOT NULL,
    message TEXT NOT NULL,
    metadata_json TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (incident_id) REFERENCES incidents(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS incident_actions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    incident_id TEXT NOT NULL,
    title TEXT NOT NULL,
    owner TEXT NOT NULL,
    completed INTEGER NOT NULL DEFAULT 0,
    source TEXT NOT NULL DEFAULT 'manual',
    created_at TEXT NOT NULL,
    FOREIGN KEY (incident_id) REFERENCES incidents(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS telemetry_snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp TEXT NOT NULL,
    service TEXT NOT NULL,
    error_rate REAL NOT NULL,
    latency_p99_ms INTEGER NOT NULL,
    throughput_rps INTEGER NOT NULL,
    active_alerts INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS memory_audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    operation TEXT NOT NULL,
    bank_id TEXT NOT NULL,
    incident_id TEXT,
    query_or_summary TEXT NOT NULL,
    status TEXT NOT NULL,
    detail TEXT,
    created_at TEXT NOT NULL
);
"""


def _iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


async def get_connection(db_path: Path | None = None) -> aiosqlite.Connection:
    target = db_path or get_settings().resolved_database_path
    target.parent.mkdir(parents=True, exist_ok=True)
    conn = await aiosqlite.connect(str(target))
    conn.row_factory = aiosqlite.Row
    await conn.execute("PRAGMA foreign_keys = ON;")
    await conn.execute("PRAGMA journal_mode = WAL;")
    return conn


@asynccontextmanager
async def db_session(db_path: Path | None = None) -> AsyncIterator[aiosqlite.Connection]:
    conn = await get_connection(db_path)
    try:
        yield conn
        await conn.commit()
    except Exception:
        await conn.rollback()
        raise
    finally:
        await conn.close()


async def init_database(db_path: Path | None = None) -> None:
    async with db_session(db_path) as conn:
        await conn.executescript(SCHEMA_SQL)
        cursor = await conn.execute("SELECT COUNT(*) AS cnt FROM incidents")
        row = await cursor.fetchone()
        if row and row["cnt"] == 0:
            await _seed_initial_data(conn)


async def _seed_initial_data(conn: aiosqlite.Connection) -> None:
    now = datetime.now(timezone.utc)

    incidents = [
        (
            "INC-2026-041",
            "Auth Gateway Token Verification Spike & 503s",
            (
                "Elevated 503 responses and JWKS cache misses on auth-gateway us-east-1 pods "
                "following ingress certificate rotation. P99 verification latency climbed from 42ms to 1,480ms."
            ),
            "SEV1",
            "investigating",
            "auth-gateway",
            "production",
            "Elena Vance",
            6.84,
            1480,
            18420,
            None,
            None,
            0,
            None,
            _iso(now - timedelta(minutes=38)),
            _iso(now - timedelta(minutes=4)),
            None,
        ),
        (
            "INC-2026-040",
            "Checkout Ledger Connection Pool Exhaustion",
            (
                "payments-core workers hitting max connection limit against primary PgBouncer pool "
                "during peak settlement batch window. Retries triggering downstream queue buildup."
            ),
            "SEV2",
            "identified",
            "payments-core",
            "production",
            "Marcus Chen",
            2.15,
            690,
            4310,
            None,
            None,
            0,
            None,
            _iso(now - timedelta(hours=2, minutes=15)),
            _iso(now - timedelta(minutes=19)),
            None,
        ),
        (
            "INC-2026-039",
            "Edge Telemetry Ingestion Lag in eu-central-1",
            (
                "Kafka consumer group telemetry-ingestor-v3 experiencing partition rebalance storm "
                "after autoscaler scale-in event. Lag peaked at 48,000 messages."
            ),
            "SEV3",
            "monitoring",
            "telemetry-ingestor",
            "production",
            "Priya Nair",
            0.42,
            310,
            620,
            None,
            None,
            0,
            None,
            _iso(now - timedelta(hours=5, minutes=10)),
            _iso(now - timedelta(minutes=45)),
            None,
        ),
        (
            "INC-2026-038",
            "Redis Session Eviction Burst After TTL Config Drift",
            (
                "Staging and canary edge nodes observed premature session invalidations due to "
                "misaligned maxmemory-policy deployment. Reverted Helm chart v2.14.8."
            ),
            "SEV3",
            "resolved",
            "session-cache",
            "production",
            "Devon Brooks",
            0.05,
            58,
            1900,
            None,
            None,
            0,
            None,
            _iso(now - timedelta(hours=14)),
            _iso(now - timedelta(hours=11, minutes=20)),
            _iso(now - timedelta(hours=11, minutes=20)),
        ),
    ]

    await conn.executemany(
        """
        INSERT INTO incidents (
            id, title, summary, severity, status, service, environment, commander,
            error_rate, latency_p99_ms, impacted_users, ai_triage_json, ai_postmortem,
            hindsight_retained, hindsight_last_retained_at, created_at, updated_at, resolved_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        incidents,
    )

    events = [
        (
            "INC-2026-041",
            "alert",
            "Prometheus Alertmanager",
            "AuthGatewayHigh503Rate fired: 5xx rate crossed 5.0% threshold in us-east-1.",
            None,
            _iso(now - timedelta(minutes=38)),
        ),
        (
            "INC-2026-041",
            "action",
            "Elena Vance",
            "Cordoned canary deployment auth-gateway-7f9d and pinned JWKS refresh interval to 60s.",
            None,
            _iso(now - timedelta(minutes=21)),
        ),
        (
            "INC-2026-041",
            "note",
            "Elena Vance",
            "Observing lock contention on in-memory key ring during burst token validation.",
            None,
            _iso(now - timedelta(minutes=4)),
        ),
        (
            "INC-2026-040",
            "alert",
            "Datadog Monitor",
            "PgBouncer active client connections at 98% capacity on payments-db-01.",
            None,
            _iso(now - timedelta(hours=2, minutes=15)),
        ),
        (
            "INC-2026-040",
            "status_change",
            "Marcus Chen",
            "Identified long-running reconciliation query holding idle-in-transaction slots.",
            None,
            _iso(now - timedelta(minutes=19)),
        ),
        (
            "INC-2026-039",
            "action",
            "Priya Nair",
            "Increased cooperative sticky rebalance timeout and pinned minimum replicas to 12.",
            None,
            _iso(now - timedelta(minutes=45)),
        ),
        (
            "INC-2026-038",
            "status_change",
            "Devon Brooks",
            "Rollback verified; session hit ratio stabilized above 99.4%. Incident marked resolved.",
            None,
            _iso(now - timedelta(hours=11, minutes=20)),
        ),
    ]

    await conn.executemany(
        """
        INSERT INTO incident_events (incident_id, event_type, actor, message, metadata_json, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        events,
    )

    actions = [
        ("INC-2026-041", "Verify JWKS cache hit rate after pod recycle", "Elena Vance", 1, "manual", _iso(now - timedelta(minutes=30))),
        ("INC-2026-041", "Fail over 30% auth traffic to us-west-2 warm standby", "On-Call SRE", 0, "manual", _iso(now - timedelta(minutes=14))),
        ("INC-2026-041", "Run Groq AI triage & recall prior auth-gateway incidents", "Incident Commander", 0, "manual", _iso(now - timedelta(minutes=6))),
        ("INC-2026-040", "Terminate idle-in-transaction queries older than 90s", "Marcus Chen", 1, "manual", _iso(now - timedelta(minutes=55))),
        ("INC-2026-040", "Throttle batch settlement concurrency from 64 to 24", "Marcus Chen", 0, "manual", _iso(now - timedelta(minutes=25))),
        ("INC-2026-039", "Confirm consumer lag drains below 500 messages", "Priya Nair", 0, "manual", _iso(now - timedelta(minutes=40))),
        ("INC-2026-038", "Add policy assertion in CI Helm lint for Redis eviction", "Devon Brooks", 1, "manual", _iso(now - timedelta(hours=11))),
    ]

    await conn.executemany(
        """
        INSERT INTO incident_actions (incident_id, title, owner, completed, source, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        actions,
    )

    telemetry_rows = []
    # 12 bi-hourly operational snapshots over the last 24h for deterministic telemetry visualization
    profile = [
        (0.18, 84, 4210, 1),
        (0.21, 92, 4390, 1),
        (0.19, 88, 4120, 1),
        (0.35, 118, 4680, 2),
        (0.95, 240, 5120, 2),
        (0.62, 175, 4890, 2),
        (0.41, 134, 4520, 1),
        (0.88, 290, 5310, 2),
        (1.94, 520, 5640, 3),
        (3.45, 810, 5890, 4),
        (5.12, 1210, 5740, 4),
        (6.84, 1480, 5420, 3),
    ]
    for idx, (err, p99, rps, alerts) in enumerate(profile):
        ts = now - timedelta(hours=(len(profile) - 1 - idx) * 2)
        telemetry_rows.append((_iso(ts), "edge-mesh", err, p99, rps, alerts))

    await conn.executemany(
        """
        INSERT INTO telemetry_snapshots (timestamp, service, error_rate, latency_p99_ms, throughput_rps, active_alerts)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        telemetry_rows,
    )
