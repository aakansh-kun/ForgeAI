from app.rag.parsers.base import DocumentParseError, DocumentParser, ParsedDocument, ParserRegistry
from app.rag.parsers.csv_parser import CSVParser
from app.rag.parsers.markdown_parser import MarkdownParser
from app.rag.parsers.pdf_parser import PDFParser
from app.rag.parsers.text_parser import TextParser


def build_default_parser_registry() -> ParserRegistry:
    registry = ParserRegistry()
    registry.register(PDFParser())
    registry.register(TextParser())
    registry.register(MarkdownParser())
    registry.register(CSVParser())
    return registry


__all__ = [
    "DocumentParseError",
    "DocumentParser",
    "ParsedDocument",
    "ParserRegistry",
    "PDFParser",
    "TextParser",
    "MarkdownParser",
    "CSVParser",
    "build_default_parser_registry",
]
