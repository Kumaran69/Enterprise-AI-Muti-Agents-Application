"""Extraction, chunking, embeddings and permission-aware vector search."""
import hashlib, math, re, uuid
from functools import lru_cache
from pathlib import Path
import openpyxl  # noqa: F401  pandas imports this lazily, which is not thread-safe on first use
import pandas as pd
import pymupdf
from docx import Document as Docx
from langchain_text_splitters import RecursiveCharacterTextSplitter
from qdrant_client import QdrantClient, models as qm
from sqlalchemy import or_, select
from .config import settings
from .db import Document, Session, User

SUPPORTED = {".pdf", ".docx", ".csv", ".xlsx", ".txt", ".md"}
splitter = RecursiveCharacterTextSplitter(chunk_size=900, chunk_overlap=150)


def extract(path: Path) -> list[tuple[str, str]]:
    """Return [(location, text)]."""
    ext = path.suffix.lower()
    if ext == ".pdf":
        with pymupdf.open(path) as pdf:
            return [(f"page {i + 1}", p.get_text()) for i, p in enumerate(pdf)]
    if ext == ".docx":
        d = Docx(str(path))
        lines = [p.text for p in d.paragraphs]
        lines += [" | ".join(c.text for c in r.cells) for t in d.tables for r in t.rows]
        return [("document", "\n".join(lines))]
    if ext == ".csv":
        return [("table", pd.read_csv(path).to_csv(index=False))]
    if ext == ".xlsx":
        return [(f"sheet {n}", df.to_csv(index=False)) for n, df in pd.read_excel(path, sheet_name=None).items()]
    return [("document", path.read_text(errors="replace"))]


class HashEmbedder:
    """Deterministic bag-of-words embedder. For tests / offline demo only."""
    dim = 768

    def embed(self, texts):
        for t in texts:
            v = [0.0] * self.dim
            for w in re.findall(r"[a-z0-9]+", t.lower()):
                if len(w) > 2:
                    v[int(hashlib.md5(w[:6].encode()).hexdigest(), 16) % self.dim] += 1
            n = math.sqrt(sum(x * x for x in v)) or 1
            yield [x / n for x in v]


@lru_cache
def embedder():
    if settings.embedding_backend == "hash":
        return HashEmbedder()
    from fastembed import TextEmbedding
    return TextEmbedding(settings.embedding_model)


def embed(texts: list[str]) -> list[list[float]]:
    return [list(map(float, v)) for v in embedder().embed(texts)]


@lru_cache
def client() -> QdrantClient:
    if settings.qdrant_url:
        return QdrantClient(url=settings.qdrant_url, api_key=settings.qdrant_api_key or None)
    return QdrantClient(path=settings.qdrant_path)


def ensure(name: str, field: str):
    c = client()
    if not c.collection_exists(name):
        c.create_collection(name, vectors_config=qm.VectorParams(size=len(embed(["x"])[0]), distance=qm.Distance.COSINE))
        if settings.qdrant_url:
            c.create_payload_index(name, field, qm.PayloadSchemaType.INTEGER)


def index_document(doc: Document) -> int:
    ensure("documents", "doc_id")
    points = []
    chunks = [(loc, c) for loc, text in extract(Path(doc.path)) for c in splitter.split_text(text)]
    if not chunks:
        raise ValueError("No readable text found (scanned PDFs need OCR first)")
    for (loc, text), vec in zip(chunks, embed([c for _, c in chunks])):
        points.append(qm.PointStruct(id=str(uuid.uuid4()), vector=vec,
                                     payload={"doc_id": doc.id, "filename": doc.filename, "location": loc, "text": text}))
    client().upsert("documents", points)
    return len(points)


def delete_document(doc_id: int):
    ensure("documents", "doc_id")
    client().delete("documents", qm.Filter(must=[qm.FieldCondition(key="doc_id", match=qm.MatchValue(value=doc_id))]))


def visible_documents(user: User) -> list[Document]:
    q = select(Document).where(Document.chunks > 0)
    if user.role != "admin":  # admins can read every document
        allowed = ["company"] + (["managers"] if user.role == "manager" else [])
        q = q.where(or_(Document.owner_id == user.id, Document.visibility.in_(allowed)))
    with Session() as s:
        return list(s.scalars(q.order_by(Document.id)))


def search(query: str, user: User, k: int = 5) -> list[dict]:
    ids = [d.id for d in visible_documents(user)]
    if not ids:
        return []
    ensure("documents", "doc_id")
    hits = client().query_points("documents", query=embed([query])[0], limit=k,
        query_filter=qm.Filter(must=[qm.FieldCondition(key="doc_id", match=qm.MatchAny(any=ids))])).points
    return [{**h.payload, "score": round(h.score, 3)} for h in hits]


def remember(task_id: int, user_id: int, text: str):
    ensure("memory", "user_id")
    client().upsert("memory", [qm.PointStruct(id=task_id, vector=embed([text])[0], payload={"user_id": user_id, "text": text})])


def forget(task_ids: list[int]):
    """Remove deleted conversations from the request memory."""
    if task_ids:
        ensure("memory", "user_id")
        client().delete("memory", points_selector=qm.PointIdsList(points=list(task_ids)))


def recall(query: str, user_id: int, k: int = 3) -> list[str]:
    ensure("memory", "user_id")
    hits = client().query_points("memory", query=embed([query])[0], limit=k,
        query_filter=qm.Filter(must=[qm.FieldCondition(key="user_id", match=qm.MatchValue(value=user_id))])).points
    return [h.payload["text"] for h in hits]
