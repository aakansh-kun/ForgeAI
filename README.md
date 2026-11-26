# ForgeAI — Autonomous Agent Foundry

ForgeAI is an autonomous AI agent factory built for the OceanAI / MariApps GenAI Engineer assessment. Given a one-paragraph agent brief and a set of supporting documents, ForgeAI inspects requirements, verifies groundability, synthesizes a declarative agent with RAG and tools, generates and runs an automated evaluation suite, diagnoses failures, applies targeted optimizations, and produces an honest quality report.

## Architecture

- **Frontend (`frontend/`)**: React + Vite + TypeScript, Framer Motion, Lucide Icons, Recharts, React Flow, React Three Fiber.
- **Backend (`backend/`)**: Python + FastAPI + Pydantic + SQLAlchemy + SQLite.
- **LLM Gateway (`backend/app/llm/`)**: Provider-independent abstraction (`LLMProvider`, `LLMGateway`) supporting Groq and Gemini with exponential backoff retries, automatic failover, and usage telemetry.
- **Artifacts (`runs/`)**: Persisted JSON artifacts for every factory run.

## Prerequisites

- Python 3.11+
- Node.js 20+ and npm

## Setup & Running Locally

### 1. Environment Variables

Copy `.env.example` to `.env` in the repository root and configure your API keys:

```bash
cp .env.example .env
```

Required / configurable variables:
- `PRIMARY_LLM_PROVIDER` (`groq` or `gemini`)
- `FALLBACK_LLM_PROVIDER` (`gemini` or `groq`)
- `GROQ_API_KEY`, `GROQ_MODEL`
- `GEMINI_API_KEY`, `GEMINI_MODEL`

### 2. Backend (FastAPI)

```bash
cd backend
python -m venv .venv
# Windows PowerShell:
.venv\Scripts\Activate.ps1
# macOS/Linux:
# source .venv/bin/activate

pip install -r requirements.txt
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Backend API will be available at `http://127.0.0.1:8000` (Swagger docs at `/docs`).

### 3. Frontend (React + Vite)

```bash
cd frontend
npm install
npm run dev
```

Frontend will be available at `http://localhost:5173` (with `/api` proxied to `http://127.0.0.1:8000`).
