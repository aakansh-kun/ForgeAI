import asyncio
import io
from pathlib import Path
from fastapi import UploadFile
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.core.config import Settings
from app.db.base import Base
from app.rag.knowledge_service import KnowledgeError, KnowledgeService
from app.rag.schemas import KnowledgeBaseCreate


def _make_minimal_pdf_bytes(text: str) -> bytes:
    """Construct a valid single-page text PDF without external dependencies."""
    escaped = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
    stream_data = f"BT /F1 12 Tf 72 720 Td ({escaped}) Tj ET".encode("latin-1")
    objects = [
        b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
        b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n",
        b"4 0 obj\n<< /Length " + str(len(stream_data)).encode() + b" >>\nstream\n" + stream_data + b"\nendstream\nendobj\n",
        b"5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
    ]
    header = b"%PDF-1.4\n"
    offsets = []
    body = bytearray(header)
    for obj in objects:
        offsets.append(len(body))
        body.extend(obj)
    xref_pos = len(body)
    body.extend(f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode())
    for off in offsets:
        body.extend(f"{off:010d} 00000 n \n".encode())
    body.extend(
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode()
    )
    return bytes(body)


def _upload_file(filename: str, content: bytes, content_type: str = "text/plain") -> UploadFile:
    return UploadFile(filename=filename, file=io.BytesIO(content))


@pytest.fixture()
def test_env(tmp_path: Path):
    db_path = tmp_path / "test_forgeai.db"
    engine = create_engine(f"sqlite:///{db_path}", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(bind=engine, autocommit=False, autoflush=False)
    settings = Settings(
        database_url=f"sqlite:///{db_path}",
        storage_dir=str(tmp_path / "storage"),
        runs_dir=str(tmp_path / "runs"),
    )
    service = KnowledgeService(settings=settings)
    db = Session()
    try:
        yield service, db, settings
    finally:
        db.close()
        engine.dispose()


def test_ingest_txt_md_csv_pdf_and_retrieve(test_env):
    service, db, settings = test_env
    kb = service.create_kb(db, KnowledgeBaseCreate(name="Multi-format KB", description="Test"))

    pdf_bytes = _make_minimal_pdf_bytes("Annual leave entitlement is 24 paid days per calendar year.")
    files = [
        _upload_file("policy.txt", b"Remote work is allowed up to 3 days per week with manager approval."),
        _upload_file(
            "handbook.md",
            b"# Onboarding\nNew hires complete security training in week one.\n\n## Equipment\nLaptops are shipped before start date.",
        ),
        _upload_file(
            "spares.csv",
            b"part_id,part_name,stock\nSP-101,Fuel Injector Valve,12\nSP-102,Bilge Pump Seal,45\n",
        ),
        _upload_file("leave.pdf", pdf_bytes, "application/pdf"),
    ]

    upload_res = asyncio.run(service.upload_documents(db, kb.id, files))
    assert upload_res.accepted_count == 4
    assert upload_res.rejected_count == 0

    indexed = service.process_and_index_kb(db, kb.id)
    assert indexed.index_status == "ready"
    assert indexed.document_count == 4
    assert indexed.chunk_count >= 5

    # Semantic retrieval on PDF content
    res_pdf = service.retrieve(db, kb.id, "How many paid days of annual leave?", top_k=2)
    assert res_pdf.total_hits == 2
    assert res_pdf.hits[0].filename == "leave.pdf"
    assert res_pdf.hits[0].page_number == 1

    # Semantic retrieval on CSV content
    res_csv = service.retrieve(db, kb.id, "Fuel Injector Valve stock", top_k=2)
    assert res_csv.hits[0].filename == "spares.csv"
    assert res_csv.hits[0].row_number == 1

    # Semantic retrieval on Markdown content
    res_md = service.retrieve(db, kb.id, "When are laptops shipped for new hires?", top_k=2)
    assert any(h.filename == "handbook.md" and h.section_title == "Equipment" for h in res_md.hits)

    # Simulate backend restart with a brand new KnowledgeService instance
    restarted_service = KnowledgeService(settings=settings)
    res_restarted = restarted_service.retrieve(db, kb.id, "Remote work days per week", top_k=1)
    assert res_restarted.total_hits == 1
    assert res_restarted.hits[0].filename == "policy.txt"


def test_kb_isolation(test_env):
    service, db, _ = test_env
    kb1 = service.create_kb(db, KnowledgeBaseCreate(name="KB One"))
    kb2 = service.create_kb(db, KnowledgeBaseCreate(name="KB Two"))

    asyncio.run(service.upload_documents(db, kb1.id, [_upload_file("alpha.txt", b"Alpha project uses solar propulsion.")]))
    asyncio.run(service.upload_documents(db, kb2.id, [_upload_file("beta.txt", b"Beta project uses hydrogen fuel cells.")]))

    service.process_and_index_kb(db, kb1.id)
    service.process_and_index_kb(db, kb2.id)

    hits_kb1 = service.retrieve(db, kb1.id, "hydrogen fuel cells", top_k=3)
    assert all(h.filename == "alpha.txt" for h in hits_kb1.hits)


def test_validation_and_malformed_inputs(test_env):
    service, db, _ = test_env
    kb = service.create_kb(db, KnowledgeBaseCreate(name="Edge Cases"))

    # Empty KB retrieval
    with pytest.raises(KnowledgeError) as exc_empty:
        service.retrieve(db, kb.id, "anything")
    assert exc_empty.value.status_code == 400

    # Unsupported extension & empty file
    res = asyncio.run(
        service.upload_documents(
            db,
            kb.id,
            [
                _upload_file("malware.exe", b"MZ\x90\x00"),
                _upload_file("empty.txt", b""),
                _upload_file("corrupt.pdf", b"not-a-real-pdf"),
            ],
        )
    )
    assert res.accepted_count == 1  # corrupt.pdf accepted at upload, fails cleanly during parsing
    assert res.rejected_count == 2

    indexed = service.process_and_index_kb(db, kb.id)
    assert indexed.index_status == "failed"
    docs = service.list_documents(db, kb.id)
    assert docs[0].processing_status == "failed"
    assert docs[0].processing_error is not None
