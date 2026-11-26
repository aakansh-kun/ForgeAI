from dataclasses import dataclass
import json
import logging
from pathlib import Path
import shutil
import faiss
import numpy as np

logger = logging.getLogger(__name__)


class VectorStoreError(Exception):
    """Raised when FAISS index creation, persistence, loading, or search fails."""
    pass


@dataclass
class VectorSearchHit:
    chunk_id: str
    score: float
    vector_index: int


class FAISSVectorStore:
    """
    Reusable FAISS vector store abstraction with disk persistence and metadata mapping.
    Uses IndexFlatIP over L2-normalized vectors for exact cosine similarity.
    """

    def __init__(self, index_dir: Path) -> None:
        self.index_dir = index_dir
        self.index_path = index_dir / "index.faiss"
        self.meta_path = index_dir / "metadata.json"

    def exists(self) -> bool:
        return self.index_path.is_file() and self.meta_path.is_file()

    def create_and_persist(
        self,
        vectors: np.ndarray,
        chunk_ids: list[str],
        embedding_model: str,
    ) -> None:
        if len(chunk_ids) == 0 or vectors.size == 0:
            raise VectorStoreError("Cannot create FAISS index with zero vectors.")
        if vectors.shape[0] != len(chunk_ids):
            raise VectorStoreError(
                f"Vector count ({vectors.shape[0]}) does not match chunk ID count ({len(chunk_ids)})."
            )

        try:
            self.index_dir.mkdir(parents=True, exist_ok=True)
            dim = int(vectors.shape[1])
            index = faiss.IndexFlatIP(dim)
            index.add(np.ascontiguousarray(vectors, dtype=np.float32))

            faiss.write_index(index, str(self.index_path))
            metadata = {
                "embedding_model": embedding_model,
                "dimension": dim,
                "count": len(chunk_ids),
                "chunk_ids": chunk_ids,
            }
            self.meta_path.write_text(json.dumps(metadata, indent=2), encoding="utf-8")
            logger.info("Persisted FAISS index (%d vectors, dim=%d) to %s", len(chunk_ids), dim, self.index_dir)
        except Exception as exc:
            raise VectorStoreError(f"Failed to build/persist FAISS index: {exc}") from exc

    def search(
        self,
        query_vector: np.ndarray,
        top_k: int = 5,
        similarity_threshold: float | None = None,
    ) -> list[VectorSearchHit]:
        if not self.exists():
            raise VectorStoreError("FAISS index has not been built for this knowledge base.")

        try:
            index = faiss.read_index(str(self.index_path))
            metadata = json.loads(self.meta_path.read_text(encoding="utf-8"))
            chunk_ids: list[str] = metadata.get("chunk_ids", [])

            if index.ntotal == 0 or not chunk_ids:
                return []

            k = min(max(1, top_k), index.ntotal)
            q = np.ascontiguousarray(query_vector, dtype=np.float32)
            scores, indices = index.search(q, k)

            hits: list[VectorSearchHit] = []
            for score, idx in zip(scores[0], indices[0]):
                if idx < 0 or idx >= len(chunk_ids):
                    continue
                score_val = round(float(score), 4)
                if similarity_threshold is not None and score_val < similarity_threshold:
                    continue
                hits.append(
                    VectorSearchHit(
                        chunk_id=chunk_ids[idx],
                        score=score_val,
                        vector_index=int(idx),
                    )
                )
            return hits
        except VectorStoreError:
            raise
        except Exception as exc:
            raise VectorStoreError(f"FAISS search failed: {exc}") from exc

    def delete(self) -> None:
        if self.index_dir.exists():
            shutil.rmtree(self.index_dir, ignore_errors=True)
