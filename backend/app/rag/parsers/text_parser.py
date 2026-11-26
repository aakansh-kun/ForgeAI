from pathlib import Path
from app.rag.parsers.base import DocumentParseError, DocumentParser, ParsedDocument
from app.rag.schemas import DocumentSection


def _read_text_with_fallback(file_path: Path) -> str:
    raw = file_path.read_bytes()
    if b"\x00" in raw[:1024]:
        raise DocumentParseError("File appears to contain binary data rather than plain text.")
    for encoding in ("utf-8-sig", "utf-8", "cp1252", "latin-1"):
        try:
            return raw.decode(encoding)
        except UnicodeDecodeError:
            continue
    raise DocumentParseError("Unable to decode text file using supported character encodings.")


class TextParser(DocumentParser):
    """Parses plain text (.txt) files while preserving paragraph boundaries."""

    supported_extensions = (".txt",)

    def parse(self, file_path: Path, document_id: str, original_filename: str) -> ParsedDocument:
        text = _read_text_with_fallback(file_path).strip()
        if not text:
            raise DocumentParseError(f"Text file '{original_filename}' is empty.")

        # Split on double newlines to preserve logical blocks
        blocks = [b.strip() for b in text.split("\n\n") if b.strip()]
        sections = [
            DocumentSection(
                document_id=document_id,
                filename=original_filename,
                content=block,
                metadata={"source_type": "txt", "block_index": idx},
            )
            for idx, block in enumerate(blocks)
        ]
        return ParsedDocument(sections=sections, page_count=None)
