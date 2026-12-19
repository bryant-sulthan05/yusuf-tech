# chatbot_core.py: inti chatbot RAG FAQ YusufTech (dipakai notebook dan main.py)
import os, re, json, random
from pathlib import Path
from functools import lru_cache
import numpy as np
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity
from sklearn.metrics import f1_score

# ===== Konfigurasi =====
BASE_DIR = Path(__file__).resolve().parent
DATA_PATH = os.getenv("DATA_PATH", str(BASE_DIR / "Dataset_RAG_FAQ_revisi_terbaru.xlsx"))
CONFIG_PATH = os.getenv("CONFIG_PATH", str(BASE_DIR / "config_terbaik.json"))
EXTRA_FAQ_PATH = os.getenv("EXTRA_FAQ_PATH", str(BASE_DIR / "faq_tambahan.json"))
SHEET_KB, SHEET_VAR, SHEET_OOS = "Knowledge_Base", "Dataset_Variasi", "Out_of_Scope"
SHEET_SLANG, SHEET_ALERT = "Normalisasi_Slang", "Alert_Kondisi"

EMB_MODEL = "paraphrase-multilingual-MiniLM-L12-v2"
USE_EMBEDDING = os.getenv("USE_EMBEDDING", "1") == "1"   # isi 0 jika RAM hosting kecil
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")
SEED = 42
N_AUG = 4          # variasi otomatis per FAQ
K_EVAL = 3
K_CONTEXT = 3
USE_STEM = True
CLEAN_SAPAAN = True   # False hanya untuk perbandingan sebelum/sesudah
MAX_LEN = 500
OOS_MIN = 0.30        # skor minimal kecocokan dengan contoh out-of-scope
random.seed(SEED)
np.random.seed(SEED)

# ===== Memuat dataset DS =====
ALERT_DEFAULT = {
    "OUT_OF_CONTEXT": "Maaf kak, saya hanya bisa membantu seputar layanan hosting YusufTech (paket, harga, domain, dan cara penggunaan).",
    "OWNER_HANDOFF": "Maaf kak, pertanyaan ini saya teruskan ke owner ya. Mohon tunggu balasannya.",
}
SAPAAN_REPLY = "Halo kak! Ada yang bisa kami bantu seputar layanan hosting YusufTech?"


def pick(df, exact=(), contains=(), exclude=()):
    """Cari kolom berdasarkan nama persis, lalu berdasarkan kata yang dikandung."""
    for e in exact:
        for c in df.columns:
            if str(c).strip().lower() == e:
                return c
    for c in df.columns:
        n = str(c).strip().lower()
        if any(k in n for k in contains) and not any(x in n for x in exclude):
            return c
    return None


def _txt(s):
    return "" if pd.isna(s) else str(s).strip()


def load_data(path=DATA_PATH):
    sheets = pd.read_excel(path, sheet_name=None)

    # --- Knowledge Base ---
    k = sheets[SHEET_KB]
    c_id = pick(k, exact=["faq_id"], contains=["faq_id"])
    c_q = pick(k, exact=["pertanyaan_utama"], contains=["pertanyaan"])
    c_a = pick(k, exact=["jawaban"], contains=["jawaban"], exclude=["asli"])
    c_t = pick(k, contains=["kategori", "topik"])
    c_k = pick(k, contains=["kata_kunci", "kata kunci", "keyword"])
    c_s = pick(k, contains=["sinonim"])
    kb = pd.DataFrame({
        "faq_id": k[c_id].map(_txt),
        "question": k[c_q].map(_txt),
        "answer": k[c_a].map(_txt),
        "topic": k[c_t].map(_txt) if c_t else "",
        "keywords": k[c_k].map(_txt) if c_k else "",
        "synonyms": k[c_s].map(_txt) if c_s else "",
    })
    kb = kb[(kb.faq_id != "") & (kb.question != "") & (kb.answer != "")].reset_index(drop=True)

    # --- Variasi pertanyaan (train/test dari DS) ---
    v = sheets[SHEET_VAR]
    var = pd.DataFrame({
        "question": v[pick(v, contains=["pertanyaan"])].map(_txt),
        "faq_id": v[pick(v, exact=["faq_id"], contains=["faq_id"])].map(_txt),
        "split": v[pick(v, exact=["split"], contains=["split"])].map(lambda s: _txt(s).lower()),
    })
    var = var[var.question != ""].reset_index(drop=True)

    # --- Out of scope ---
    o = sheets[SHEET_OOS]
    oos = pd.DataFrame({
        "question": o[pick(o, contains=["pertanyaan"])].map(_txt),
        "label": o[pick(o, exact=["label"], contains=["label", "alert"])].map(_txt),
        "split": o[pick(o, exact=["split"], contains=["split"])].map(lambda s: _txt(s).lower()),
    })
    oos = oos[oos.question != ""].reset_index(drop=True)

    # --- Kamus slang DS ---
    extra_slang = {}
    if SHEET_SLANG in sheets:
        sl = sheets[SHEET_SLANG]
        for a, b in zip(sl.iloc[:, 0], sl.iloc[:, 1]):
            if isinstance(a, str):
                extra_slang[a.strip().lower()] = "" if pd.isna(b) else str(b).strip().lower()

    # --- Pesan alert dari DS (jika kolom pesannya terbaca) ---
    alerts = dict(ALERT_DEFAULT)
    if SHEET_ALERT in sheets:
        al = sheets[SHEET_ALERT]
        c_msg = pick(al, contains=["pesan", "respon", "jawaban", "balasan"])
        if c_msg:
            for _, row in al.iterrows():
                cells = [str(x) for x in row.values]
                for label in alerts:
                    if any(label in c for c in cells) and isinstance(row[c_msg], str) and row[c_msg].strip():
                        alerts[label] = row[c_msg].strip()

    return {"kb": kb, "var": var, "oos": oos, "slang": extra_slang, "alerts": alerts}


def split_train_val(df_train, frac=0.2, seed=SEED):
    """Sisihkan sebagian data latih DS sebagai validasi (untuk tuning)."""
    rng = random.Random(seed)
    tr, va = [], []
    for fid, g in df_train.groupby("faq_id"):
        rows = list(zip(g.question, g.faq_id))
        rng.shuffle(rows)
        n_val = max(1, round(len(rows) * frac)) if len(rows) >= 5 else 0
        va += rows[:n_val]
        tr += rows[n_val:]
    return tr, va

# ===== Preprocessing =====
DEFAULT_SLANG = {
    "gk": "tidak", "ga": "tidak", "gak": "tidak", "nggak": "tidak", "ngga": "tidak", "tdk": "tidak",
    "yg": "yang", "dgn": "dengan", "utk": "untuk", "bgmn": "bagaimana", "gmn": "bagaimana",
    "gimana": "bagaimana", "brp": "berapa", "brpa": "berapa", "berapaan": "berapa", "dr": "dari",
    "sy": "saya", "aku": "saya", "gw": "saya", "gua": "saya", "lu": "anda", "lo": "anda",
    "udah": "sudah", "udh": "sudah", "blm": "belum", "krn": "karena", "klo": "kalau", "kl": "kalau",
    "tp": "tapi", "jg": "juga", "bs": "bisa", "kpn": "kapan", "dmn": "dimana", "kmn": "kemana",
    "trs": "terus", "lg": "lagi", "bayarnya": "bayar", "pembayarannya": "pembayaran",
    "pake": "pakai", "aja": "saja", "aj": "saja", "sm": "sama", "bgt": "sangat",
    "domen": "domain", "doamin": "domain", "domian": "domain",
}
# Sapaan dan kata pengisi ditangani terpisah supaya tidak tertimpa kamus DS
VOCATIVE = {"woi", "oi", "woy", "gan", "bos", "bang", "kak", "kakak", "min", "mas", "mbak", "om"}
FILLER = {"dong", "nih", "sih", "deh", "ya", "yaa", "yah", "halo", "hallo", "hai", "hi", "permisi", "tolong"}
MIN_CONTEXT = {"langganan", "berlangganan", "masa", "periode", "pembelian", "order", "tahun", "1", "2", "3"}
RISKY_SLANG = {"mati", "kena", "sebentar"}  # pemetaan DS yang ambigu, bahas dulu dengan DS
STOP = {"yang", "di", "ke", "dari", "dan", "atau", "itu", "ini", "untuk", "dengan", "pada", "adalah",
        "saya", "mau", "ingin", "boleh", "tanya", "apakah"}


def build_slang(extra=None):
    s = dict(DEFAULT_SLANG)
    s.update(extra or {})
    for key in VOCATIVE | FILLER | RISKY_SLANG:   # cegah kamus DS menimpa aturan sapaan
        s.pop(key, None)
    return s


SLANG = build_slang()


def set_slang(extra):
    SLANG.clear()
    SLANG.update(build_slang(extra))


try:
    from Sastrawi.Stemmer.StemmerFactory import StemmerFactory
    _stemmer = StemmerFactory().create_stemmer()
except Exception:
    _stemmer = None


@lru_cache(maxsize=None)
def stem_word(w):
    return _stemmer.stem(w) if _stemmer else w


def _tokens(text):
    t = str(text).lower()
    t = re.sub(r"https?://\S+", " ", t)
    t = re.sub(r"[^a-z0-9\s]", " ", t)
    return t.split()


def _strip(toks):
    toks = [w for w in toks if w not in FILLER]
    out = []
    for i, w in enumerate(toks):
        nxt = toks[i + 1] if i + 1 < len(toks) else ""
        if w == "min":                       # "min 1 tahun" = minimal, selain itu sapaan
            if nxt in MIN_CONTEXT:
                out.append("minimal")
            continue
        if w in VOCATIVE:
            continue
        out.append(w)
    return out


def strip_sapaan(toks):
    return _strip(toks) if CLEAN_SAPAAN else toks


def is_sapaan_only(text):
    raw = _tokens(text)
    return bool(raw) and len(_strip(raw)) == 0


_CLOSING_VOCATIVE = r"(?:\s+(?:kak|kakak|min|admin|bang|bro|gan|sis|mas|mbak|om|ya|yaa|nih|deh|dong|banyak|banget|bgt))*"

def classify_greeting_or_closing(text):
    normalized = " ".join(_tokens(text))
    if not normalized:
        return None, None

    if re.fullmatch(rf"(?:ass?alam|salamualaikum|assalamu\s+alaikum|assalamualaikum)(?:\s+warahmatullahi\s+wabarakatuh|\s+wr\s+wb)?{_CLOSING_VOCATIVE}", normalized):
        return "SAPAAN", "Waalaikumsalam warahmatullahi wabarakatuh kak, apa yang bisa kami bantu?"

    for kw, reply in (
        (r"(?:selamat\s+)?pagi", "Selamat pagi kak, apa yang bisa kami bantu?"),
        (r"(?:selamat\s+)?siang", "Selamat siang kak, apa yang bisa kami bantu?"),
        (r"(?:selamat\s+)?sore", "Selamat sore kak, apa yang bisa kami bantu?"),
        (r"(?:selamat\s+)?malam", "Selamat malam kak, apa yang bisa kami bantu?"),
        (r"(?:halo|hallo|hello|hi|hey|hai|permisi|punten|p)", "Halo kak, apa yang bisa kami bantu?"),
    ):
        if re.fullmatch(rf"{kw}{_CLOSING_VOCATIVE}", normalized):
            return "SAPAAN", reply

    if re.fullmatch(rf"(?:(?:oke+|ok+|sip+|siap+|baik+)\s+)*(?:makasih|maakasih|terima\s*kasih|thanks|thank\s+you|thx|tq|mksh|tengkyu|nuhun|matur\s+nuwun){_CLOSING_VOCATIVE}", normalized):
        return "PENUTUP", "Sama-sama kak! Jika ada yang ingin ditanyakan lagi seputar layanan kami, silakan chat ya."

    if re.fullmatch(rf"(?:(?:oke+|ok+|sip+|siap+|baik+)\s+)*(?:mantap+|mantul|keren|bagus|gokil|nice|good|top){_CLOSING_VOCATIVE}(?:\s+(?:makasih|terima\s*kasih|thanks|thx){_CLOSING_VOCATIVE})?", normalized):
        return "PENUTUP", "Terima kasih kak! Senang bisa membantu."

    if re.fullmatch(rf"(?:oke+|ok+|okay|okey|sip+|siap+|baik+|noted|paham|mengerti)(?:\s+(?:oke+|ok+|okay|okey|sip+|siap+|baik+|noted|paham|mengerti))*{_CLOSING_VOCATIVE}", normalized):
        return "PENUTUP", "Baik kak, terima kasih! Silakan kabari kami jika butuh bantuan lagi ya."

    if is_sapaan_only(text):
        return "SAPAAN", "Halo kak, apa yang bisa kami bantu?"

    return None, None


def preprocess(text, light=False):
    raw = _tokens(text)
    toks = strip_sapaan(raw)
    mapped = []
    for w in toks:
        mapped.extend(SLANG.get(w, w).split())
    if not light:
        mapped = [w for w in mapped if w not in STOP]
        if USE_STEM:
            mapped = [stem_word(w) for w in mapped]
    out = " ".join(mapped)
    return out if out else " ".join(raw)


def validate_question(q):
    if not isinstance(q, str) or not q.strip():
        raise ValueError("Pertanyaan tidak boleh kosong.")
    q = q.strip()
    if len(q) > MAX_LEN:
        raise ValueError(f"Pertanyaan terlalu panjang (maksimal {MAX_LEN} karakter).")
    return q

# ===== Augmentasi data otomatis =====
REVERSE_SLANG = {v: k for k, v in DEFAULT_SLANG.items() if v}


def slang_reverse(t, rng):
    return " ".join(REVERSE_SLANG[w] if w in REVERSE_SLANG and rng.random() < 0.7 else w for w in t.split())


def dropout(t, rng, p=0.2):
    w = t.split()
    if len(w) <= 3:
        return t
    kept = [x for x in w if rng.random() > p]
    return " ".join(kept) if len(kept) >= 2 else t


def typo(t, rng, p=0.2):
    out = []
    for w in t.split():
        if len(w) > 3 and rng.random() < p:
            i = rng.randrange(1, len(w) - 1)
            w = w[:i] + w[i + 1:] if rng.random() < 0.5 else w[:i - 1] + w[i] + w[i - 1] + w[i + 1:]
        out.append(w)
    return " ".join(out)


def shuffle(t, rng):
    w = t.split()
    if len(w) < 3:
        return t
    i = rng.randrange(0, len(w) - 1)
    w[i], w[i + 1] = w[i + 1], w[i]
    return " ".join(w)


TRAIN_CHAINS = [[slang_reverse], [dropout], [typo], [slang_reverse, dropout], [shuffle]]


def augment_question(q, n=N_AUG, seed=SEED):
    """Buat n variasi yang berbeda setelah preprocessing (bukan sekadar sapaan tambahan)."""
    rng = random.Random(seed)
    seen = {preprocess(q)}
    out = []
    for _ in range(n * 15):
        t = q
        for f in rng.choice(TRAIN_CHAINS):
            t = f(t, rng)
        t = re.sub(r"\s+", " ", t).strip()
        key = preprocess(t)
        if t and key not in seen:
            seen.add(key)
            out.append(t)
        if len(out) == n:
            break
    return out


def augment_all(kb, n=N_AUG, seed=SEED):
    return {r.faq_id: augment_question(r.question, n, seed + i) for i, r in enumerate(kb.itertuples())}

# ===== Retriever: TF-IDF / Embedding (FAISS) / Hybrid =====
try:
    import faiss
except Exception:
    faiss = None

_EMB = {"model": None, "ok": None, "cache": {}}


def emb_available():
    if _EMB["ok"] is None:
        if not USE_EMBEDDING:
            _EMB["ok"] = False
        else:
            try:
                from sentence_transformers import SentenceTransformer
                _EMB["model"] = SentenceTransformer(EMB_MODEL)
                _EMB["ok"] = True
            except Exception as e:
                print("Embedding tidak tersedia:", e)
                _EMB["ok"] = False
    return _EMB["ok"]


def embed(texts):
    need = [t for t in dict.fromkeys(texts) if t not in _EMB["cache"]]
    if need:
        vecs = _EMB["model"].encode(need, normalize_embeddings=True, show_progress_bar=False)
        for t, v in zip(need, vecs):
            _EMB["cache"][t] = v
    return np.vstack([_EMB["cache"][t] for t in texts]).astype("float32")


class Index:
    def __init__(self, kind="tfidf", ngram=(3, 5), alpha=0.5):
        self.kind, self.ngram, self.alpha = kind, tuple(ngram), alpha

    def fit(self, texts, ids):
        self.ids = list(ids)
        self.n = len(self.ids)
        if self.kind in ("tfidf", "hybrid"):
            self.vec = TfidfVectorizer(analyzer="char_wb", ngram_range=self.ngram, sublinear_tf=True)
            self.X = self.vec.fit_transform([preprocess(t) for t in texts])
        if self.kind in ("emb", "hybrid"):
            if not emb_available():
                raise RuntimeError("Model embedding tidak tersedia.")
            self.E = embed([preprocess(t, light=True) for t in texts])
            if faiss is not None:
                self.fx = faiss.IndexFlatIP(self.E.shape[1])
                self.fx.add(self.E)
        return self

    def _emb_scores(self, queries):
        Q = embed([preprocess(q, light=True) for q in queries])
        if faiss is not None:
            D, I = self.fx.search(Q, self.n)
            S = np.zeros((len(queries), self.n), dtype="float32")
            for r in range(len(queries)):
                S[r, I[r]] = D[r]
            return S
        return Q @ self.E.T

    def score(self, queries):
        s1 = s2 = None
        if self.kind in ("tfidf", "hybrid"):
            s1 = cosine_similarity(self.vec.transform([preprocess(q) for q in queries]), self.X)
        if self.kind in ("emb", "hybrid"):
            s2 = self._emb_scores(queries)
        if self.kind == "tfidf":
            return s1
        if self.kind == "emb":
            return s2
        return self.alpha * s1 + (1 - self.alpha) * s2

    def rank(self, queries, k=3):
        S = self.score(queries)
        out = []
        for row in S:
            best = {}
            for s, i in zip(row, self.ids):
                if s > best.get(i, -1):
                    best[i] = float(s)
            out.append(sorted(best.items(), key=lambda x: -x[1])[:k])
        return out


def build_entries(kb, variasi=None, aug=None, use_meta=True):
    valid = set(kb.faq_id)
    texts, ids = [], []
    for r in kb.itertuples():
        texts += [r.question, r.question + " " + r.answer]
        ids += [r.faq_id] * 2
        if use_meta:
            for extra in (r.keywords, r.synonyms):
                if extra:
                    texts.append(extra)
                    ids.append(r.faq_id)
    for q, fid in (variasi or []):
        if fid in valid:
            texts.append(q)
            ids.append(fid)
    for fid, vs in (aug or {}).items():
        if fid in valid:
            for q in vs:
                texts.append(q)
                ids.append(fid)
    return texts, ids


# ===== Metrik =====
def evaluate(index, queries, gold, k=K_EVAL):
    ranks = index.rank(queries, k)
    hit1 = hitk = pk = mrr = 0.0
    preds = []
    for r, g in zip(ranks, gold):
        ids = [i for i, _ in r]
        preds.append(ids[0])
        hit1 += ids[0] == g
        hitk += g in ids
        pk += sum(i == g for i in ids) / k
        mrr += 1 / (ids.index(g) + 1) if g in ids else 0
    n = len(gold)
    return {
        "Hit@1": hit1 / n,
        f"Hit@{k}": hitk / n,
        f"Precision@{k}": pk / n,
        f"MRR@{k}": mrr / n,
        "F1-macro (top-1)": f1_score(gold, preds, average="macro", zero_division=0),
    }


def tune_threshold(index, in_queries, ood_queries):
    """Cari ambang skor yang memisahkan pertanyaan FAQ dari pertanyaan out-of-scope."""
    s_in = np.array([r[0][1] for r in index.rank(in_queries, 1)])
    s_out = np.array([r[0][1] for r in index.rank(ood_queries, 1)])
    cands = np.linspace(min(s_in.min(), s_out.min()), max(s_in.max(), s_out.max()), 80)
    acc = [((s_in >= c).mean() + (s_out < c).mean()) / 2 for c in cands]
    best = [c for c, a in zip(cands, acc) if a == max(acc)]
    return float(np.median(best)), float(max(acc))

# ===== Generasi jawaban (Gemini, API proprietary) =====
def extractive_answer(hits):
    return hits[0]["answer"]


FEWSHOT = """Contoh gaya jawaban (hanya untuk gaya, jangan dipakai sebagai fakta):
Konteks: [1] Pertanyaan: Berapa harga paket Contoh? Jawaban: Paket Contoh Rp10.000 per bulan.
Pertanyaan pelanggan: paket contoh brp kak
Jawaban: Halo kak! Paket Contoh harganya Rp10.000 per bulan ya.

Konteks: [1] Pertanyaan: Berapa harga paket Contoh? Jawaban: Paket Contoh Rp10.000 per bulan.
Pertanyaan pelanggan: ada promo gak min
Jawaban: Maaf kak, informasi promo belum tersedia di data kami. Silakan hubungi owner ya."""


def build_prompt(question, hits):
    ctx = "\n\n".join(f"[{n + 1}] Pertanyaan: {h['question']}\nJawaban: {h['answer']}" for n, h in enumerate(hits))
    return (
        "Kamu adalah asisten layanan pelanggan jasa hosting YusufTech. "
        "Jawab HANYA berdasarkan konteks. Jangan mengarang harga, fitur, atau kebijakan. "
        "Jika konteks tidak memuat jawabannya, katakan belum tahu dan sarankan menghubungi owner. "
        "Gunakan bahasa Indonesia yang ramah, singkat, dan sapaan 'kak'.\n\n"
        f"{FEWSHOT}\n\nKonteks:\n{ctx}\n\nPertanyaan pelanggan: {question}\nJawaban:"
    )


def generate_answer(question, hits):
    key = os.environ.get("GEMINI_API_KEY")
    if not key:
        return extractive_answer(hits)
    try:
        from google import genai
        from google.genai import types
        client = genai.Client(api_key=key)
        r = client.models.generate_content(
            model=GEMINI_MODEL,
            contents=build_prompt(question, hits),
            config=types.GenerateContentConfig(temperature=0.2),
        )
        text = (r.text or "").strip()
        return text if text else extractive_answer(hits)
    except Exception:
        return extractive_answer(hits)   # cadangan jika API gagal, lambat, atau kuota habis


# ===== Chatbot =====
class FAQBot:
    def __init__(self, kb, variasi, oos_pairs, cfg, use_aug, threshold, alerts=None, oos_min=OOS_MIN, seed=SEED):
        self.kb = kb.copy().reset_index(drop=True)
        self.variasi = list(variasi)        # [(pertanyaan, faq_id)]
        self.oos_pairs = list(oos_pairs)    # [(pertanyaan, label)]
        self.cfg, self.use_aug, self.threshold = dict(cfg), use_aug, threshold
        self.alerts = alerts or dict(ALERT_DEFAULT)
        self.oos_min, self.seed = oos_min, seed
        self.aug, self.unanswered, self.extra = {}, [], []
        if use_aug:
            self.aug = augment_all(self.kb, N_AUG, seed)
        self.rebuild()

    def rebuild(self):
        texts, ids = build_entries(self.kb, self.variasi, self.aug)
        self.index = Index(**self.cfg).fit(texts, ids)
        self.oos = None
        if self.oos_pairs:
            self.oos = Index(**self.cfg).fit([q for q, _ in self.oos_pairs], [l for _, l in self.oos_pairs])
        self._by_id = self.kb.set_index("faq_id", drop=False).to_dict("index")

    def retrieve(self, question, k=K_CONTEXT):
        ranked = self.index.rank([question], k)[0]
        return [{"id": i, "score": float(s), "question": self._by_id[i]["question"],
                 "answer": self._by_id[i]["answer"], "topic": self._by_id[i]["topic"]} for i, s in ranked]

    def decide(self, question, k=K_CONTEXT):
        q = validate_question(question)
        kind, reply = classify_greeting_or_closing(q)
        if kind:
            return {"status": kind, "reply": reply, "score": 1.0, "hits": []}
        hits = self.retrieve(q, k)
        top = hits[0]["score"]
        o_label, o_score = None, 0.0
        if self.oos is not None:
            o_label, o_score = self.oos.rank([q], 1)[0][0]
            o_label = str(o_label).strip().upper()
        if top >= self.threshold and top >= o_score:
            return {"status": "ANSWERED", "score": top, "hits": hits}
        if o_label and o_score >= self.oos_min:
            label = o_label
        else:
            label = "OUT_OF_CONTEXT" if top < 0.5 * self.threshold else "OWNER_HANDOFF"
        if label not in self.alerts:
            label = "OWNER_HANDOFF"
        return {"status": label, "score": top, "hits": hits}

    def ask(self, question, k=K_CONTEXT, use_llm=True):
        d = self.decide(question, k)
        st, hits = d["status"], d["hits"]
        sources = [
            {
                "faq_id": hit["id"],
                "score": round(hit["score"], 4),
                "question": hit["question"],
                "topic": hit["topic"],
            }
            for hit in hits
        ]
        if st in ("SAPAAN", "PENUTUP"):
            return {"status": st, "answer": d.get("reply") or SAPAAN_REPLY, "matched": False, "score": 1.0, "faq_id": None, "sources": []}
        if st == "ANSWERED":
            has_url = bool(re.search(r"https?://", hits[0]["answer"]))
            ans = generate_answer(question, hits) if use_llm and not has_url else extractive_answer(hits)
            return {"status": st, "answer": ans, "matched": True, "score": round(d["score"], 4),
                    "faq_id": hits[0]["id"], "sources": sources}
        self.unanswered.append({"question": question.strip(), "status": st})
        del self.unanswered[:-500]
        answer = self.alerts.get(st, self.alerts["OWNER_HANDOFF"])
        response = {
            "status": st,
            "answer": answer,
            "matched": False,
            "score": round(d["score"], 4),
            "faq_id": None,
            "sources": sources,
        }
        whatsapp_link = re.search(r"https?://wa\.me/\d+", answer)
        if st == "OWNER_HANDOFF" and whatsapp_link:
            response["owner_whatsapp_link"] = whatsapp_link.group(0)
        return response

    # --- Tambah FAQ tanpa training ulang: cukup bangun ulang indeks ---
    def add_faq(self, question, answer, topic="", variations=None, keywords="", synonyms="", related_faq="", rebuild=True):
        nums = [int(re.sub(r"\D", "", i) or 0) for i in self.kb.faq_id]
        fid = f"FAQ-{max(nums + [0]) + 1:02d}"
        row = {
            "faq_id": fid,
            "question": question.strip(),
            "answer": answer.strip(),
            "topic": topic.strip(),
            "keywords": str(keywords or "").strip(),
            "synonyms": str(synonyms or "").strip(),
            "related_faq": str(related_faq or "").strip(),
        }
        self.kb = pd.concat([self.kb, pd.DataFrame([row])], ignore_index=True)
        clean_variations = [str(v).strip() for v in (variations or []) if str(v).strip()]
        for v in clean_variations:
            self.variasi.append((v, fid))
        if self.use_aug:
            self.aug[fid] = augment_question(question, N_AUG, self.seed + len(self.kb))
        self.extra.append({
            "faq_id": fid,
            "question": row["question"],
            "answer": row["answer"],
            "topic": row["topic"],
            "keywords": row["keywords"],
            "synonyms": row["synonyms"],
            "related_faq": row["related_faq"],
            "variations": clean_variations,
        })
        if rebuild:
            self.rebuild()
        return fid

    def list_faqs(self):
        var_by_id = {}
        for q, fid in self.variasi:
            var_by_id.setdefault(fid, []).append(q)
        items = []
        for _, row in self.kb.iterrows():
            fid = str(row.get("faq_id", ""))
            items.append({
                "faq_id": fid,
                "topic": str(row.get("topic", "") or ""),
                "question": str(row.get("question", "") or ""),
                "answer": str(row.get("answer", "") or ""),
                "keywords": str(row.get("keywords", "") or ""),
                "synonyms": str(row.get("synonyms", "") or ""),
                "related_faq": str(row.get("related_faq", "") or ""),
                "variations": var_by_id.get(fid, []),
                "is_custom": any(e.get("faq_id") == fid for e in self.extra),
            })
        return items

    def save_extra(self, path=EXTRA_FAQ_PATH):
        with open(path, "w", encoding="utf-8") as f:
            json.dump(self.extra, f, ensure_ascii=False, indent=2)
        return path

    def load_extra(self, path=EXTRA_FAQ_PATH):
        if not os.path.exists(path):
            return 0
        with open(path, encoding="utf-8") as f:
            items = json.load(f)
        for it in items:
            self.add_faq(
                it["question"],
                it["answer"],
                it.get("topic", ""),
                it.get("variations"),
                keywords=it.get("keywords", ""),
                synonyms=it.get("synonyms", ""),
                related_faq=it.get("related_faq", ""),
                rebuild=False,
            )
        if items:
            self.rebuild()
        return len(items)


def load_bot(path=DATA_PATH, config_path=CONFIG_PATH, include_test=True):
    """Dipakai API. include_test=True: seluruh data DS (train+test) masuk indeks untuk produksi."""
    d = load_data(path)
    set_slang(d["slang"])
    cfg = {"index_cfg": {"kind": "hybrid", "ngram": (3, 5), "alpha": 0.5}, "use_aug": True,
           "threshold": 0.35, "threshold_tfidf": 0.30, "oos_min": OOS_MIN}
    if os.path.exists(config_path):
        with open(config_path, encoding="utf-8") as f:
            cfg.update(json.load(f))
    ic = dict(cfg["index_cfg"])
    ic["ngram"] = tuple(ic.get("ngram", (3, 5)))
    thr = cfg["threshold"]
    if ic["kind"] in ("emb", "hybrid") and not emb_available():
        if USE_EMBEDDING:
            print("Embedding tidak tersedia, memakai TF-IDF saja.")
        ic = {"kind": "tfidf", "ngram": ic["ngram"]}
        thr = cfg.get("threshold_tfidf", thr)
    ok = lambda s: s == "train" or include_test
    var, oos = d["var"], d["oos"]
    train = [(q, f) for q, f, s in zip(var.question, var.faq_id, var.split) if ok(s)]
    oos_pairs = [(q, l.strip().upper()) for q, l, s in zip(oos.question, oos.label, oos.split) if ok(s)]
    bot = FAQBot(d["kb"], train, oos_pairs, ic, cfg["use_aug"], thr, d["alerts"], cfg["oos_min"])
    bot.load_extra()
    return bot
