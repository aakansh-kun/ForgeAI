from pathlib import Path
from pypdf import PdfReader
from pypdf.errors import PdfReadError
from app.rag.parsers.base import DocumentParseError, DocumentParser, ParsedDocument
from app.rag.schemas import DocumentSection


class PDFParser(DocumentParser):
    """Extracts text page-by-page from PDF documents while preserving page numbers."""

    supported_extensions = (".pdf",)

    def parse(self, file_path: Path, document_id: str, original_filename: str) -> ParsedDocument:
        try:
            reader = PdfReader(str(file_path))
        except (PdfReadError, Exception) as exc:
            raise DocumentParseError(f"Unable to read PDF '{original_filename}': {exc}") from exc

        if reader.is_encrypted:
            try:
                if reader.decrypt("") == 0:
                    raise DocumentParseError(f"PDF '{original_filename}' is password-protected.")
            except Exception as exc:
                raise DocumentParseError(f"PDF '{original_filename}' is encrypted: {exc}") from exc

        total_pages = len(reader.pages)
        if total_pages == 0:
            raise DocumentParseError(f"PDF '{original_filename}' contains 0 pages.")

        sections: list[DocumentSection] = []
        for idx, page in enumerate(reader.pages, start=1):
            try:
                text = (page.extract_text() or "").strip()
            except Exception:
                text = ""
            if len(text) < 10:
                # Gracefully skip blank or image-only pages
                continue
            sections.append(
                DocumentSection(
                    document_id=document_id,
                    filename=original_filename,
                    content=text,
                    page_number=idx,
                    metadata={"source_type": "pdf", "total_pages": total_pages},
                )
            )

        if not sections:
            raise DocumentParseError(
                f"Insufficient extractable text in '{original_filename}'. "
                "The PDF may be image-only or scanned without a text layer."
            )

        return ParsedDocument(sections=sections, page_count=total_pages)
