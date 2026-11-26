from typing import Any, Literal
from pydantic import BaseModel, Field


ProviderName = Literal["groq", "gemini"]
LLMOperation = Literal["generate", "generate_json", "judge"]


class LLMRequest(BaseModel):
    system_prompt: str = ""
    user_prompt: str
    temperature: float = Field(default=0.2, ge=0.0, le=2.0)
    max_tokens: int = Field(default=2048, ge=1, le=32768)
    json_schema: dict[str, Any] | None = None
    factory_run_id: str | None = None


class LLMResponse(BaseModel):
    content: str
    parsed_json: dict[str, Any] | list[Any] | None = None
    provider: ProviderName
    model: str
    input_tokens_approx: int
    output_tokens_approx: int
    latency_ms: float
    retries: int
    used_fallback: bool


class ProviderStatus(BaseModel):
    provider: ProviderName
    role: Literal["primary", "fallback"]
    model: str
    configured: bool
    status: Literal["online", "ready", "unconfigured", "degraded"]
    request_count: int
    input_tokens_approx: int
    output_tokens_approx: int
    fallback_count: int
    failure_count: int
    avg_latency_ms: float
