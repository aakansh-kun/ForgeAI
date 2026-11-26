from app.tools.base import BaseTool, ToolContext, ToolExecutionError, ToolRegistry
from app.tools.calculator import CalculatorTool
from app.tools.csv_lookup import CSVLookupTool
from app.tools.current_date import CurrentDateTool
from app.tools.weather import WeatherTool


def build_default_tool_registry() -> ToolRegistry:
    registry = ToolRegistry()
    registry.register(CalculatorTool())
    registry.register(CSVLookupTool())
    registry.register(CurrentDateTool())
    registry.register(WeatherTool())
    return registry


__all__ = [
    "BaseTool",
    "ToolContext",
    "ToolExecutionError",
    "ToolRegistry",
    "CalculatorTool",
    "CSVLookupTool",
    "CurrentDateTool",
    "WeatherTool",
    "build_default_tool_registry",
]
