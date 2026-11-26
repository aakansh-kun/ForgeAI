import re
from app.rag.schemas import ChunkRecord, DocumentSection


def _estimate_tokens(text: str) -> int:
    return max(1, len(text) // 4) if text else 0


class StructureAwareChunker:
    """
    Splits DocumentSections into ChunkRecords while respecting boundaries:
    - Preserves page_number, section_title, and row_number metadata.
    - Never merges unrelated CSV rows into a single chunk.
    - Prefers paragraph, line, and sentence boundaries before hard character splits.
    """

    def __init__(self, chunk_size: int = 512, chunk_overlap: int = 64) -> None:
        if chunk_overlap >= chunk_size:
            chunk_overlap = max(0, chunk_size // 4)
        self.chunk_size = chunk_size
        self.chunk_overlap = chunk_overlap

    def chunk_sections(self, sections: list[DocumentSection]) -> list[ChunkRecord]:
        chunks: list[ChunkRecord] = []
        chunk_counter = 0

        # Group consecutive plain-text/markdown sections only if they share the exact
        # same filename, page_number, and section_title AND are NOT CSV rows.
        grouped: list[DocumentSection] = []
        for sec in sections:
            if sec.row_number is not None:
                # CSV rows stay strictly isolated
                grouped.append(sec)
                continue
            if (
                grouped
                and grouped[-1].row_number is None
                and grouped[-1].document_id == sec.document_id
                and grouped[-1].page_number == sec.page_number
                and grouped[-1].section_title == sec.section_title
                and len(grouped[-1].content) + len(sec.content) + 2 <= self.chunk_size
            ):
                grouped[-1] = grouped[-1].model_copy(
                    update={"content": grouped[-1].content + "\n\n" + sec.content}
                )
            else:
                grouped.append(sec)

        for sec in grouped:
            pieces = self._split_text(sec.content)
            for piece in pieces:
                cleaned = piece.strip()
                if not cleaned:
                    continue
                chunk_id = f"{sec.document_id}_c{chunk_counter:04d}"
                chunks.append(
                    ChunkRecord(
                        chunk_id=chunk_id,
                        document_id=sec.document_id,
                        filename=sec.filename,
                        chunk_index=chunk_counter,
                        page_number=sec.page_number,
                        section_title=sec.section_title,
                        row_number=sec.row_number,
                        text=cleaned,
                        char_count=len(cleaned),
                        token_estimate=_estimate_tokens(cleaned),
                    )
                )
                chunk_counter += 1

        return chunks

    def _split_text(self, text: str) -> list[str]:
        if len(text) <= self.chunk_size:
            return [text]

        # Split by paragraphs, then lines, then sentences
        units = [u.strip() for u in re.split(r"\n{2,}", text) if u.strip()]
        if len(units) == 1:
            units = [u.strip() for u in text.splitlines() if u.strip()]
        if len(units) == 1:
            units = [u.strip() for u in re.split(r"(?<=[.!?])\s+", text) if u.strip()]

        results: list[str] = []
        current = ""

        for unit in units:
            if len(unit) > self.chunk_size:
                if current:
                    results.append(current)
                    current = ""
                results.extend(self._hard_split(unit))
                continue

            candidate = f"{current}\n{unit}".strip() if current else unit
            if len(candidate) <= self.chunk_size:
                current = candidate
            else:
                if current:
                    results.append(current)
                if self.chunk_overlap > 0 and current:
                    overlap_tail = current[-self.chunk_overlap :].strip()
                    cand_with_overlap = f"{overlap_tail} {unit}".strip()
                    current = cand_with_overlap if len(cand_with_overlap) <= self.chunk_size else unit
                else:
                    current = unit

        if current:
            results.append(current)
        return results

    def _hard_split(self, text: str) -> list[str]:
        step = max(1, self.chunk_size - self.chunk_overlap)
        parts: list[str] = []
        start = 0
        while start < len(text):
            end = min(len(text), start + self.chunk_size)
            parts.append(text[start:end])
            if end == len(text):
                break
            start += step
        return parts
