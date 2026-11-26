import csv
import io
from pathlib import Path
from app.rag.parsers.base import DocumentParseError, DocumentParser, ParsedDocument
from app.rag.parsers.text_parser import _read_text_with_fallback
from app.rag.schemas import DocumentSection


class CSVParser(DocumentParser):
    """Parses CSV files row-by-row, preserving column names and row numbers."""

    supported_extensions = (".csv",)

    def parse(self, file_path: Path, document_id: str, original_filename: str) -> ParsedDocument:
        text = _read_text_with_fallback(file_path)
        if not text.strip():
            raise DocumentParseError(f"CSV file '{original_filename}' is empty.")

        try:
            sample = text[:4096]
            try:
                dialect = csv.Sniffer().sniff(sample, delimiters=",;\t|")
            except csv.Error:
                dialect = csv.excel

            reader = csv.reader(io.StringIO(text), dialect=dialect)
            rows = list(reader)
        except csv.Error as exc:
            raise DocumentParseError(f"Malformed CSV in '{original_filename}': {exc}") from exc

        if len(rows) < 2:
            raise DocumentParseError(
                f"CSV file '{original_filename}' must contain a header row and at least one data row."
            )

        headers = [h.strip() or f"col_{i+1}" for i, h in enumerate(rows[0])]
        sections: list[DocumentSection] = []

        for row_idx, row in enumerate(rows[1:], start=1):
            if not any(cell.strip() for cell in row):
                continue
            pairs: list[str] = []
            for col_idx, header in enumerate(headers):
                val = row[col_idx].strip() if col_idx < len(row) else ""
                if val:
                    pairs.append(f"{header}: {val}")
            if not pairs:
                continue
            formatted = f"[Source: {original_filename} | Row {row_idx}]\n" + "\n".join(pairs)
            sections.append(
                DocumentSection(
                    document_id=document_id,
                    filename=original_filename,
                    content=formatted,
                    row_number=row_idx,
                    section_title=f"Row {row_idx}",
                    metadata={"source_type": "csv", "columns": headers},
                )
            )

        if not sections:
            raise DocumentParseError(f"CSV file '{original_filename}' contains no non-empty data rows.")

        return ParsedDocument(sections=sections, page_count=None)
