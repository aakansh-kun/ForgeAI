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
    cleaned = raw.strip()
    fence_match = re.search(r"```(?:json)?\s*([\s\S]*?)\s*```", cleaned)
    if fence_match:
        cleaned = fence_match.group(1).strip()
    return json.loads(cleaned)


class GeminiProvider(LLMProvider):
    """Google Gemini REST API provider."""

    name: ProviderName = "gemini"

    def __init__(self, settings: Settings) -> None:
        self.api_key = settings.gemini_api_key.strip()
        self.model = settings.gemini_model.strip()
        self.base_url = settings.gemini_base_url.rstrip("/")
        self.timeout = settings.llm_timeout_seconds

    def is_configured(self) -> bool:
        return bool(self.api_key and self.model)

    async def _call_api(self, request: LLMRequest, *, json_mode: bool) -> LLMResponse:
        if not self.is_configured():
            raise LLMProviderError(
                "Gemini API key or model is not configured",
                provider=self.name,
                retryable=False,
            )

        generation_config: dict = {
            "temperature": request.temperature,
            "maxOutputTokens": request.max_tokens,
        }
        if json_mode:
            generation_config["responseMimeType"] = "application/json"

        payload: dict = {
            "contents": [{"role": "user", "parts": [{"text": request.user_prompt}]}],
            "generationConfig": generation_config,
        }
        if request.system_prompt:
            payload["systemInstruction"] = {"parts": [{"text": request.system_prompt}]}

        url = f"{self.base_url}/models/{self.model}:generateContent?key={self.api_key}"

        start = time.perf_counter()
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                resp = await client.post(url, json=payload)
        except httpx.TimeoutException as exc:
            raise LLMProviderError(
                f"Gemini request timed out: {exc}",
                provider=self.name,
                retryable=True,
            ) from exc
        except httpx.RequestError as exc:
            raise LLMProviderError(
                f"Gemini connection error: {exc}",
                provider=self.name,
                retryable=True,
            ) from exc

        latency_ms = (time.perf_counter() - start) * 1000.0

        if resp.status_code == 429 or resp.status_code >= 500:
            raise LLMProviderError(
                f"Gemini HTTP {resp.status_code}: {resp.text[:300]}",
                provider=self.name,
                status_code=resp.status_code,
                retryable=True,
            )
        if resp.status_code >= 400:
            raise LLMProviderError(
                f"Gemini HTTP {resp.status_code}: {resp.text[:300]}",
                provider=self.name,
                status_code=resp.status_code,
                retryable=False,
            )

        data = resp.json()
        candidates = data.get("candidates") or []
        parts = candidates[0].get("content", {}).get("parts", []) if candidates else []
        content = "".join(p.get("text", "") for p in parts).strip()

        if not content:
            raise LLMProviderError(
                "Gemini returned an empty response",
                provider=self.name,
                retryable=True,
            )

        usage = data.get("usageMetadata") or {}
        in_tok = int(usage.get("promptTokenCount") or _approx_tokens(request.system_prompt + request.user_prompt))
        out_tok = int(usage.get("candidatesTokenCount") or _approx_tokens(content))

        parsed_json = None
        if json_mode:
            try:
                parsed_json = _extract_json(content)
            except (json.JSONDecodeError, ValueError) as exc:
                raise LLMProviderError(
                    f"Gemini returned invalid JSON: {exc}",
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
