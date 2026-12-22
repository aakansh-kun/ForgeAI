import hashlib
import logging
from pathlib import Path
import re
import shutil
import uuid
from fastapi import UploadFile
from sqlalchemy.orm import Session
from app.core.config import Settings, get_settings
from app.db.models import Document, DocumentChunk, KnowledgeBase
from app.rag.chunker import StructureAwareChunker
from app.rag.embeddings import EmbeddingError, EmbeddingService, LocalSentenceTransformerEmbeddingService
from app.rag.parsers import DocumentParseError, ParserRegistry, build_default_parser_registry
from app.rag.schemas import (
    ChunkRecord,
    DocumentChunkResponse,
    DocumentDetailResponse,
    DocumentResponse,
    KnowledgeBaseCreate,
    KnowledgeBaseResponse,
    RetrievalHit,
    RetrieveResponse,
    UploadResponse,
    UploadResultItem,
)
from app.rag.vector_store import FAISSVectorStore, VectorStoreError

logger = logging.getLogger(__name__)

_SAFE_NAME_RE = re.compile(r"[^A-Za-z0-9._-]+")


class KnowledgeError(Exception):
    """Domain error with HTTP status code for KnowledgeService operations."""

    def __init__(self, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def _sanitize_filename(filename: str) -> str:
    base = Path(filename or "upload").name
    cleaned = _SAFE_NAME_RE.sub("_", base).strip("._")
    return cleaned or "document"


class KnowledgeService:
    """Domain-independent service managing KnowledgeBases, Documents, Chunking, Embeddings, and FAISS."""

    def __init__(
        self,
        settings: Settings | None = None,
        parser_registry: ParserRegistry | None = None,
        embedding_service: EmbeddingService | None = None,
    ) -> None:
        self.settings = settings or get_settings()
        self.parser_registry = parser_registry or build_default_parser_registry()
        self.embedding_service = embedding_service or LocalSentenceTransformerEmbeddingService(
            model_name=self.settings.embedding_model,
            batch_size=self.settings.embedding_batch_size,
        )
        self.storage_root = Path(self.settings.storage_dir).resolve()
        self.docs_root = self.storage_root / "documents"
        self.indexes_root = self.storage_root / "indexes"
        self.docs_root.mkdir(parents=True, exist_ok=True)
        self.indexes_root.mkdir(parents=True, exist_ok=True)

    def _kb_to_schema(self, kb: KnowledgeBase) -> KnowledgeBaseResponse:
        return KnowledgeBaseResponse(
            id=kb.id,
            name=kb.name,
            description=kb.description,
            index_status=kb.index_status,
            embedding_model=kb.embedding_model,
            chunk_size=kb.chunk_size,
            chunk_overlap=kb.chunk_overlap,
            document_count=kb.document_count,
            chunk_count=kb.chunk_count,
            index_error=kb.index_error,
            created_at=kb.created_at,
            updated_at=kb.updated_at,
        )

    def _doc_to_schema(self, doc: Document) -> DocumentResponse:
        return DocumentResponse(
            id=doc.id,
            knowledge_base_id=doc.knowledge_base_id,
            original_filename=doc.original_filename,
            file_type=doc.file_type,
            mime_type=doc.mime_type,
            size_bytes=doc.size_bytes,
            checksum=doc.checksum,
            processing_status=doc.processing_status,
            page_count=doc.page_count,
            chunk_count=doc.chunk_count,
            processing_error=doc.processing_error,
            created_at=doc.created_at,
            updated_at=doc.updated_at,
        )

    def _vector_store(self, kb_id: str) -> FAISSVectorStore:
        return FAISSVectorStore(self.indexes_root / kb_id)

    def create_kb(self, db: Session, payload: KnowledgeBaseCreate) -> KnowledgeBaseResponse:
        chunk_size = payload.chunk_size or self.settings.default_chunk_size
        chunk_overlap = payload.chunk_overlap if payload.chunk_overlap is not None else self.settings.default_chunk_overlap
        if chunk_overlap >= chunk_size:
            raise KnowledgeError("chunk_overlap must be smaller than chunk_size.", status_code=400)

        kb = KnowledgeBase(
            name=payload.name.strip(),
            description=payload.description.strip(),
            index_status="empty",
            embedding_model=self.embedding_service.model_name,
            chunk_size=chunk_size,
            chunk_overlap=chunk_overlap,
        )
        db.add(kb)
        db.commit()
        db.refresh(kb)
        return self._kb_to_schema(kb)

    def list_kbs(self, db: Session) -> list[KnowledgeBaseResponse]:
        rows = db.query(KnowledgeBase).order_by(KnowledgeBase.created_at.desc()).all()
        return [self._kb_to_schema(kb) for kb in rows]

    def get_kb(self, db: Session, kb_id: str) -> KnowledgeBaseResponse:
        kb = db.query(KnowledgeBase).filter(KnowledgeBase.id == kb_id).first()
        if not kb:
            raise KnowledgeError(f"Knowledge base '{kb_id}' not found.", status_code=404)
        return self._kb_to_schema(kb)

    def delete_kb(self, db: Session, kb_id: str) -> None:
        kb = db.query(KnowledgeBase).filter(KnowledgeBase.id == kb_id).first()
        if not kb:
            raise KnowledgeError(f"Knowledge base '{kb_id}' not found.", status_code=404)

        for doc in kb.documents:
            doc_dir = self.docs_root / doc.id
            if doc_dir.exists():
                shutil.rmtree(doc_dir, ignore_errors=True)

        self._vector_store(kb_id).delete()
        db.delete(kb)
        db.commit()

    async def upload_documents(
        self,
        db: Session,
        kb_id: str,
        files: list[UploadFile],
    ) -> UploadResponse:
        kb = db.query(KnowledgeBase).filter(KnowledgeBase.id == kb_id).first()
        if not kb:
            raise KnowledgeError(f"Knowledge base '{kb_id}' not found.", status_code=404)
        if not files:
            raise KnowledgeError("No files provided for upload.", status_code=400)

        max_bytes = self.settings.max_upload_size_mb * 1024 * 1024
        allowed_exts = {e.lower() for e in self.settings.allowed_extensions}
        results: list[UploadResultItem] = []
        accepted = 0
        rejected = 0

        for upload in files:
            raw_name = upload.filename or "unnamed"
            safe_display_name = Path(raw_name).name
            ext = Path(safe_display_name).suffix.lower()

            if ext not in allowed_exts:
                rejected += 1
                results.append(
                    UploadResultItem(
                        filename=safe_display_name,
                        accepted=False,
                        error=f"Unsupported file type '{ext or 'none'}'. Allowed: {', '.join(sorted(allowed_exts))}.",
                    )
                )
                continue

            content = await upload.read()
            size = len(content)
            if size == 0:
                rejected += 1
                results.append(
                    UploadResultItem(
                        filename=safe_display_name,
                        accepted=False,
                        error="File is empty (0 bytes).",
                    )
                )
                continue

            if size > max_bytes:
                rejected += 1
                results.append(
                    UploadResultItem(
                        filename=safe_display_name,
                        accepted=False,
                        error=f"File exceeds maximum allowed size of {self.settings.max_upload_size_mb} MB.",
                    )
                )
                continue

            checksum = hashlib.sha256(content).hexdigest()
            duplicate = (
                db.query(Document)
                .filter(Document.knowledge_base_id == kb_id, Document.checksum == checksum)
                .first()
            )
            if duplicate:
                rejected += 1
                results.append(
                    UploadResultItem(
                        filename=safe_display_name,
                        accepted=False,
                        error=f"Duplicate file already exists in this knowledge base ('{duplicate.original_filename}').",
                    )
                )
                continue

            doc_id = str(uuid.uuid4())
            stored_name = f"{_sanitize_filename(Path(safe_display_name).stem)}{ext}"
            doc_dir = (self.docs_root / doc_id).resolve()
            if not str(doc_dir).startswith(str(self.docs_root)):
                raise KnowledgeError("Invalid storage path resolution.", status_code=400)
            doc_dir.mkdir(parents=True, exist_ok=True)
            file_path = doc_dir / stored_name
            file_path.write_bytes(content)

            doc = Document(
                id=doc_id,
                knowledge_base_id=kb_id,
                original_filename=safe_display_name,
                stored_filename=stored_name,
                storage_path=str(file_path),
                file_type=ext.lstrip("."),
                mime_type=upload.content_type or "application/octet-stream",
                size_bytes=size,
                checksum=checksum,
                processing_status="uploaded",
            )
            db.add(doc)
            db.commit()
            db.refresh(doc)

            accepted += 1
            results.append(
                UploadResultItem(
                    filename=safe_display_name,
                    accepted=True,
                    document=self._doc_to_schema(doc),
                )
            )

        kb.document_count = db.query(Document).filter(Document.knowledge_base_id == kb_id).count()
        db.commit()

        return UploadResponse(
            knowledge_base_id=kb_id,
            accepted_count=accepted,
            rejected_count=rejected,
            results=results,
        )

    def list_documents(self, db: Session, kb_id: str) -> list[DocumentResponse]:
        self.get_kb(db, kb_id)
        docs = (
            db.query(Document)
            .filter(Document.knowledge_base_id == kb_id)
            .order_by(Document.created_at.desc())
            .all()
        )
        return [self._doc_to_schema(d) for d in docs]

    def get_document_detail(self, db: Session, doc_id: str) -> DocumentDetailResponse:
        doc = db.query(Document).filter(Document.id == doc_id).first()
        if not doc:
            raise KnowledgeError(f"Document '{doc_id}' not found.", status_code=404)

        chunks = (
            db.query(DocumentChunk)
            .filter(DocumentChunk.document_id == doc_id)
            .order_by(DocumentChunk.chunk_index.asc())
            .all()
        )
        return DocumentDetailResponse(
            document=self._doc_to_schema(doc),
            chunks=[
                DocumentChunkResponse(
                    id=c.id,
                    document_id=c.document_id,
                    filename=c.filename,
                    chunk_index=c.chunk_index,
                    page_number=c.page_number,
                    section_title=c.section_title,
                    row_number=c.row_number,
                    text=c.text,
                    char_count=c.char_count,
                    token_estimate=c.token_estimate,
                )
                for c in chunks
            ],
        )

    def process_and_index_kb(
        self,
        db: Session,
        kb_id: str,
        *,
        chunk_size: int | None = None,
        chunk_overlap: int | None = None,
    ) -> KnowledgeBaseResponse:
        kb = db.query(KnowledgeBase).filter(KnowledgeBase.id == kb_id).first()
        if not kb:
            raise KnowledgeError(f"Knowledge base '{kb_id}' not found.", status_code=404)

        docs = db.query(Document).filter(Document.knowledge_base_id == kb_id).all()
        if not docs:
            kb.index_status = "empty"
            kb.chunk_count = 0
            kb.document_count = 0
            kb.index_error = None
            self._vector_store(kb_id).delete()
            db.commit()
            db.refresh(kb)
            return self._kb_to_schema(kb)

        eff_chunk_size = chunk_size or kb.chunk_size
        eff_overlap = chunk_overlap if chunk_overlap is not None else kb.chunk_overlap
        if eff_overlap >= eff_chunk_size:
            raise KnowledgeError("chunk_overlap must be smaller than chunk_size.", status_code=400)

        kb.chunk_size = eff_chunk_size
        kb.chunk_overlap = eff_overlap
        kb.index_status = "indexing"
        kb.index_error = None
        db.commit()

        # Clear existing chunks before rebuilding
        db.query(DocumentChunk).filter(DocumentChunk.knowledge_base_id == kb_id).delete()
        db.commit()

        chunker = StructureAwareChunker(chunk_size=eff_chunk_size, chunk_overlap=eff_overlap)
        all_chunks: list[ChunkRecord] = []
        valid_docs: list[Document] = []

        for doc in docs:
            file_path = Path(doc.storage_path)
            if not file_path.is_file():
                doc.processing_status = "failed"
                doc.processing_error = "Source file is missing from storage."
                doc.chunk_count = 0
                db.commit()
                continue

            try:
                doc.processing_status = "parsing"
                doc.processing_error = None
                db.commit()

                parser = self.parser_registry.get_parser(f".{doc.file_type}")
                parsed = parser.parse(file_path, doc.id, doc.original_filename)
                doc.page_count = parsed.page_count

                doc.processing_status = "chunking"
                db.commit()

                doc_chunks = chunker.chunk_sections(parsed.sections)
                if not doc_chunks:
                    raise DocumentParseError("Document produced zero usable chunks.")

                doc.chunk_count = len(doc_chunks)
                all_chunks.extend(doc_chunks)
                valid_docs.append(doc)
            except (DocumentParseError, Exception) as exc:
                logger.warning("Failed to process document %s (%s): %s", doc.id, doc.original_filename, exc)
                doc.processing_status = "failed"
                doc.processing_error = str(exc)
                doc.chunk_count = 0
                db.commit()

        if not all_chunks:
            kb.index_status = "failed"
            kb.chunk_count = 0
            kb.index_error = "No valid chunks could be extracted from the uploaded documents."
            self._vector_store(kb_id).delete()
            db.commit()
            db.refresh(kb)
            return self._kb_to_schema(kb)

        try:
            for doc in valid_docs:
                doc.processing_status = "embedding"
            db.commit()

            texts = [c.text for c in all_chunks]
            vectors = self.embedding_service.embed_texts(texts)

            for doc in valid_docs:
                doc.processing_status = "indexing"
            db.commit()

            chunk_ids = [c.chunk_id for c in all_chunks]
            self._vector_store(kb_id).create_and_persist(
                vectors=vectors,
                chunk_ids=chunk_ids,
                embedding_model=self.embedding_service.model_name,
            )

            for vec_idx, chunk in enumerate(all_chunks):
                db.add(
                    DocumentChunk(
                        id=chunk.chunk_id,
                        knowledge_base_id=kb_id,
                        document_id=chunk.document_id,
                        filename=chunk.filename,
                        chunk_index=chunk.chunk_index,
                        vector_index=vec_idx,
                        page_number=chunk.page_number,
                        section_title=chunk.section_title,
                        row_number=chunk.row_number,
                        text=chunk.text,
                        char_count=chunk.char_count,
                        token_estimate=chunk.token_estimate,
                    )
                )

            for doc in valid_docs:
                doc.processing_status = "ready"

            kb.index_status = "ready"
            kb.embedding_model = self.embedding_service.model_name
            kb.document_count = len(docs)
            kb.chunk_count = len(all_chunks)
            kb.index_error = None
            db.commit()
            db.refresh(kb)
            return self._kb_to_schema(kb)

        except (EmbeddingError, VectorStoreError, Exception) as exc:
            logger.error("Indexing failed for knowledge base %s: %s", kb_id, exc)
            for doc in valid_docs:
                doc.processing_status = "failed"
                doc.processing_error = str(exc)
            kb.index_status = "failed"
            kb.index_error = str(exc)
            db.commit()
            raise KnowledgeError(f"Indexing failed: {exc}", status_code=500) from exc

    def delete_document(self, db: Session, doc_id: str) -> KnowledgeBaseResponse:
        doc = db.query(Document).filter(Document.id == doc_id).first()
        if not doc:
            raise KnowledgeError(f"Document '{doc_id}' not found.", status_code=404)

        kb_id = doc.knowledge_base_id
        doc_dir = self.docs_root / doc.id
        if doc_dir.exists():
            shutil.rmtree(doc_dir, ignore_errors=True)

        db.delete(doc)
        db.commit()

        kb = db.query(KnowledgeBase).filter(KnowledgeBase.id == kb_id).first()
        if kb:
            kb.document_count = db.query(Document).filter(Document.knowledge_base_id == kb_id).count()
            db.commit()

        return self.process_and_index_kb(db, kb_id)

    def retrieve(
        self,
        db: Session,
        kb_id: str,
        query: str,
        *,
        top_k: int = 5,
        similarity_threshold: float | None = None,
    ) -> RetrieveResponse:
        kb = db.query(KnowledgeBase).filter(KnowledgeBase.id == kb_id).first()
        if not kb:
            raise KnowledgeError(f"Knowledge base '{kb_id}' not found.", status_code=404)
        if kb.index_status == "empty" or kb.chunk_count == 0:
            raise KnowledgeError("Knowledge base is empty. Upload and index documents first.", status_code=400)
        if kb.index_status != "ready":
            raise KnowledgeError(
                f"Knowledge base index is not ready (current status: '{kb.index_status}').",
                status_code=400,
            )

        store = self._vector_store(kb_id)
        if not store.exists():
            # Auto-rebuild FAISS index from persisted DocumentChunk rows if missing on disk
            db_chunks = (
                db.query(DocumentChunk)
                .filter(DocumentChunk.knowledge_base_id == kb_id)
                .order_by(DocumentChunk.vector_index.asc(), DocumentChunk.chunk_index.asc())
                .all()
            )
            if not db_chunks:
                raise KnowledgeError("Persisted FAISS index is missing. Rebuild the index.", status_code=404)
            try:
                texts = [c.text for c in db_chunks]
                chunk_ids_for_index = [c.id for c in db_chunks]
                vectors = self.embedding_service.embed_texts(texts)
                store.create_and_persist(vectors, chunk_ids_for_index, self.embedding_service.model_name)
                for idx_pos, chunk_row in enumerate(db_chunks):
                    chunk_row.vector_index = idx_pos
                db.commit()
                logger.info("Auto-rebuilt missing FAISS index for KB '%s' (%d chunks)", kb_id, len(db_chunks))
            except (EmbeddingError, VectorStoreError) as exc:
                raise KnowledgeError(
                    f"Persisted FAISS index is missing and auto-rebuild failed: {exc}",
                    status_code=500,
                ) from exc

        try:
            q_vec = self.embedding_service.embed_query(query)
            raw_hits = store.search(q_vec, top_k=top_k, similarity_threshold=similarity_threshold)
        except (EmbeddingError, VectorStoreError) as exc:
            raise KnowledgeError(str(exc), status_code=500) from exc

        if not raw_hits:
            return RetrieveResponse(
                knowledge_base_id=kb_id,
                query=query,
                top_k=top_k,
                similarity_threshold=similarity_threshold,
                total_hits=0,
                hits=[],
            )

        chunk_ids = [h.chunk_id for h in raw_hits]
        chunk_rows = (
            db.query(DocumentChunk)
            .filter(DocumentChunk.id.in_(chunk_ids))
            .all()
        )
        chunk_map = {c.id: c for c in chunk_rows}

        hits: list[RetrievalHit] = []
        for rank_idx, raw in enumerate(raw_hits, start=1):
            chunk = chunk_map.get(raw.chunk_id)
            if not chunk:
                continue
            hits.append(
                RetrievalHit(
                    rank=rank_idx,
                    chunk_id=chunk.id,
                    document_id=chunk.document_id,
                    filename=chunk.filename,
                    page_number=chunk.page_number,
                    section_title=chunk.section_title,
                    row_number=chunk.row_number,
                    score=raw.score,
                    text=chunk.text,
                )
            )

        return RetrieveResponse(
            knowledge_base_id=kb_id,
            query=query,
            top_k=top_k,
            similarity_threshold=similarity_threshold,
            total_hits=len(hits),
            hits=hits,
        )
