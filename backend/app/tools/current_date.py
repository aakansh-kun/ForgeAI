from datetime import datetime, timezone
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from app.schemas.agent import ToolMetadata
from app.tools.base import BaseTool, ToolContext, ToolExecutionError


class CurrentDateTool(BaseTool):
    metadata = ToolMetadata(
        tool_id="current_date",
        name="Current Date",
        description="Return the deterministic current date, day of week, and ISO timestamp. Use for date-relative or current-year questions.",
        capabilities=["current_date", "day_of_week", "iso_timestamp"],
        input_schema={"timezone": "optional IANA timezone string (default UTC)"},
        output_schema={"date": "YYYY-MM-DD", "day_of_week": "string", "timezone": "string", "iso": "string"},
        requires_network=False,
        category="temporal",
    )

    async def execute(self, args: dict[str, Any], context: ToolContext) -> dict[str, Any]:
        tz_name = str(args.get("timezone") or "UTC").strip()
        try:
            tz = ZoneInfo(tz_name) if tz_name.upper() != "UTC" else timezone.utc
        except ZoneInfoNotFoundError as exc:
            raise ToolExecutionError(f"Unknown timezone '{tz_name}'.") from exc

        now = datetime.now(tz)
        return {
            "date": now.strftime("%Y-%m-%d"),
            "day_of_week": now.strftime("%A"),
            "timezone": tz_name,
            "iso": now.isoformat(),
        }
