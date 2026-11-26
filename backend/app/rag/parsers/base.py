from abc import ABC, abstractmethod
from dataclasses import dataclass
from pathlib import Path
from app.rag.schemas import DocumentSection


class DocumentParseError(Exception):
    """Raised when a document cannot be parsed or contains no usable text."""
    pass


@dataclass
class ParsedDocument:
    sections: list[DocumentSection]
    page_count: int | None = None


class DocumentParser(ABC):
    """Abstract base class for format-specific document parsers."""

    supported_extensions: tuple[str, ...] = ()

    @abstractmethod
    def parse(self, file_path: Path, document_id: str, original_filename: str) -> ParsedDocument:
        """Parse the given file into normalized DocumentSections."""
        ...


class ParserRegistry:
    """Registry mapping file extensions to DocumentParser implementations."""

    def __init__(self) -> None:
        self._parsers: dict[str, DocumentParser] = {}

    def register(self, parser: DocumentParser) -> None:
        for ext in parser.supported_extensions:
            self._parsers[ext.lower()] = parser

    def get_parser(self, extension: str) -> DocumentParser:
        ext = extension.lower()
        if ext not in self._parsers:
            raise DocumentParseError(f"Unsupported file extension: '{extension}'")
        return self._parsers[ext]

    def supported_extensions(self) -> list[str]:
        return sorted(self._parsers.keys())
