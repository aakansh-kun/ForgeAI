import csv
import io
from pathlib import Path
from typing import Any
from app.db.models import Document
from app.rag.parsers.text_parser import _read_text_with_fallback
from app.schemas.agent import ToolMetadata
from app.tools.base import BaseTool, ToolContext, ToolExecutionError


class CSVLookupTool(BaseTool):
    metadata = ToolMetadata(
        tool_id="csv_lookup",
        name="CSV Lookup",
        description="Perform exact or filtered row lookups across authorized CSV files in the agent's Knowledge Base. Use for part numbers, SKUs, prices, stock levels, or tabular records.",
        capabilities=["exact_field_lookup", "filtered_row_search", "tabular_lookup"],
        input_schema={
            "query": "string to match across fields (optional if filters provided)",
            "filters": "optional dict of {column_name: value} exact/case-insensitive matches",
            "limit": "optional integer max rows (default 10, max 20)",
        },
        output_schema={"matched_count": "integer", "rows": "list of matched row objects with _source and _row_number"},
        requires_network=False,
        category="structured_data",
    )

    async def execute(self, args: dict[str, Any], context: ToolContext) -> dict[str, Any]:
        if not context.db or not context.knowledge_base_id:
            raise ToolExecutionError("CSV Lookup requires an authorized knowledge base and database session.")

        query = str(args.get("query") or "").strip().lower()
        filters = args.get("filters") or {}
        if not isinstance(filters, dict):
            raise ToolExecutionError("'filters' must be a key-value object.")

        limit = min(20, max(1, int(args.get("limit") or 10)))

        csv_docs = (
            context.db.query(Document)
            .filter(
                Document.knowledge_base_id == context.knowledge_base_id,
                Document.file_type == "csv",
                Document.processing_status == "ready",
            )
            .all()
        )
        if not csv_docs:
            raise ToolExecutionError("No authorized CSV documents exist in this agent's knowledge base.")

        matches: list[dict[str, Any]] = []
        norm_filters = {str(k).strip().lower(): str(v).strip().lower() for k, v in filters.items() if str(v).strip()}

        for doc in csv_docs:
            file_path = Path(doc.storage_path)
            if not file_path.is_file():
                continue

            text = _read_text_with_fallback(file_path)
            try:
                dialect = csv.Sniffer().sniff(text[:4096], delimiters=",;\t|")
            except csv.Error:
                dialect = csv.excel

            reader = csv.DictReader(io.StringIO(text), dialect=dialect)
            for row_num, row in enumerate(reader, start=1):
                clean_row = {str(k).strip(): (str(v).strip() if v is not None else "") for k, v in row.items() if k is not None}

                if norm_filters:
                    lower_row = {k.lower(): v.lower() for k, v in clean_row.items()}
                    if not all(fk in lower_row and fv in lower_row[fk] for fk, fv in norm_filters.items()):
                        continue

                if query:
                    joined = " ".join(clean_row.values()).lower()
                    if query not in joined:
                        continue

                matches.append(
                    {
                        "_source": doc.original_filename,
                        "_row_number": row_num,
                        **clean_row,
                    }
                )
                if len(matches) >= limit:
                    break
            if len(matches) >= limit:
                break

        return {
            "matched_count": len(matches),
            "rows": matches,
        }
