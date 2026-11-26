from functools import lru_cache
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.api.routes_knowledge import get_knowledge_service
from app.db.session import get_db
from app.rag.knowledge_service import KnowledgeService
from app.schemas.intake import (
    ClarificationAnswerSubmit,
    FactoryRunCreate,
    FactoryRunDetailResponse,
    FactoryRunListItem,
    RequirementsUpdateRequest,
)
from app.services.groundability_service import GroundabilityService
from app.services.intake_service import IntakeError, IntakeService

router = APIRouter(prefix="/api/factory-runs", tags=["factory-runs"])


@lru_cache
def get_intake_service() -> IntakeService:
    return IntakeService()


def get_groundability_service(
    knowledge_service: KnowledgeService = Depends(get_knowledge_service),
    intake_service: IntakeService = Depends(get_intake_service),
) -> GroundabilityService:
    return GroundabilityService(
        knowledge_service=knowledge_service,
        intake_service=intake_service,
    )


def _raise_http(exc: IntakeError) -> None:
    raise HTTPException(status_code=exc.status_code, detail=exc.message)


@router.post("", response_model=FactoryRunDetailResponse, status_code=201)
def create_factory_run(
    payload: FactoryRunCreate,
    db: Session = Depends(get_db),
    service: IntakeService = Depends(get_intake_service),
) -> FactoryRunDetailResponse:
    try:
        return service.create_run(db, payload)
    except IntakeError as exc:
        _raise_http(exc)
        raise


@router.get("", response_model=list[FactoryRunListItem])
def list_factory_runs(
    db: Session = Depends(get_db),
    service: IntakeService = Depends(get_intake_service),
) -> list[FactoryRunListItem]:
    return service.list_runs(db)


@router.get("/{run_id}", response_model=FactoryRunDetailResponse)
def get_factory_run(
    run_id: str,
    db: Session = Depends(get_db),
    service: IntakeService = Depends(get_intake_service),
) -> FactoryRunDetailResponse:
    try:
        return service.get_run(db, run_id)
    except IntakeError as exc:
        _raise_http(exc)
        raise


@router.post("/{run_id}/intake", response_model=FactoryRunDetailResponse)
async def run_intake_analysis(
    run_id: str,
    db: Session = Depends(get_db),
    service: IntakeService = Depends(get_intake_service),
) -> FactoryRunDetailResponse:
    try:
        return await service.analyze_intake(db, run_id)
    except IntakeError as exc:
        _raise_http(exc)
        raise


@router.post("/{run_id}/clarify", response_model=FactoryRunDetailResponse)
async def submit_clarification_answer(
    run_id: str,
    payload: ClarificationAnswerSubmit,
    db: Session = Depends(get_db),
    service: IntakeService = Depends(get_intake_service),
) -> FactoryRunDetailResponse:
    try:
        return await service.submit_clarification(db, run_id, payload)
    except IntakeError as exc:
        _raise_http(exc)
        raise


@router.post("/{run_id}/requirements", response_model=FactoryRunDetailResponse)
async def generate_or_regenerate_requirements(
    run_id: str,
    db: Session = Depends(get_db),
    service: IntakeService = Depends(get_intake_service),
) -> FactoryRunDetailResponse:
    try:
        return await service.generate_requirements(db, run_id)
    except IntakeError as exc:
        _raise_http(exc)
        raise


@router.put("/{run_id}/requirements", response_model=FactoryRunDetailResponse)
def update_requirements(
    run_id: str,
    payload: RequirementsUpdateRequest,
    db: Session = Depends(get_db),
    service: IntakeService = Depends(get_intake_service),
) -> FactoryRunDetailResponse:
    try:
        return service.update_requirements(db, run_id, payload.requirements)
    except IntakeError as exc:
        _raise_http(exc)
        raise


@router.post("/{run_id}/groundability", response_model=FactoryRunDetailResponse)
async def run_groundability(
    run_id: str,
    db: Session = Depends(get_db),
    service: GroundabilityService = Depends(get_groundability_service),
) -> FactoryRunDetailResponse:
    try:
        return await service.run_groundability_check(db, run_id)
    except IntakeError as exc:
        _raise_http(exc)
        raise


@router.post("/{run_id}/recover", response_model=FactoryRunDetailResponse)
def recover_factory_run(
    run_id: str,
    db: Session = Depends(get_db),
    service: IntakeService = Depends(get_intake_service),
) -> FactoryRunDetailResponse:
    try:
        return service.recover_run(db, run_id)
    except IntakeError as exc:
        _raise_http(exc)
        raise
