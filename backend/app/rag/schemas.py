from datetime import datetime
from typing import Any
from pydantic import BaseModel, Field


class DocumentSection(BaseModel):
    """Normalized internal representation produced by all document parsers."""

    document_id: str
    filename: str
    content: str
    page_number: int | None = None
    section_title: str | None = None
    row_number: int | None = None
    metadata: dict[str, Any] = Field(default_factory=dict)


class ChunkRecord(BaseModel):
    """Normalized chunk ready for embedding and FAISS indexing."""

    chunk_id: str
    document_id: str
    filename: str
    chunk_index: int
    page_number: int | None = None
    section_title: str | None = None
    row_number: int | None = None
    text: str
    char_count: int
    token_estimate: int


class KnowledgeBaseCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=128)
    description: str = ""
    chunk_size: int | None = Field(default=None, ge=128, le=4096)
    chunk_overlap: int | None = Field(default=None, ge=0, le=1024)


class KnowledgeBaseResponse(BaseModel):
    id: str
    name: str
    description: str
    index_status: str
    embedding_model: str
    chunk_size: int
    chunk_overlap: int
    document_count: int
    chunk_count: int
    index_error: str | None = None
    created_at: datetime
    updated_at: datetime


class DocumentResponse(BaseModel):
    id: str
    knowledge_base_id: str
    original_filename: str
    file_type: str
    mime_type: str
    size_bytes: int
    checksum: str
    processing_status: str
    page_count: int | None = None
    chunk_count: int
    processing_error: str | None = None
    created_at: datetime
    updated_at: datetime


class DocumentChunkResponse(BaseModel):
    id: str
    document_id: str
    filename: str
    chunk_index: int
    page_number: int | None = None
    section_title: str | None = None
    row_number: int | None = None
    text: str
    char_count: int
    token_estimate: int


class DocumentDetailResponse(BaseModel):
    document: DocumentResponse
    chunks: list[DocumentChunkResponse]


class UploadResultItem(BaseModel):
    filename: str
    accepted: bool
    document: DocumentResponse | None = None
    error: str | None = None


class UploadResponse(BaseModel):
    knowledge_base_id: str
    accepted_count: int
    rejected_count: int
    results: list[UploadResultItem]


class IndexBuildRequest(BaseModel):
    chunk_size: int | None = Field(default=None, ge=128, le=4096)
    chunk_overlap: int | None = Field(default=None, ge=0, le=1024)
    rebuild: bool = False


class RetrieveRequest(BaseModel):
    query: str = Field(..., min_length=1)
    top_k: int = Field(default=5, ge=1, le=50)
    similarity_threshold: float | None = Field(default=None, ge=-1.0, le=1.0)


class RetrievalHit(BaseModel):
    rank: int
    chunk_id: str
    document_id: str
    filename: str
    page_number: int | None = None
    section_title: str | None = None
    row_number: int | None = None
    score: float
    text: str


class RetrieveResponse(BaseModel):
    knowledge_base_id: str
    query: str
    top_k: int
    similarity_threshold: float | None = None
    total_hits: int
    hits: list[RetrievalHit]
