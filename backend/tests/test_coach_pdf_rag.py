import io
import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from pypdf import PdfWriter

from app.core.config import settings
from app.models.document import Document, DocumentChunk
from app.models.user import User
from app.core.security import create_access_token, hash_password
from app.services.rag.extraction import DocumentExtractor
from app.services.rag.embeddings import MockEmbeddingProvider, set_embedding_provider_override
from app.services.llm import LLMProvider, LLMResponse, set_llm_provider_override


def _make_pdf_bytes(pages_text: list[str]) -> bytes:
    """Build a minimal valid PDF containing extractable text on each page."""
    # Construct a minimal raw PDF with Type1 Helvetica font so pypdf extracts text cleanly.
    writer = PdfWriter()
    for _ in pages_text:
        writer.add_blank_page(width=612, height=792)
    buf = io.BytesIO()
    writer.write(buf)
    # Use a deterministic minimal PDF generator with Flate/uncompressed content streams
    objects: list[bytes] = []
    page_obj_nums: list[int] = []
    font_obj_num = 3
    next_obj = 4

    for text in pages_text:
        safe = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
        stream_data = f"BT /F1 12 Tf 72 720 Td ({safe}) Tj ET".encode("latin-1")
        content_num = next_obj
        page_num = next_obj + 1
        next_obj += 2
        page_obj_nums.append(page_num)
        objects.append(
            f"{content_num} 0 obj\n<< /Length {len(stream_data)} >>\nstream\n".encode("ascii")
            + stream_data
            + b"\nendstream\nendobj\n"
        )
        objects.append(
            f"{page_num} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            f"/Resources << /Font << /F1 {font_obj_num} 0 R >> >> /Contents {content_num} 0 R >>\nendobj\n".encode("ascii")
        )

    kids = " ".join(f"{n} 0 R" for n in page_obj_nums)
    header_objs = [
        b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        f"2 0 obj\n<< /Type /Pages /Kids [{kids}] /Count {len(page_obj_nums)} >>\nendobj\n".encode("ascii"),
        f"{font_obj_num} 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n".encode("ascii"),
    ]

    all_objs = header_objs + objects
    pdf = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for obj in all_objs:
        offsets.append(len(pdf))
        pdf.extend(obj)

    xref_pos = len(pdf)
    pdf.extend(f"xref\n0 {len(offsets)}\n".encode("ascii"))
    pdf.extend(b"0000000000 65535 f \n")
    for off in offsets[1:]:
        pdf.extend(f"{off:010d} 00000 n \n".encode("ascii"))
    pdf.extend(
        f"trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("ascii")
    )
    return bytes(pdf)


class MockPDFCoachLLM(LLMProvider):
    def __init__(self, answer: str = "Based on your attached PDF, Raft elects a leader using randomized election timeouts."):
        self.answer = answer
        self.last_system_instruction = None

    @property
    def provider_name(self) -> str:
        return "gemini-langchain"

    @property
    def model_name(self) -> str:
        return "gemini-2.5-flash"

    async def generate_chat_response(self, messages, system_instruction=None, **kwargs) -> LLMResponse:
        self.last_system_instruction = system_instruction
        return LLMResponse(
            content=self.answer,
            model=self.model_name,
            grounding_source="Google Gemini via LangChain (gemini-2.5-flash)",
        )

    async def health_check(self):
        return {"provider": self.provider_name, "model": self.model_name, "status": "ready", "configured": True}


@pytest.fixture(autouse=True)
def configure_test_providers(monkeypatch):
    monkeypatch.setattr(settings, "RAG_SIMILARITY_THRESHOLD", 0.88)
    set_embedding_provider_override(MockEmbeddingProvider())
    set_llm_provider_override(None)
    yield
    set_embedding_provider_override(None)
    set_llm_provider_override(None)


def test_pdf_mime_validation_rejects_spoofed_mime():
    pdf_bytes = _make_pdf_bytes(["Distributed consensus with Raft leader election and log replication."])
    with pytest.raises(ValueError, match="Invalid MIME type"):
        DocumentExtractor.validate_file_type("notes.pdf", "text/plain", pdf_bytes)


def test_pdf_max_page_limit_enforced(monkeypatch):
    monkeypatch.setattr(settings, "MAX_PDF_PAGES", 2)
    three_page_pdf = _make_pdf_bytes([
        "Page 1: Introduction to binary search trees and balancing.",
        "Page 2: AVL rotations and height invariants.",
        "Page 3: Red-black tree coloring rules.",
    ])
    with pytest.raises(ValueError, match="exceeds maximum allowed page limit"):
        DocumentExtractor.extract_text("trees.pdf", "application/pdf", three_page_pdf)


@pytest.mark.asyncio
async def test_duplicate_pdf_upload_reuses_existing_ready_document(auth_client: AsyncClient, db_session: AsyncSession):
    pdf_bytes = _make_pdf_bytes([
        "Graph traversal algorithms include Breadth-First Search and Depth-First Search for shortest paths."
    ])
    first = await auth_client.post(
        "/api/v1/knowledge/documents",
        files={"file": ("graphs.pdf", pdf_bytes, "application/pdf")},
    )
    assert first.status_code == 201
    first_doc = first.json()

    second = await auth_client.post(
        "/api/v1/knowledge/documents",
        files={"file": ("graphs_copy.pdf", pdf_bytes, "application/pdf")},
    )
    assert second.status_code == 201
    second_doc = second.json()
    assert second_doc["id"] == first_doc["id"]

    rows = (await db_session.execute(select(Document).where(Document.id == first_doc["id"]))).scalars().all()
    assert len(rows) == 1


@pytest.mark.asyncio
async def test_coach_chat_scopes_rag_to_attached_pdf_and_retains_followup(auth_client: AsyncClient):
    mock_llm = MockPDFCoachLLM()
    set_llm_provider_override(mock_llm)

    raft_pdf = _make_pdf_bytes([
        "Raft consensus algorithm uses randomized election timeouts and term numbers for leader election."
    ])
    paxos_pdf = _make_pdf_bytes([
        "Paxos consensus uses proposers, acceptors, and learners with prepare and accept phases."
    ])

    up1 = await auth_client.post(
        "/api/v1/knowledge/documents",
        files={"file": ("raft_notes.pdf", raft_pdf, "application/pdf")},
    )
    up2 = await auth_client.post(
        "/api/v1/knowledge/documents",
        files={"file": ("paxos_notes.pdf", paxos_pdf, "application/pdf")},
    )
    assert up1.status_code == 201 and up2.status_code == 201
    raft_id = up1.json()["id"]

    # Turn 1: attach only raft_notes.pdf
    res1 = await auth_client.post(
        "/api/v1/coach/chat",
        json={
            "message": "How does leader election work in my attached PDF?",
            "knowledge_scope": "both",
            "response_preference": "balanced",
            "document_ids": [raft_id],
        },
    )
    assert res1.status_code == 200
    data1 = res1.json()
    assert data1["rag_used"] is True
    assert len(data1["sources"]) > 0
    assert all(s["document_id"] == raft_id for s in data1["sources"])
    assert all(s["filename"] == "raft_notes.pdf" for s in data1["sources"])

    # Turn 2: follow-up in same conversation without repeating document_ids
    res2 = await auth_client.post(
        "/api/v1/coach/chat",
        json={
            "message": "What about term numbers?",
            "conversation_id": data1["conversation_id"],
            "knowledge_scope": "documents",
            "response_preference": "concise",
        },
    )
    assert res2.status_code == 200
    data2 = res2.json()
    assert data2["rag_used"] is True
    assert all(s["document_id"] == raft_id for s in data2["sources"])

    # Turn 3: AI Only mode skips document retrieval even when PDF is attached
    res3 = await auth_client.post(
        "/api/v1/coach/chat",
        json={
            "message": "Explain leader election generally.",
            "conversation_id": data1["conversation_id"],
            "knowledge_scope": "general",
            "document_ids": [raft_id],
        },
    )
    assert res3.status_code == 200
    data3 = res3.json()
    assert data3["rag_used"] is False
    assert data3["sources"] == []


@pytest.mark.asyncio
async def test_coach_chat_rejects_other_users_document_ids(auth_client: AsyncClient, db_session: AsyncSession):
    pdf_bytes = _make_pdf_bytes([
        "Private user A notes about consistent hashing and virtual nodes in distributed caches."
    ])
    up = await auth_client.post(
        "/api/v1/knowledge/documents",
        files={"file": ("user_a_private.pdf", pdf_bytes, "application/pdf")},
    )
    assert up.status_code == 201
    user_a_doc_id = up.json()["id"]

    # Create User B
    user_b = User(
        email="userb_pdf_test@example.com",
        full_name="User B",
        password_hash=hash_password("SecurePass123!"),
        is_active=True,
    )
    db_session.add(user_b)
    await db_session.commit()
    await db_session.refresh(user_b)

    token_b = create_access_token(data={"sub": str(user_b.id), "email": user_b.email})
    auth_client.headers["Authorization"] = f"Bearer {token_b}"

    res = await auth_client.post(
        "/api/v1/coach/chat",
        json={
            "message": "Summarize this document.",
            "knowledge_scope": "documents",
            "document_ids": [user_a_doc_id],
        },
    )
    assert res.status_code == 404


@pytest.mark.asyncio
async def test_coach_docs_only_empty_retrieval_reports_insufficient_evidence(auth_client: AsyncClient):
    set_llm_provider_override(MockPDFCoachLLM())
    res = await auth_client.post(
        "/api/v1/coach/chat",
        json={
            "message": "What does my quantum computing PDF say about Shor's algorithm?",
            "knowledge_scope": "documents",
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["evidence_sufficient"] is False
    assert data["sources"] == []


@pytest.mark.asyncio
async def test_document_delete_removes_document_and_chunks(auth_client: AsyncClient, db_session: AsyncSession):
    pdf_bytes = _make_pdf_bytes([
        "Trie prefix trees store strings character by character for fast autocomplete lookup."
    ])
    up = await auth_client.post(
        "/api/v1/knowledge/documents",
        files={"file": ("trie_notes.pdf", pdf_bytes, "application/pdf")},
    )
    assert up.status_code == 201
    doc_id = up.json()["id"]

    del_res = await auth_client.delete(f"/api/v1/knowledge/documents/{doc_id}")
    assert del_res.status_code == 200

    doc_row = (await db_session.execute(select(Document).where(Document.id == doc_id))).scalar_one_or_none()
    chunk_rows = (await db_session.execute(select(DocumentChunk).where(DocumentChunk.document_id == doc_id))).scalars().all()
    assert doc_row is None
    assert chunk_rows == []
