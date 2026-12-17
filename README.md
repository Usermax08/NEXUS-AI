# NEXUS AI — Incident Response Platform

Full-stack AI-assisted incident command and persistent memory workspace built with React, Vite, TypeScript, Tailwind CSS, FastAPI, SQLite, Groq, and Hindsight.

## Project Structure

```text
NEXUS-AI/
├── frontend/                  # React + Vite + TypeScript + Tailwind CSS + Recharts + Framer Motion
├── backend/
│   ├── app/
│   │   ├── api/               # FastAPI route handlers (incidents, ai, memory, health, telemetry)
│   │   ├── database/          # SQLite schema, connection management, seed bootstrap
│   │   ├── integrations/      # Real Groq SDK & Hindsight client adapters
│   │   ├── services/          # Business logic for incidents, AI triage, memory workflows
│   │   ├── config.py          # Pydantic settings loaded from backend/.env
│   │   ├── main.py            # FastAPI app factory & lifespan
│   │   └── schemas.py         # Request/response Pydantic models
│   ├── tests/                 # Pytest unit & API integration tests
│   ├── .env.example           # Environment template
│   └── requirements.txt
├── .gitignore
└── README.md
```

## Setup

### 1. Backend

```powershell
cd backend
uv venv --python 3.12
.\.venv\Scripts\Activate.ps1
uv pip install -r requirements.txt
Copy-Item .env.example .env
# Edit backend/.env with your real GROQ_API_KEY and HINDSIGHT_BASE_URL / HINDSIGHT_API_KEY
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

### 2. Frontend

```powershell
cd frontend
npm install
npm run dev
```

Frontend runs at `http://localhost:5173` and proxies `/api/*` requests to `http://127.0.0.1:8000`.

## Integrations

- **Groq (`backend/app/integrations/groq_client.py`)**: Uses the official `groq` Python SDK (`AsyncGroq`) for real incident triage, root-cause hypotheses, mitigation steps, and postmortem synthesis. Never fabricates completions when `GROQ_API_KEY` is unset.
- **Hindsight (`backend/app/integrations/hindsight_client_adapter.py`)**: Uses the official `hindsight-client` SDK (`retain`, `recall`, `reflect`) against your configured `HINDSIGHT_BASE_URL` and `HINDSIGHT_API_KEY` for persistent cross-incident memory. Never fabricates memory recalls when Hindsight is unconfigured or unreachable.
