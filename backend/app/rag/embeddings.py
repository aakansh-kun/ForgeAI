from abc import ABC, abstractmethod
import logging
import threading
import numpy as np
from app.core.config import get_settings

logger = logging.getLogger(__name__)


class EmbeddingError(Exception):
    """Raised when local embedding model loading or inference fails."""
    pass


class EmbeddingService(ABC):
    """Abstract embedding service interface so models/backends can be swapped."""

    model_name: str

    @abstractmethod
    def embed_texts(self, texts: list[str]) -> np.ndarray:
        """Return L2-normalized float32 embeddings of shape (len(texts), dim)."""
        ...

    @abstractmethod
    def embed_query(self, query: str) -> np.ndarray:
        """Return L2-normalized float32 embedding of shape (1, dim)."""
        ...


class LocalSentenceTransformerEmbeddingService(EmbeddingService):
    """
    Local sentence-transformers embedding service.
    Caches the loaded model instance in memory so it is reused across requests.
    """

    _model_cache: dict[str, object] = {}
    _lock = threading.Lock()

    def __init__(self, model_name: str | None = None, batch_size: int | None = None) -> None:
        settings = get_settings()
        self.model_name = model_name or settings.embedding_model
        self.batch_size = batch_size or settings.embedding_batch_size

    def _get_model(self):
        with self._lock:
            if self.model_name not in self._model_cache:
                try:
                    from sentence_transformers import SentenceTransformer

                    logger.info("Loading local embedding model: %s", self.model_name)
                    self._model_cache[self.model_name] = SentenceTransformer(self.model_name)
                except Exception as exc:
                    raise EmbeddingError(
                        f"Failed to load local embedding model '{self.model_name}': {exc}"
                    ) from exc
            return self._model_cache[self.model_name]

    def embed_texts(self, texts: list[str]) -> np.ndarray:
        if not texts:
            return np.empty((0, 0), dtype=np.float32)
        model = self._get_model()
        try:
            vectors = model.encode(  # type: ignore[attr-defined]
                texts,
                batch_size=self.batch_size,
                show_progress_bar=False,
                convert_to_numpy=True,
                normalize_embeddings=True,
            )
            return np.asarray(vectors, dtype=np.float32)
        except Exception as exc:
            raise EmbeddingError(f"Failed to encode document chunks: {exc}") from exc

    def embed_query(self, query: str) -> np.ndarray:
        if not query.strip():
            raise EmbeddingError("Cannot embed an empty query.")
        vectors = self.embed_texts([query])
        return vectors
