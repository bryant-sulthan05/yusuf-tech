# AI Engineer — Chatbot FAQ YusufTech

## Masalah dan tujuan

Pelanggan layanan hosting perlu mendapat jawaban cepat untuk pertanyaan berulang tentang harga, domain, panel, dan penggunaan layanan. Chatbot ini mencari FAQ yang paling sesuai, mengembalikan jawaban dari knowledge base, dan mengalihkan pertanyaan yang di luar cakupan atau memerlukan keputusan pemilik usaha ke WhatsApp Owner.

## Sumber data

Sumber FAQ adalah workbook internal yang disediakan tim Data Science. Workbook memuat knowledge base, variasi pertanyaan dengan label `train`/`test`, contoh pertanyaan di luar konteks, alert, dan kamus slang.

Ada dua salinan workbook yang digunakan proyek:

- `../data-science/Dataset_RAG_FAQ_revisi_terbaru.xlsx` menjadi sumber `ragData.js` untuk retriever JavaScript yang dipakai backend website secara default. Workbook ini tercatat berisi 18 FAQ, 271 variasi train, 88 variasi test, serta 18 contoh alert test (5 `ALERT-01` di luar konteks dan 13 `ALERT-02` handoff ke Owner).
- `chatbot-service/Dataset_RAG_FAQ_revisi_terbaru.xlsx` digunakan layanan Python dan skrip evaluasi konfigurasi TF-IDF. Salinan ini berisi 19 FAQ, 290 variasi train, dan 88 variasi test.

Kedua salinan belum selaras. Angka evaluasi Python di bawah hanya berlaku untuk workbook di `chatbot-service`. Asal pengumpulan data FAQ dan izin penggunaannya belum dijelaskan lebih lanjut di repository; lengkapi keterangan ini bersama tim Data Science sebelum publikasi.

Tidak ada dataset eksternal yang digunakan oleh retriever. Dependensi utama yang tercatat ada di `chatbot-service/requirements.txt` (FastAPI, scikit-learn, pandas, Sastrawi, dan pustaka pendukung); layanan generatif menggunakan Gemini API secara opsional.

## Model dan alur pemrosesan

Website secara default menggunakan retriever BM25 di `rag.js`/`ragEngine.js`. Ini adalah pencarian FAQ berbasis teks, bukan model klasifikasi yang dilatih dengan parameter neural. Sistem memilih FAQ berdasarkan skor kecocokan, lalu mengembalikan jawaban dari knowledge base secara ekstraktif. Subject guard, threshold confidence, dan routing alert menangani pertanyaan yang tidak cukup cocok atau perlu eskalasi.

Layanan Python di `chatbot-service/chatbot_core.py` menyediakan retriever TF-IDF karakter dan opsi hybrid dengan embedding. Jalur Python bersifat opsional; backend tetap menggunakan BM25 JavaScript jika `RAG_CHATBOT_URL` tidak diatur.

### Profil RAG hybrid untuk demo

Layanan Python dapat dijalankan sebagai RAG yang menggabungkan tiga komponen:

- **Embedding:** `paraphrase-multilingual-MiniLM-L12-v2` dari Sentence Transformers.
- **Vector index:** FAISS `IndexFlatIP` dengan embedding ternormalisasi.
- **Retriever:** skor gabungan TF-IDF karakter dan embedding, dengan `alpha: 0.5`.
- **Generation:** Gemini API menerima pertanyaan dan FAQ hasil retrieval sebagai konteks.

Profil ini dikonfigurasi terpisah di `chatbot-service/config_rag_hybrid.json`; `config_terbaik.json` tetap dipakai untuk konfigurasi TF-IDF pada tabel evaluasi di bawah. Threshold `0.35` pada profil hybrid adalah nilai awal, belum dikalibrasi dengan evaluasi khusus hybrid. Jika embedding atau FAISS tidak tersedia, kode dapat beralih ke retrieval TF-IDF; periksa log startup untuk memastikan embedding berhasil dimuat.

Pasang dependensi dan jalankan layanan Python dari folder `ai-engineer/chatbot-service`:

```powershell
python -m pip install -r requirements.txt
$env:CONFIG_PATH = (Resolve-Path .\config_rag_hybrid.json).Path
$env:GEMINI_API_KEY = 'isi-api-key-di-environment-lokal'
$env:GEMINI_MODEL = 'gemini-3.5-flash-lite'
python -m uvicorn main:app --host 127.0.0.1 --port 8001
```

Di terminal backend terpisah, atur `RAG_CHATBOT_URL=http://127.0.0.1:8001/api/v1/chat`, lalu mulai ulang backend. Dengan itu, chat website diteruskan ke RAG Python; tanpa konfigurasi tersebut, website tetap memakai BM25 JavaScript. Jangan simpan API key di frontend atau Git.

Sebelum pencarian, teks dinormalisasi melalui beberapa tahap:

1. Menghapus URL dan tanda baca, lalu mengubah teks menjadi huruf kecil.
2. Menormalkan slang dan beberapa bentuk typo berdasarkan kamus.
3. Menghapus sapaan/kata pengisi dan stopword yang tidak membantu pencarian.
4. Pada jalur Python, melakukan stemming Bahasa Indonesia dengan Sastrawi bila tersedia.

## Evaluasi konfigurasi retriever Python

Skrip `chatbot-service/evaluate_retrievers.py` membuat indeks dari knowledge base, variasi train, dan augmentasi yang sama. Variasi test hanya digunakan untuk evaluasi, bukan dimasukkan ke indeks. Metrik berikut mengukur retrieval FAQ, bukan kualitas jawaban Gemini.

| Konfigurasi                 |      Hit@1 |  Hit@3 | Precision@3 |      MRR@3 |   F1-macro |
| --------------------------- | ---------: | -----: | ----------: | ---------: | ---------: |
| TF-IDF karakter, n-gram 2–4 | **0.9545** | 1.0000 |      0.3333 | **0.9754** | **0.9421** |
| TF-IDF karakter, n-gram 3–5 |     0.9432 | 1.0000 |      0.3333 |     0.9697 |     0.9309 |

Konfigurasi n-gram 2–4 dipilih karena mendapat Hit@1, MRR@3, dan F1-macro tertinggi; Hit@3 kedua konfigurasi sama. Ini sejalan dengan `ngram: [2, 4]` di `chatbot-service/config_terbaik.json`. Nilai `alpha: 1.0` pada file konfigurasi membuat skor hybrid hanya memakai komponen TF-IDF.

Jalankan ulang evaluasi dari folder `ai-engineer/chatbot-service`:

```powershell
python evaluate_retrievers.py
```

Perbandingan ini membandingkan dua konfigurasi TF-IDF layanan Python. Ini bukan benchmark terhadap BM25 JavaScript yang berjalan di website. Notebook `../data-science/RAG_FAQ_Hosting.ipynb` berisi eksperimen versi dataset sebelumnya dan tidak menjadi sumber angka tabel ini.

## Evaluasi retriever BM25 JavaScript

Pada 88 pertanyaan FAQ test di `ragData.js`, BM25 memilih FAQ yang benar pada **87 pertanyaan**. Pada 18 pertanyaan alert, sistem merutekan **18 dengan label yang benar**: 5 `ALERT-01` untuk pertanyaan di luar konteks dan 13 `ALERT-02` untuk pertanyaan yang memerlukan handoff ke Owner. Angka ini dihitung dengan menjalankan `answerWithRag` pada pertanyaan test tersebut.

Variasi test tidak dimasukkan sebagai variasi train ke indeks. Namun, setelah normalisasi, **5 dari 88 pertanyaan test memiliki teks yang sama dengan keyword atau sinonim** yang juga masuk ke indeks dari metadata knowledge base. Jadi, evaluasi test belum sepenuhnya bebas tumpang tindih. Salah satu pertanyaan yang tumpang tindih—FAQ-18, “Saya bisa melakukan proses transaksi di mana ya?”—saat ini dirutekan sebagai `ALERT-01`; hasilnya 87/88, bukan 88/88.

Data FAQ dan pertanyaan disusun oleh tim, bukan berasal dari percakapan pelanggan nyata, sehingga hasil ini belum menunjukkan performa pada percakapan pelanggan sebenarnya. Evaluasi ini juga tidak mengukur kualitas jawaban Gemini. URL deployment API publik belum tersedia di repository.

## Fitur generatif dan guardrail

Layanan Python mempunyai opsi generasi jawaban Gemini. Model menerima pertanyaan beserta konteks FAQ yang ditemukan; instruksi prompt membatasi jawaban pada konteks dan menyediakan contoh few-shot. Pemanggilan generatif dilewati untuk jawaban yang memuat URL. Jika API key tidak tersedia atau permintaan gagal, layanan kembali ke jawaban ekstraktif.

Fitur Gemini tidak aktif pada backend website secara default; aktifkan dengan profil RAG hybrid di atas. SDK `google-genai` tercantum di `chatbot-service/requirements.txt`. `GEMINI_API_KEY` harus tersedia hanya pada environment layanan Python. Jangan menaruh API key di frontend atau Git.

Pertanyaan di luar cakupan menerima alert, sedangkan pertanyaan usaha yang membutuhkan konfirmasi diteruskan ke Owner. Dataset workbook layanan Python memuat 18 contoh alert train dan 18 alert test; regression test JavaScript juga memeriksa routing alert. Angka evaluasi retrieval di atas tidak mengukur kualitas penolakan maupun generasi Gemini.

## REST API dan integrasi backend

Kontrak request/response lintas Frontend, Express, dan layanan FastAPI dijelaskan pada bagian [Kontrak API Chatbot](#kontrak-api-chatbot) di README ini.

Layanan Python menggunakan FastAPI di `chatbot-service/main.py`. Endpoint utamanya:

| Method | Endpoint                 | Fungsi                                                                   |
| ------ | ------------------------ | ------------------------------------------------------------------------ |
| `GET`  | `/health`                | Status layanan dan jumlah FAQ                                            |
| `POST` | `/api/v1/chat`           | Memproses pertanyaan, body `{ "question": "..." }`                       |
| `GET`  | `/api/v1/faq`            | Membaca FAQ                                                              |
| `POST` | `/api/v1/faq`            | Menambah FAQ; dapat dilindungi `ADMIN_API_KEY`                           |
| `GET`  | `/api/v1/faq/unanswered` | Melihat pertanyaan yang belum terjawab; dapat dilindungi `ADMIN_API_KEY` |

Backend Express meneruskan permintaan ke layanan Python jika `RAG_CHATBOT_URL` diatur. Untuk menjalankan integrasi lokal, mulai layanan Python dengan Uvicorn di port 8001, lalu atur `RAG_CHATBOT_URL=http://127.0.0.1:8001/api/v1/chat` pada environment backend dan mulai ulang backend. Panduan integrasi dan WhatsApp WAHA ada di `../backend/README.md`.

FastAPI menyediakan dokumentasi interaktif otomatis pada `/docs` saat layanan berjalan. Repository ini mendokumentasikan cara menjalankan API secara lokal; URL deployment publik dan bukti bahwa API dapat diakses online belum tersedia. Karena itu, persyaratan serving online belum dapat dinyatakan selesai hanya dari kode yang ada.

## Kontrak API chatbot

**Status:** draf integrasi berdasarkan implementasi saat ini. Dokumen ini menjadi acuan bersama Frontend, Backend, dan AI Engineer; persetujuan tim tetap perlu dicatat sebelum dianggap sebagai kontrak yang telah disepakati.

### Batas integrasi

Browser berkomunikasi hanya dengan backend Express. Backend memakai retriever JavaScript secara default; jika `RAG_CHATBOT_URL` diatur, backend meneruskan pertanyaan ke layanan AI FastAPI. Frontend tidak memanggil Gemini atau FastAPI secara langsung.

```text
Frontend ── REST/JSON ──> Express (/api/v1/chatbot/*)
                              ├─ default: RAG JavaScript
                              └─ RAG_CHATBOT_URL: FastAPI (/api/v1/chat)
```

### Frontend ↔ Express: kirim pesan

`POST /api/v1/chatbot/messages` memerlukan bearer token admin dan `Content-Type: application/json`.

Request:

```json
{
  "message": "Berapa harga hosting per bulan?"
}
```

`message` wajib berupa string dengan 1–500 karakter setelah spasi luar dihapus. Respons sukses: HTTP `201 Created`.

```json
{
  "status": "success",
  "data": {
    "user": {
      "id": "MSG-a1b2c3d4",
      "role": "user",
      "text": "Berapa harga hosting per bulan?",
      "createdAt": "2026-12-20T10:00:00.000Z"
    },
    "bot": {
      "id": "MSG-e5f6a7b8",
      "role": "bot",
      "text": "Biaya langganan hosting adalah Rp35.000 per bulan.",
      "intent": "IN_SCOPE_FAQ",
      "confidence": 0.91,
      "source": "FAQ-01",
      "topics": [{ "id": "FAQ-01", "category": "Harga Hosting" }],
      "mode": "ekstraktif",
      "createdAt": "2026-12-20T10:00:00.000Z"
    }
  }
}
```

`bot.ownerWhatsappLink` dan `bot.ownerWhatsappNumber` hanya disertakan untuk `OWNER_HANDOFF`. `mode` menjelaskan jalur pemrosesan; nilainya dapat berbeda antara retriever JavaScript dan FastAPI. `GET /api/v1/chatbot/history` memakai bearer token admin dan mengembalikan HTTP `200` dengan bentuk `{ "status": "success", "data": [message, ...] }`.

Error Express memakai bentuk `{ "status": "fail", "message": "...", "errors": ... }`; `errors` opsional.

| HTTP | Arti |
|---|---|
| `401` | Token admin tidak ada/tidak valid |
| `422` | Pesan kosong atau lebih dari 500 karakter |
| `502` | Respons FastAPI tidak valid atau jawaban kosong |
| `503` | FastAPI tidak terjangkau, timeout, atau gagal memproses request |
| `500` | Kesalahan backend yang tidak tertangani |

### Express ↔ FastAPI: proses pertanyaan

Backend memanggil `RAG_CHATBOT_URL` dengan timeout 20 detik. Endpoint `POST /api/v1/chat` menerima:

```json
{
  "question": "Berapa harga hosting per bulan?"
}
```

`question` wajib berupa string dengan panjang 1–500 karakter. Endpoint ini untuk komunikasi server-ke-server; jangan panggil langsung dari browser atau expose tanpa pembatasan jaringan. Respons sukses adalah HTTP `200 OK`:

```json
{
  "status": "ANSWERED",
  "answer": "Biaya langganan hosting adalah Rp35.000 per bulan.",
  "matched": true,
  "score": 0.91,
  "faq_id": "FAQ-01",
  "sources": [
    {
      "faq_id": "FAQ-01",
      "score": 0.91,
      "question": "Berapa harga hosting perbulan?",
      "topic": "Harga Hosting"
    }
  ]
}
```

Status FastAPI yang didukung: `ANSWERED`, `SAPAAN`, `PENUTUP`, `OUT_OF_CONTEXT`, dan `OWNER_HANDOFF`. Respons handoff dapat menyertakan `owner_whatsapp_link`. `score` adalah skor retrieval, bukan probabilitas terkalibrasi.

| Status FastAPI | Intent Express |
|---|---|
| `ANSWERED` | `IN_SCOPE_FAQ` |
| `SAPAAN` | `GREETING` |
| `PENUTUP` | `CLOSING` |
| `OUT_OF_CONTEXT` | `OUT_OF_CONTEXT` |
| `OWNER_HANDOFF` | `OWNER_HANDOFF` |

FastAPI mengembalikan `422` untuk input tidak valid dan `500` untuk kesalahan pemrosesan. Backend meneruskan error `4xx`; upstream `5xx`/timeout menjadi `503`. Respons upstream yang tidak valid menjadi `502`.

### Menjalankan integrasi lokal

1. Jalankan FastAPI pada `http://127.0.0.1:8001`.
2. Atur `RAG_CHATBOT_URL=http://127.0.0.1:8001/api/v1/chat` pada environment backend Express, lalu mulai ulang backend.
3. Frontend tetap memanggil `POST /api/v1/chatbot/messages`; frontend tidak perlu mengetahui retriever yang digunakan Express.

FastAPI menyediakan dokumentasi interaktif di `/docs` dan skema OpenAPI di `/openapi.json` saat layanan berjalan.

## Pengujian

Jalankan regression test retriever JavaScript dari folder `ai-engineer`:

```powershell
npm test
```

Test mencakup retrieval FAQ dan routing alert pada split test yang menjadi sumber data JavaScript.

## Peta bukti proyek

| Bukti | Lokasi di repository | Yang dapat diperiksa |
|---|---|---|
| Masalah chatbot dan tujuan pengguna | README ini, bagian **Masalah dan tujuan** | Kebutuhan pelanggan hosting untuk memperoleh jawaban FAQ dan eskalasi ke Owner. |
| Data FAQ, variasi train/test, alert, dan slang | `../data-science/Dataset_RAG_FAQ_revisi_terbaru.xlsx` | Workbook yang menjadi sumber data retriever JavaScript. |
| Data yang dipakai evaluasi Python | `chatbot-service/Dataset_RAG_FAQ_revisi_terbaru.xlsx` | Salinan workbook untuk perbandingan TF-IDF; jumlah datanya berbeda dari workbook Data Science. |
| Preprocessing dan model runtime website | `ragEngine.js` | Normalisasi teks, koreksi typo, BM25, threshold, subject guard, dan routing alert. |
| Data runtime JavaScript | `ragData.js` | FAQ, contoh train/test, kamus slang, dan konfigurasi alert yang dibaca retriever website. |
| Retrievers, preprocessing, augmentasi, dan jawaban Gemini | `chatbot-service/chatbot_core.py` | Implementasi TF-IDF/hybrid, normalisasi, augmentasi, prompt few-shot, dan fallback ekstraktif. Gemini bersifat opsional. |
| Hasil evaluasi yang dirangkum di README | `chatbot-service/evaluate_retrievers.py` dan tabel di atas | Dua konfigurasi TF-IDF dievaluasi pada split test workbook Python. |
| Regression test FAQ dan alert | `rag.test.js` | Contoh pengujian retrieval serta pemeriksaan alert pada data test JavaScript. |
| REST API FastAPI | `chatbot-service/main.py` | Definisi endpoint `/health`, `/api/v1/chat`, dan endpoint FAQ. Swagger tersedia di `/docs` saat layanan berjalan. |
| Integrasi backend dan konfigurasi menjalankan lokal | `../backend/server.js`, `../backend/README.md` | Backend meneruskan chat ke FastAPI jika `RAG_CHATBOT_URL` dikonfigurasi; jika tidak, backend memakai RAG JavaScript. |
| Bukti akses online | Belum ada URL deployment yang tercatat | Kode dan panduan lokal tersedia, tetapi akses API publik belum dapat diverifikasi dari repository. |

Untuk demo, tunjukkan halaman chatbot aplikasi, respons untuk satu FAQ, satu pertanyaan di luar konteks, dan halaman `/docs` FastAPI bila layanan Python dijalankan. Screenshot atau tautan deployment belum disimpan di repository.
