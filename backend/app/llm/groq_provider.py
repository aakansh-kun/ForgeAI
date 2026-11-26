import json
import re
import time
import httpx
from app.core.config import Settings
from app.llm.base import LLMProvider, LLMProviderError
from app.schemas.llm import LLMRequest, LLMResponse, ProviderName


def _approx_tokens(text: str) -> int:
    return max(1, len(text) // 4) if text else 0


def _extract_json(raw: str) -> dict | list:
    """Parse JSON from raw model output, stripping markdown code fences if present."""
    cleaned = raw.strip()
    fence_match = re.search(r"```(?:json)?\s*([\s\S]*?)\s*```", cleaned)
    if fence_match:
        cleaned = fence_match.group(1).strip()
    return json.loads(cleaned)


class GroqProvider(LLMProvider):
    """Groq OpenAI-compatible chat completions provider."""

    name: ProviderName = "groq"

    def __init__(self, settings: Settings) -> None:
        self.api_key = settings.groq_api_key.strip()
        self.model = settings.groq_model.strip()
        self.base_url = settings.groq_base_url.rstrip("/")
        self.timeout = settings.llm_timeout_seconds

    def is_configured(self) -> bool:
        return bool(self.api_key and self.model)

    async def _call_api(self, request: LLMRequest, *, json_mode: bool) -> LLMResponse:
        if not self.is_configured():
            raise LLMProviderError(
                "Groq API key or model is not configured",
                provider=self.name,
                retryable=False,
            )

        messages: list[dict[str, str]] = []
        if request.system_prompt:
            messages.append({"role": "system", "content": request.system_prompt})
        messages.append({"role": "user", "content": request.user_prompt})

        payload: dict = {
            "model": self.model,
            "messages": messages,
            "temperature": request.temperature,
            "max_tokens": request.max_tokens,
        }
        if json_mode:
            payload["response_format"] = {"type": "json_object"}

        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }

        start = time.perf_counter()
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                resp = await client.post(
                    f"{self.base_url}/chat/completions",
                    headers=headers,
                    json=payload,
                )
        except httpx.TimeoutException as exc:
            raise LLMProviderError(
                f"Groq request timed out: {exc}",
                provider=self.name,
                retryable=True,
            ) from exc
        except httpx.RequestError as exc:
            raise LLMProviderError(
                f"Groq connection error: {exc}",
                provider=self.name,
                retryable=True,
            ) from exc

        latency_ms = (time.perf_counter() - start) * 1000.0

        if resp.status_code == 429 or resp.status_code >= 500:
            raise LLMProviderError(
                f"Groq HTTP {resp.status_code}: {resp.text[:300]}",
                provider=self.name,
                status_code=resp.status_code,
                retryable=True,
            )
        if resp.status_code >= 400:
            raise LLMProviderError(
                f"Groq HTTP {resp.status_code}: {resp.text[:300]}",
                provider=self.name,
                status_code=resp.status_code,
                retryable=False,
            )

        data = resp.json()
        choices = data.get("choices") or []
        content = (choices[0].get("message", {}).get("content") or "").strip() if choices else ""
        if not content:
            raise LLMProviderError(
                "Groq returned an empty response",
                provider=self.name,
                retryable=True,
            )

        usage = data.get("usage") or {}
        in_tok = int(usage.get("prompt_tokens") or _approx_tokens(request.system_prompt + request.user_prompt))
        out_tok = int(usage.get("completion_tokens") or _approx_tokens(content))

        parsed_json = None
        if json_mode:
            try:
                parsed_json = _extract_json(content)
            except (json.JSONDecodeError, ValueError) as exc:
                raise LLMProviderError(
                    f"Groq returned invalid JSON: {exc}",
                    provider=self.name,
                    retryable=True,
                ) from exc

        return LLMResponse(
            content=content,
            parsed_json=parsed_json,
            provider=self.name,
            model=self.model,
            input_tokens_approx=in_tok,
            output_tokens_approx=out_tok,
            latency_ms=round(latency_ms, 2),
            retries=0,
            used_fallback=False,
        )

    async def generate(self, request: LLMRequest) -> LLMResponse:
        return await self._call_api(request, json_mode=False)

    async def generate_json(self, request: LLMRequest) -> LLMResponse:
        return await self._call_api(request, json_mode=True)

    async def judge(self, request: LLMRequest) -> LLMResponse:
        return await self._call_api(request, json_mode=True)
