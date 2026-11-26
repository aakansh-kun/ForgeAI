import re
from pathlib import Path
from app.rag.parsers.base import DocumentParseError, DocumentParser, ParsedDocument
from app.rag.parsers.text_parser import _read_text_with_fallback
from app.rag.schemas import DocumentSection

_HEADING_RE = re.compile(r"^(#{1,6})\s+(.+?)\s*$")


class MarkdownParser(DocumentParser):
    """Parses Markdown (.md) files into heading-aware sections."""

    supported_extensions = (".md", ".markdown")

    def parse(self, file_path: Path, document_id: str, original_filename: str) -> ParsedDocument:
        text = _read_text_with_fallback(file_path).strip()
        if not text:
            raise DocumentParseError(f"Markdown file '{original_filename}' is empty.")

        sections: list[DocumentSection] = []
        current_title: str | None = None
        current_lines: list[str] = []

        def flush() -> None:
            body = "\n".join(current_lines).strip()
            if body:
                sections.append(
                    DocumentSection(
                        document_id=document_id,
                        filename=original_filename,
                        content=body,
                        section_title=current_title,
                        metadata={"source_type": "markdown"},
                    )
                )

        for line in text.splitlines():
            match = _HEADING_RE.match(line)
            if match:
                flush()
                current_title = match.group(2).strip()
                current_lines = [line]
            else:
                current_lines.append(line)

        flush()

        if not sections:
            raise DocumentParseError(f"Markdown file '{original_filename}' has no usable content.")

        return ParsedDocument(sections=sections, page_count=None)
