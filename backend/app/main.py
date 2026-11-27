import os
import time
import uuid
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from app.ambiguity.detector import HybridAmbiguityDetector
from app.database.sqlite_db import get_connection, init_db, load_dataset

app = FastAPI(title="ClarityAI FastAPI Backend", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://localhost:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)

detector = HybridAmbiguityDetector()


class ChatRequest(BaseModel):
    session_id: str | None = None
    message: str = Field(..., min_length=1)
    force_fallback: bool = False


class DetectRequest(BaseModel):
    text: str = Field(..., min_length=1)


class ClarifyRequest(BaseModel):
    session_id: str = Field(..., min_length=1)
    answer: str = Field(..., min_length=1)


class ResolveRequest(BaseModel):
    session_id: str | None = None
    instruction: str = Field(..., min_length=1)
    clarifications: list[str] = Field(default_factory=list)


@app.on_event("startup")
def on_startup() -> None:
    init_db()


@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "geminiConfigured": bool(os.getenv("GEMINI_API_KEY")),
        "datasetSize": len(load_dataset()),
    }


@app.post("/api/detect-ambiguity")
def detect_ambiguity_endpoint(req: DetectRequest):
    res = detector.detect(req.text)
    return res.__dict__


@app.post("/api/chat")
def chat_endpoint(req: ChatRequest):
    t0 = time.perf_counter()
    sid = req.session_id or f"sess-{uuid.uuid4().hex[:8]}"
    conn = get_connection()
    conn.execute(
        "INSERT OR IGNORE INTO users (id, username) VALUES (?, ?)",
        ("user-default", "researcher"),
    )
    conn.execute(
        "INSERT OR IGNORE INTO sessions (id, user_id, title) VALUES (?, ?, ?)",
        (sid, "user-default", req.message[:60]),
    )
    conn.execute(
        "INSERT INTO messages (id, session_id, role, content) VALUES (?, ?, ?, ?)",
        (f"msg-{uuid.uuid4().hex[:8]}", sid, "user", req.message),
    )

    res = detector.detect(req.message)
    status = "clarification_needed" if res.is_ambiguous else "direct_answer"
    reply = res.suggested_clarification if res.is_ambiguous else f"Processed clear request: {req.message}"

    conn.execute(
        "INSERT INTO messages (id, session_id, role, content) VALUES (?, ?, ?, ?)",
        (f"msg-{uuid.uuid4().hex[:8]}", sid, "assistant", reply),
    )
    conn.commit()
    conn.close()

    return {
        "sessionId": sid,
        "status": status,
        "reply": reply,
        "ambiguity": res.__dict__,
        "latencyMs": round((time.perf_counter() - t0) * 1000, 2),
    }


@app.post("/api/clarify")
def clarify_endpoint(req: ClarifyRequest):
    return chat_endpoint(ChatRequest(session_id=req.session_id, message=req.answer))


@app.post("/api/resolve")
def resolve_endpoint(req: ResolveRequest):
    combined = f"{req.instruction} ({'; '.join(req.clarifications)})" if req.clarifications else req.instruction
    return {
        "sessionId": req.session_id or f"sess-{uuid.uuid4().hex[:8]}",
        "resolvedInstruction": combined,
        "status": "resolved",
    }


@app.get("/api/history/{session_id}")
def history_endpoint(session_id: str):
    conn = get_connection()
    session = conn.execute("SELECT * FROM sessions WHERE id = ?", (session_id,)).fetchone()
    if not session:
        conn.close()
        raise HTTPException(status_code=404, detail="Session not found")
    msgs = conn.execute(
        "SELECT id, role, content, timestamp FROM messages WHERE session_id = ? ORDER BY rowid ASC",
        (session_id,),
    ).fetchall()
    conn.close()
    return {"session": dict(session), "messages": [dict(m) for m in msgs]}
