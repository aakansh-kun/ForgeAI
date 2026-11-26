from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.api.routes_agents import router as agents_router
from app.api.routes_evaluation import router as evaluation_router
from app.api.routes_factory import router as factory_router
from app.api.routes_health import router as health_router
from app.api.routes_knowledge import router as knowledge_router
from app.api.routes_overview import router as overview_router
from app.api.routes_stubs import router as stubs_router
from app.core.config import get_settings
from app.core.logging import setup_logging
from app.db.session import init_db

setup_logging()
settings = get_settings()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Path(settings.runs_dir).mkdir(parents=True, exist_ok=True)
    Path(settings.storage_dir).mkdir(parents=True, exist_ok=True)
    init_db()
    yield


app = FastAPI(
    title="ForgeAI — Autonomous Agent Foundry",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health_router)
app.include_router(knowledge_router)
app.include_router(factory_router)
app.include_router(agents_router)
app.include_router(overview_router)
app.include_router(stubs_router)
app.include_router(evaluation_router)
