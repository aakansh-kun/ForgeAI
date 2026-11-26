from typing import Any
import httpx
from app.schemas.agent import ToolMetadata
from app.tools.base import BaseTool, ToolContext, ToolExecutionError


class WeatherTool(BaseTool):
    metadata = ToolMetadata(
        tool_id="weather",
        name="Weather (Open-Meteo)",
        description="Fetch current live weather conditions for a city or location using the keyless Open-Meteo API. Use ONLY when live weather is explicitly in scope.",
        capabilities=["current_weather", "temperature", "wind_speed"],
        input_schema={"location": "city or port name (e.g. 'Singapore' or 'Rotterdam')"},
        output_schema={"location": "string", "temperature_c": "number", "wind_speed_kmh": "number", "weather_code": "integer"},
        requires_network=True,
        category="external_api",
    )

    async def execute(self, args: dict[str, Any], context: ToolContext) -> dict[str, Any]:
        location = str(args.get("location") or "").strip()
        if not location:
            raise ToolExecutionError("Provide a 'location' name to look up weather.")

        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                geo = await client.get(
                    "https://geocoding-api.open-meteo.com/v1/search",
                    params={"name": location, "count": 1, "language": "en", "format": "json"},
                )
                geo.raise_for_status()
                results = geo.json().get("results") or []
                if not results:
                    raise ToolExecutionError(f"Could not resolve location '{location}'.")

                place = results[0]
                lat, lon = place["latitude"], place["longitude"]
                resolved_name = f"{place.get('name')}, {place.get('country', '')}".strip(", ")

                fc = await client.get(
                    "https://api.open-meteo.com/v1/forecast",
                    params={
                        "latitude": lat,
                        "longitude": lon,
                        "current": "temperature_2m,wind_speed_10m,weather_code",
                    },
                )
                fc.raise_for_status()
                current = fc.json().get("current") or {}
                return {
                    "location": resolved_name,
                    "latitude": lat,
                    "longitude": lon,
                    "temperature_c": current.get("temperature_2m"),
                    "wind_speed_kmh": current.get("wind_speed_10m"),
                    "weather_code": current.get("weather_code"),
                    "source": "open-meteo.com",
                }
        except ToolExecutionError:
            raise
        except Exception as exc:
            raise ToolExecutionError(f"Weather API unavailable: {exc}") from exc
