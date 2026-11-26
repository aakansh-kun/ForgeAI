from abc import ABC, abstractmethod
from dataclasses import dataclass
import time
from typing import Any
from sqlalchemy.orm import Session
from app.schemas.agent import ToolInvocationTrace, ToolMetadata


class ToolExecutionError(Exception):
    """Controlled error raised when a tool receives invalid input or fails."""
    pass


@dataclass
class ToolContext:
    knowledge_base_id: str | None = None
    db: Session | None = None


class BaseTool(ABC):
    """Abstract interface for all ForgeAI registered tools."""

    metadata: ToolMetadata

    @abstractmethod
    async def execute(self, args: dict[str, Any], context: ToolContext) -> dict[str, Any]:
        """Execute the tool with validated arguments and context."""
        ...


class ToolRegistry:
    """Central registry of available tools. Enforces strict tool-ID allowlisting."""

    def __init__(self) -> None:
        self._tools: dict[str, BaseTool] = {}

    def register(self, tool: BaseTool) -> None:
        self._tools[tool.metadata.tool_id] = tool

    def has_tool(self, tool_id: str) -> bool:
        return tool_id in self._tools

    def list_metadata(self) -> list[ToolMetadata]:
        return [t.metadata for t in self._tools.values()]

    def get(self, tool_id: str) -> BaseTool | None:
        return self._tools.get(tool_id)

    async def execute_authorized(
        self,
        *,
        tool_id: str,
        allowed_tool_ids: set[str],
        args: dict[str, Any],
        context: ToolContext,
    ) -> ToolInvocationTrace:
        if tool_id not in self._tools:
            return ToolInvocationTrace(
                tool_id=tool_id,
                tool_name=tool_id,
                input_args=args,
                status="rejected",
                error=f"Unknown tool '{tool_id}' is not registered.",
            )

        if tool_id not in allowed_tool_ids:
            return ToolInvocationTrace(
                tool_id=tool_id,
                tool_name=self._tools[tool_id].metadata.name,
                input_args=args,
                status="rejected",
                error=f"Tool '{tool_id}' is not authorized for this agent.",
            )

        tool = self._tools[tool_id]
        start = time.perf_counter()
        try:
            result = await tool.execute(args, context)
            latency_ms = round((time.perf_counter() - start) * 1000.0, 2)
            return ToolInvocationTrace(
                tool_id=tool_id,
                tool_name=tool.metadata.name,
                input_args=args,
                status="success",
                latency_ms=latency_ms,
                result=result,
            )
        except ToolExecutionError as exc:
            latency_ms = round((time.perf_counter() - start) * 1000.0, 2)
            return ToolInvocationTrace(
                tool_id=tool_id,
                tool_name=tool.metadata.name,
                input_args=args,
                status="error",
                latency_ms=latency_ms,
                error=str(exc),
            )
        except Exception as exc:
            latency_ms = round((time.perf_counter() - start) * 1000.0, 2)
            return ToolInvocationTrace(
                tool_id=tool_id,
                tool_name=tool.metadata.name,
                input_args=args,
                status="error",
                latency_ms=latency_ms,
                error=f"Unexpected tool failure: {exc}",
            )
