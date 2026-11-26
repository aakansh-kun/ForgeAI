from abc import ABC, abstractmethod
from app.schemas.llm import LLMRequest, LLMResponse, ProviderName


class LLMProviderError(Exception):
    """Base exception for LLM provider failures."""

    def __init__(
        self,
        message: str,
        *,
        provider: str,
        status_code: int | None = None,
        retryable: bool = True,
    ) -> None:
        super().__init__(message)
        self.provider = provider
        self.status_code = status_code
        self.retryable = retryable


class LLMProvider(ABC):
    """Abstract base class for cloud or local LLM providers."""

    name: ProviderName
    model: str

    @abstractmethod
    def is_configured(self) -> bool:
        """Return True if credentials/config are present."""
        ...

    @abstractmethod
    async def generate(self, request: LLMRequest) -> LLMResponse:
        """Generate a free-form text completion."""
        ...

    @abstractmethod
    async def generate_json(self, request: LLMRequest) -> LLMResponse:
        """Generate a structured JSON response."""
        ...

    @abstractmethod
    async def judge(self, request: LLMRequest) -> LLMResponse:
        """Run structured evaluation judging."""
        ...
