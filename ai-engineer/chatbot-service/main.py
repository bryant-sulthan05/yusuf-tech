import logging, os, threading
from typing import List, Optional
from fastapi import FastAPI, HTTPException, Header
from pydantic import BaseModel, Field
import chatbot_core as cb

app = FastAPI(title="Chatbot FAQ YusufTech", version="1.0.0",
              description="REST API chatbot RAG FAQ jasa hosting. Dipanggil oleh backend aplikasi.")
bot = cb.load_bot()
lock = threading.Lock()
ADMIN_KEY = os.environ.get("ADMIN_API_KEY")   # jika diisi, endpoint admin wajib memakai header X-Admin-Key


class ChatIn(BaseModel):
    question: str = Field(..., min_length=1, max_length=cb.MAX_LEN)


class FaqIn(BaseModel):
    question: str = Field(..., min_length=3)
    answer: str = Field(..., min_length=3)
    topic: str = ""
    keywords: str = ""
    synonyms: str = ""
    related_faq: str = ""
    variations: List[str] = Field(default_factory=list)


def cek_admin(key):
    if ADMIN_KEY and key != ADMIN_KEY:
        raise HTTPException(status_code=401, detail="Akses admin ditolak.")


@app.get("/health")
def health():
    return {"status": "ok", "jumlah_faq": len(bot.kb)}


@app.post("/api/v1/chat")
def chat(body: ChatIn):
    try:
        return bot.ask(body.question)
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))
    except Exception:
        logging.exception("Gagal memproses pertanyaan chatbot.")
        raise HTTPException(status_code=500, detail="Layanan chatbot sedang bermasalah. Coba lagi nanti.")


@app.get("/api/v1/faq")
def daftar_faq():
    return {"jumlah_faq": len(bot.kb), "data": bot.list_faqs()}


@app.post("/api/v1/faq")
def tambah_faq(body: FaqIn, x_admin_key: Optional[str] = Header(default=None)):
    cek_admin(x_admin_key)
    with lock:
        fid = bot.add_faq(
            body.question,
            body.answer,
            body.topic,
            body.variations,
            keywords=body.keywords,
            synonyms=body.synonyms,
            related_faq=body.related_faq,
        )
        bot.save_extra()
    return {"faq_id": fid, "jumlah_faq": len(bot.kb)}


@app.get("/api/v1/faq/unanswered")
def belum_terjawab(x_admin_key: Optional[str] = Header(default=None)):
    cek_admin(x_admin_key)
    return {"jumlah": len(bot.unanswered), "data": bot.unanswered}
