# AI Engineer (RAG FAQ)

Backend chatbot memakai retriever JavaScript di `rag.js` / `ragEngine.js`. Data runtime di `ragData.js` dibuat dari workbook aktif `../data-science/Dataset_RAG_FAQ_revisi_terbaru.xlsx`.

Implementasi ini menggunakan BM25, 271 pertanyaan train, kamus normalisasi slang, koreksi typo, subject guard, threshold confidence yang dikalibrasi dari data train, serta routing `ALERT-01` dan `ALERT-02`. Jawaban FAQ diambil langsung dari knowledge base (ekstraktif), sehingga aplikasi tidak membutuhkan API key atau layanan generatif.

Runtime aplikasi tetap Node.js. Dependensi Python dalam ZIP, termasuk PySastrawi dan Gemini, tidak dijalankan oleh backend website.

Jalankan `npm test` dari folder ini untuk menguji retrieval termasuk seluruh 88 pertanyaan FAQ test dan 18 contoh alert test dari workbook.

## Perbandingan konfigurasi retriever Python

Evaluasi berikut dijalankan pada workbook aktif `chatbot-service/Dataset_RAG_FAQ_revisi_terbaru.xlsx`. Indeks dibangun dari 290 variasi `train` dan knowledge base; 88 variasi `test` hanya dipakai untuk evaluasi. Kedua konfigurasi memakai preprocessing, augmentasi, dan data yang sama. Metrik mengukur retrieval FAQ, bukan kualitas teks jawaban Gemini.

| Konfigurasi | Hit@1 | Hit@3 | Precision@3 | MRR@3 | F1-macro |
|---|---:|---:|---:|---:|---:|
| TF-IDF karakter, n-gram 2–4 | **0.9545** | 1.0000 | 0.3333 | **0.9754** | **0.9421** |
| TF-IDF karakter, n-gram 3–5 | 0.9432 | 1.0000 | 0.3333 | 0.9697 | 0.9309 |

Konfigurasi n-gram 2–4 dipilih karena mendapat Hit@1, MRR@3, dan F1-macro tertinggi, sementara Hit@3 kedua konfigurasi sama. Konfigurasi ini sejalan dengan `ngram: [2, 4]` di `chatbot-service/config_terbaik.json`; nilai `alpha: 1.0` membuat skor hybrid-nya setara dengan TF-IDF saja.

Jalankan ulang dari folder `ai-engineer/chatbot-service` dengan `python evaluate_retrievers.py`. Evaluasi ini membandingkan konfigurasi retriever Python. Backend website secara default tetap memakai BM25 JavaScript (`rag.js`), jadi angka pada tabel bukan hasil benchmark BM25 tersebut. Evaluasi menghindari kebocoran variasi test ke indeks; layanan Python untuk produksi tetap memuat data test secara default melalui `include_test=True`.
