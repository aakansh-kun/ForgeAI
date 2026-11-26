from functools import lru_cache
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy.orm import Session
from app.db.session import get_db
from app.rag.knowledge_service import KnowledgeError, KnowledgeService
from app.rag.schemas import (
    DocumentDetailResponse,
    DocumentResponse,
    IndexBuildRequest,
    KnowledgeBaseCreate,
    KnowledgeBaseResponse,
    RetrieveRequest,
    RetrieveResponse,
    UploadResponse,
)

router = APIRouter(prefix="/api", tags=["knowledge"])


@lru_cache
def get_knowledge_service() -> KnowledgeService:
    return KnowledgeService()


def _raise_http(exc: KnowledgeError) -> None:
    raise HTTPException(status_code=exc.status_code, detail=exc.message)


@router.post("/knowledge-bases", response_model=KnowledgeBaseResponse, status_code=201)
def create_knowledge_base(
    payload: KnowledgeBaseCreate,
    db: Session = Depends(get_db),
    service: KnowledgeService = Depends(get_knowledge_service),
) -> KnowledgeBaseResponse:
    try:
        return service.create_kb(db, payload)
    except KnowledgeError as exc:
        _raise_http(exc)
        raise


@router.get("/knowledge-bases", response_model=list[KnowledgeBaseResponse])
def list_knowledge_bases(
    db: Session = Depends(get_db),
    service: KnowledgeService = Depends(get_knowledge_service),
) -> list[KnowledgeBaseResponse]:
    return service.list_kbs(db)


@router.get("/knowledge-bases/{kb_id}", response_model=KnowledgeBaseResponse)
def get_knowledge_base(
    kb_id: str,
    db: Session = Depends(get_db),
    service: KnowledgeService = Depends(get_knowledge_service),
) -> KnowledgeBaseResponse:
    try:
        return service.get_kb(db, kb_id)
    except KnowledgeError as exc:
        _raise_http(exc)
        raise


@router.delete("/knowledge-bases/{kb_id}", status_code=204)
def delete_knowledge_base(
    kb_id: str,
    db: Session = Depends(get_db),
    service: KnowledgeService = Depends(get_knowledge_service),
) -> None:
    try:
        service.delete_kb(db, kb_id)
    except KnowledgeError as exc:
        _raise_http(exc)


@router.post("/knowledge-bases/{kb_id}/documents", response_model=UploadResponse)
async def upload_documents(
    kb_id: str,
    files: list[UploadFile] = File(...),
    db: Session = Depends(get_db),
    service: KnowledgeService = Depends(get_knowledge_service),
) -> UploadResponse:
    try:
        return await service.upload_documents(db, kb_id, files)
    except KnowledgeError as exc:
        _raise_http(exc)
        raise


@router.get("/knowledge-bases/{kb_id}/documents", response_model=list[DocumentResponse])
def list_documents(
    kb_id: str,
    db: Session = Depends(get_db),
    service: KnowledgeService = Depends(get_knowledge_service),
) -> list[DocumentResponse]:
    try:
        return service.list_documents(db, kb_id)
    except KnowledgeError as exc:
        _raise_http(exc)
        raise


@router.post("/knowledge-bases/{kb_id}/index", response_model=KnowledgeBaseResponse)
def index_knowledge_base(
    kb_id: str,
    payload: IndexBuildRequest | None = None,
    db: Session = Depends(get_db),
    service: KnowledgeService = Depends(get_knowledge_service),
) -> KnowledgeBaseResponse:
    req = payload or IndexBuildRequest()
    try:
        return service.process_and_index_kb(
            db,
            kb_id,
            chunk_size=req.chunk_size,
            chunk_overlap=req.chunk_overlap,
        )
    except KnowledgeError as exc:
        _raise_http(exc)
        raise


@router.get("/documents/{doc_id}", response_model=DocumentDetailResponse)
def inspect_document(
    doc_id: str,
    db: Session = Depends(get_db),
    service: KnowledgeService = Depends(get_knowledge_service),
) -> DocumentDetailResponse:
    try:
        return service.get_document_detail(db, doc_id)
    except KnowledgeError as exc:
        _raise_http(exc)
        raise


@router.delete("/documents/{doc_id}", response_model=KnowledgeBaseResponse)
def delete_document(
    doc_id: str,
    db: Session = Depends(get_db),
    service: KnowledgeService = Depends(get_knowledge_service),
) -> KnowledgeBaseResponse:
    try:
        return service.delete_document(db, doc_id)
    except KnowledgeError as exc:
        _raise_http(exc)
        raise


@router.post("/knowledge-bases/{kb_id}/retrieve", response_model=RetrieveResponse)
def retrieve_from_knowledge_base(
    kb_id: str,
    payload: RetrieveRequest,
    db: Session = Depends(get_db),
    service: KnowledgeService = Depends(get_knowledge_service),
) -> RetrieveResponse:
    try:
        return service.retrieve(
            db,
            kb_id,
            payload.query,
            top_k=payload.top_k,
            similarity_threshold=payload.similarity_threshold,
        )
    except KnowledgeError as exc:
        _raise_http(exc)
        raise
