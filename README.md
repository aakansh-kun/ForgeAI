<div align="center">

# ⚓ FORGEAI — AUTONOMOUS AGENT FOUNDRY
### *Next-Generation Autonomous AI Engineering in a 2.5D Maritime Ocean Environment*

[![Live Production](https://img.shields.io/badge/Production%20Deployment-Online-34d399?style=for-the-badge&logo=vercel&logoColor=white)](https://forgeai-ashy.vercel.app)
[![Vercel Services](https://img.shields.io/badge/Vercel-FastAPI%20%2B%20Vite%20SPA-000000?style=for-the-badge&logo=vercel&logoColor=white)](https://forgeai-ashy.vercel.app)
[![Avg Quality](https://img.shields.io/badge/Benchmark%20Quality-92.5%25-38bdf8?style=for-the-badge&logo=shield&logoColor=white)](https://forgeai-ashy.vercel.app/evaluations)
[![License](https://img.shields.io/badge/License-MIT-a8bdd5?style=for-the-badge)](LICENSE)

<br/>

**[🌐 Experience Live Demo](https://forgeai-ashy.vercel.app)** • **[📡 API Health Check](https://forgeai-ashy.vercel.app/api/health)** • **[🚢 Radar & Evaluations](https://forgeai-ashy.vercel.app/evaluations)** • **[📖 Documentation](#-foundry-architecture)**

</div>

---

## 🧭 Executive Overview

**ForgeAI** is an autonomous AI agent foundry. Given only a high-level agent brief and supporting knowledge documents, ForgeAI autonomously decomposes requirements, verifies groundability against source material, synthesizes declarative agents with RAG and custom tools, generates synthetic golden evaluation suites, executes multi-turn benchmark trials, diagnoses execution failures, and autonomously applies targeted optimizations until the agent meets verifiable production standards.

The foundry is set against a **2.5D maritime ocean environment** featuring dynamic wave shaders, Day/Night atmospheric lighting, and WebGL Three.js holographic maritime radar instruments that track voyage progress and benchmark telemetry in real time.

---

## 📊 Live Platform Telemetry Dashboard

| Foundry Metric | Live Value | Status / Description |
| :--- | :--- | :--- |
| **Active Deployed Agents** | **`5`** | Full production agents with system prompts, tools, and RAG |
| **Foundry Voyages Completed** | **`8`** | Full end-to-end synthesis and refinement runs |
| **Average Benchmark Quality** | **`92.5%`** | Rigorous evaluation across precision, groundability & safety |
| **Automated Tests Executed** | **`118`** | Multi-turn golden evaluation test cases |
| **Primary LLM Provider** | **`Groq (qwen/qwen3.8-27b)`** | ~989 ms avg latency, ultra-high speed generation |
| **Fallback LLM Provider** | **`Google Gemini (gemini-3.1-flash-lite)`** | Seamless zero-downtime failover with exponential backoff |
| **Persistent Ship Navigation** | **`Active`** | Single source-of-truth nautical waypoint tracking across all routes |

---

## 🚀 Key Architectural Pillars

### 1. ⚙️ Autonomous 6-Stage Factory Lifecycle
```
User Brief + Documents
        │
        ▼
[ 1. Intake Analysis ] ──────► Decomposes domain tasks, constraints, and operational personas
        │
        ▼
[ 2. Groundability Audit ] ──► Cross-examines requirements against RAG knowledge vectors
        │
        ▼
[ 3. Agent Synthesis ] ──────► Constructs system instructions, tool schemas, and retrieval rules
        │
        ▼
[ 4. Golden Eval Suite ] ────► Synthesizes challenging multi-turn evaluation cases
        │
        ▼
[ 5. Benchmark Execution ] ──► Runs test matrix with hybrid LLM-as-Judge & heuristic rubrics
        │
        ▼
[ 6. Critic & Optimization ] ─► Autonomously patches prompts & tools if score < threshold
        │
        ▼
Production-Ready Verified Agent
```

### 2. 🌊 2.5D Maritime Ocean World & Holographic Radar
- **Depth-Layered Compositing**: Atmospheric sky, realistic distant mountains, dramatic sea cliffs with realistic vegetation, cascading waterfall, and an iconic lighthouse.
- **Dynamic Wave Shaders**: Multi-frequency canvas ocean displacement with foam textures, realistic water horizon blending, and organic shoreline masking.
- **Day / Night Atmospheric Lighting**: One-click diurnal lighting switch transitioning between golden daylight adventure and mysterious luminescent night deep-ocean blues.
- **Holographic Radar Visualizations**: Interactive Three.js WebGL instruments including 3D spherical radars, voyage route planners, and multi-dimensional benchmark radar sweeps.
- **Persistent Ship Synchronization**: A wooden sailing vessel actively navigates through a reserved marine corridor, smoothly voyaging between waypoints as you navigate between app views.

### 3. 🛡️ Dual-Provider LLM Gateway with Auto-Failover
- **Independent Provider Abstraction**: Pluggable provider layer decoupling factory logic from raw API SDKs.
- **Zero-Downtime Resilience**: Seamless automatic failover between Groq (Primary) and Google Gemini (Fallback) with jittered exponential backoff.
- **Telemetry & Quota Tracking**: Real-time per-request latency monitoring, failure logging, and token estimation.

### 4. 🔬 Hybrid Evaluation & Judge Architecture
- **Synthetic Test Generation**: Auto-generates edge-case queries, adversarial prompts, out-of-scope inquiries, and tool-calling validation scenarios.
- **Multi-Dimensional Scoring**: Evaluates agents on **Answer Accuracy**, **Source Groundability**, **Safety & Boundaries**, and **Tool Selection Precision**.
- **Autonomous Feedback Loop**: Failed test cases trigger the Critic-Optimizer, generating versioned improvements with verified quality deltas.

---

## 🏆 Verified Autonomous Improvements

Real benchmark data captured from ForgeAI foundry runs:

| Agent Name | Domain / Role | Initial Score | Optimized Score | Quality Delta | Iterations |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **Crestline Equipment Rentals** | Heavy machinery specs, rates & safety rules | `95.2%` | **`97.4%`** | **`+2.2%`** | 3 iterations |
| **BlueHarbor HR Policy Assistant** | Shore staff handbook & compliance boundaries | `88.5%` | **`100.0%`** | **`+11.5%`** | 1 iteration |
| **MV Horizon Crest Spares** | Shipboard engineering parts & procurement | `71.4%` | **`85.7%`** | **`+14.3%`** | 1 iteration |
| **Shore Staff HR Assistant** | Policy inquiries & tax-advice refusal safety | `78.2%` | **`86.8%`** | **`+8.6%`** | 1 iteration |

---

## 🛠️ Technology Stack

```
ForgeAI Monorepo
├── frontend/                     # Modern React 18 SPA
│   ├── React 18 + Vite + TypeScript
│   ├── Three.js + React Three Fiber   (Holographic Radar & 3D Telemetry)
│   ├── HTML5 Canvas 2D Shader Engine  (Ocean Wave & Water Simulation)
│   ├── Framer Motion                  (Smooth Spring Transitions)
│   ├── Lucide React                   (Technical Maritime Iconography)
│   └── Recharts                       (Quality Trend Analytics)
│
├── backend/                      # High-Performance Python Backend
│   ├── FastAPI + Uvicorn + Pydantic v2
│   ├── SQLAlchemy + SQLite            (Persistent Runs & Agent Catalog)
│   ├── PyTorch (CPU-optimized)        (Vector Embeddings & RAG Engine)
│   ├── Sentence-Transformers          (Semantic Search & Dense Retrieval)
│   ├── Groq Python SDK                (Primary High-Speed Inference)
│   └── Google GenAI SDK               (Fallback Reliable Multimodal LLM)
│
└── deployment/                   # Cloud Infrastructure
    ├── Vercel Services (Fluid Compute & Large Functions)
    └── Unified Production Domain
```

---

## 📦 Directory Structure

```
ForgeAI/
├── .github/                      # Workflows & CI automation
├── backend/
│   ├── app/
│   │   ├── api/                  # FastAPI routers (agents, factory, eval, rag)
│   │   ├── core/                 # App configuration & logging
│   │   ├── db/                   # SQLAlchemy database models & session
│   │   ├── llm/                  # LLM Gateway, Groq & Gemini providers
│   │   ├── prompts/              # Prompts for intake, synthesis, judge, critic
│   │   ├── rag/                  # Embeddings, chunking, vector stores, parsers
│   │   ├── schemas/              # Pydantic validation models
│   │   ├── services/             # Foundry pipeline orchestrator & runtime
│   │   └── tools/                # Native agent tools (csv, calculator, date)
│   ├── requirements.txt          # Python dependencies (pinned CPU PyTorch)
│   └── tests/                    # Backend automated test suites
├── demo_data/                    # Seed datasets (HR policy, maritime spares)
├── demo_runs/                    # Gold-standard baseline runs
├── frontend/
│   ├── public/assets/            # 2.5D environment art & transparent ship sprites
│   └── src/
│       ├── components/           # Radar 3D visualizers, ocean canvas, shell
│       ├── lib/                  # Typed API clients & formatters
│       ├── pages/                # Overview, Factory, Agents, Evaluations, RAG
│       └── types/                # TypeScript interface definitions
├── runs/                         # Serialized JSON artifacts for all foundry runs
├── vercel.json                   # Vercel Services routing configuration
└── README.md                     # Project showcase dashboard
```

---

## ⚡ Quickstart & Local Setup

### 1. Prerequisites
- **Python**: 3.11+
- **Node.js**: 20+ and `npm`
- **Git**

### 2. Clone & Configure Environment
```bash
git clone https://github.com/aakansh-kun/ForgeAI.git
cd ForgeAI
cp .env.example .env
```

Edit `.env` with your API credentials:
```ini
PRIMARY_LLM_PROVIDER=groq
FALLBACK_LLM_PROVIDER=gemini

GROQ_API_KEY=your_groq_api_key_here
GROQ_MODEL=qwen/qwen3.8-27b

GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-3.1-flash-lite
```

### 3. Start Backend (FastAPI)
```bash
cd backend
python -m venv .venv

# On Windows PowerShell:
.venv\Scripts\Activate.ps1
# On macOS / Linux:
# source .venv/bin/activate

pip install -r requirements.txt
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```
*Backend Swagger interactive docs available at: `http://127.0.0.1:8000/docs`*

### 4. Start Frontend (Vite SPA)
```bash
# Open a separate terminal
cd frontend
npm install
npm run dev
```
*Frontend interface available at: `http://127.0.0.1:5173`*

---

## 🚢 Deployment (Vercel)

ForgeAI is pre-configured with Vercel Services to deploy both the Python FastAPI backend and the Vite React frontend under a single unified domain with zero CORS complications.

```bash
# Deploy to production
npx vercel deploy --prod
```

---

## 📄 License

This project is licensed under the [MIT License](LICENSE).

---

<div align="center">
Built with ⚓ for the <b>OceanAI / MariApps GenAI Engineer Assessment</b>
</div>
