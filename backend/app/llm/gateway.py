import asyncio
import logging
from sqlalchemy import func
from sqlalchemy.orm import Session
from app.core.config import Settings, get_settings
from app.db.models import LLMUsage
from app.llm.base import LLMProvider, LLMProviderError
from app.llm.gemini_provider import GeminiProvider
from app.llm.groq_provider import GroqProvider
from app.schemas.llm import LLMOperation, LLMRequest, LLMResponse, ProviderName, ProviderStatus

logger = logging.getLogger(__name__)


class LLMGateway:
    """Provider-independent gateway with exponential backoff retries, failover, and usage tracking."""

    def __init__(self, settings: Settings | None = None) -> None:
        self.settings = settings or get_settings()
        self.providers: dict[ProviderName, LLMProvider] = {
            "groq": GroqProvider(self.settings),
            "gemini": GeminiProvider(self.settings),
        }

    def _ordered_providers(self) -> list[ProviderName]:
        primary = self.settings.primary_llm_provider.lower()
        fallback = self.settings.fallback_llm_provider.lower()
        order: list[ProviderName] = []
        if primary in self.providers:
            order.append(primary)  # type: ignore[arg-type]
        if fallback in self.providers and fallback not in order:
            order.append(fallback)  # type: ignore[arg-type]
        for name in ("groq", "gemini"):
            if name not in order:
                order.append(name)  # type: ignore[arg-type]
        return order

    async def execute(
        self,
        operation: LLMOperation,
        request: LLMRequest,
        db: Session | None = None,
    ) -> LLMResponse:
        """Execute an LLM call with retry and automatic provider failover."""
        order = self._ordered_providers()
        last_error: Exception | None = None
        total_retries = 0

        for idx, provider_name in enumerate(order):
            provider = self.providers[provider_name]
            is_fallback = idx > 0

            if not provider.is_configured():
                logger.warning("Skipping unconfigured provider '%s'", provider_name)
                continue

            max_attempts = self.settings.llm_max_retries + 1
            for attempt in range(max_attempts):
                try:
                    if operation == "generate":
                        response = await provider.generate(request)
                    elif operation == "generate_json":
                        response = await provider.generate_json(request)
                    else:
                        response = await provider.judge(request)

                    response.retries = total_retries
                    response.used_fallback = is_fallback

                    if db is not None:
                        self._record_usage(
                            db=db,
                            factory_run_id=request.factory_run_id,
                            provider=response.provider,
                            model=response.model,
                            operation=operation,
                            input_tokens=response.input_tokens_approx,
                            output_tokens=response.output_tokens_approx,
                            latency_ms=response.latency_ms,
                            retries=total_retries,
                            used_fallback=is_fallback,
                            success=True,
                        )
                    return response

                except LLMProviderError as exc:
                    last_error = exc
                    logger.warning(
                        "LLM error on provider=%s attempt=%d/%d: %s",
                        provider_name,
                        attempt + 1,
                        max_attempts,
                        exc,
                    )
                    if db is not None:
                        self._record_usage(
                            db=db,
                            factory_run_id=request.factory_run_id,
                            provider=provider_name,
                            model=provider.model,
                            operation=operation,
                            input_tokens=0,
                            output_tokens=0,
                            latency_ms=0.0,
                            retries=attempt,
                            used_fallback=is_fallback,
                            success=False,
                            error_message=str(exc)[:500],
                        )
                    if exc.retryable and attempt < max_attempts - 1:
                        total_retries += 1
                        delay = self.settings.llm_retry_base_delay * (2 ** attempt)
                        await asyncio.sleep(delay)
                    else:
                        break

        raise LLMProviderError(
            f"All configured LLM providers failed. Last error: {last_error}",
            provider="gateway",
            retryable=False,
        )

    async def generate(self, request: LLMRequest, db: Session | None = None) -> LLMResponse:
        return await self.execute("generate", request, db=db)

    async def generate_json(self, request: LLMRequest, db: Session | None = None) -> LLMResponse:
        return await self.execute("generate_json", request, db=db)

    async def judge(self, request: LLMRequest, db: Session | None = None) -> LLMResponse:
        return await self.execute("judge", request, db=db)

    def _record_usage(
        self,
        *,
        db: Session,
        factory_run_id: str | None,
        provider: str,
        model: str,
        operation: str,
        input_tokens: int,
        output_tokens: int,
        latency_ms: float,
        retries: int,
        used_fallback: bool,
        success: bool,
        error_message: str | None = None,
    ) -> None:
        record = LLMUsage(
            factory_run_id=factory_run_id,
            provider=provider,
            model=model,
            operation=operation,
            input_tokens_approx=input_tokens,
            output_tokens_approx=output_tokens,
            latency_ms=latency_ms,
            retries=retries,
            used_fallback=used_fallback,
            success=success,
            error_message=error_message,
        )
        db.add(record)
        db.commit()

    def get_provider_statuses(self, db: Session) -> list[ProviderStatus]:
        """Compute real aggregated provider metrics from SQLite without exposing keys."""
        primary = self.settings.primary_llm_provider.lower()
        statuses: list[ProviderStatus] = []

        for name in self._ordered_providers():
            provider = self.providers[name]
            role = "primary" if name == primary else "fallback"
            configured = provider.is_configured()

            rows = (
                db.query(
                    func.count(LLMUsage.id),
                    func.coalesce(func.sum(LLMUsage.input_tokens_approx), 0),
                    func.coalesce(func.sum(LLMUsage.output_tokens_approx), 0),
                    func.coalesce(func.avg(LLMUsage.latency_ms), 0.0),
                )
                .filter(LLMUsage.provider == name, LLMUsage.success.is_(True))
                .first()
            )
            fallback_count = (
                db.query(func.count(LLMUsage.id))
                .filter(LLMUsage.provider == name, LLMUsage.used_fallback.is_(True), LLMUsage.success.is_(True))
                .scalar()
                or 0
            )
            failure_count = (
                db.query(func.count(LLMUsage.id))
                .filter(LLMUsage.provider == name, LLMUsage.success.is_(False))
                .scalar()
                or 0
            )

            req_count = int(rows[0]) if rows else 0
            in_tok = int(rows[1]) if rows else 0
            out_tok = int(rows[2]) if rows else 0
            avg_lat = round(float(rows[3]), 1) if rows else 0.0

            if not configured:
                status = "unconfigured"
            elif failure_count > 0 and req_count == 0:
                status = "degraded"
            elif role == "primary":
                status = "online"
            else:
                status = "ready"

            statuses.append(
                ProviderStatus(
                    provider=name,
                    role=role,  # type: ignore[arg-type]
                    model=provider.model,
                    configured=configured,
                    status=status,  # type: ignore[arg-type]
                    request_count=req_count,
                    input_tokens_approx=in_tok,
                    output_tokens_approx=out_tok,
                    fallback_count=int(fallback_count),
                    failure_count=int(failure_count),
                    avg_latency_ms=avg_lat,
                )
            )

        return statuses
