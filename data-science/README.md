# Data Science

Folder ini menyimpan sumber dataset FAQ dan notebook evaluasi:

- `Dataset_RAG_FAQ_revisi_terbaru.xlsx`: dataset aktif yang dipakai runtime RAG di `../ai-engineer/ragData.js` (18 FAQ, variasi train/test, alert, dan kamus slang).
- `Dataset_RAG_FAQ_revisi.xlsx`: versi dataset sebelumnya.
- `RAG_FAQ_Hosting.ipynb`: notebook evaluasi yang dibuat untuk versi dataset sebelumnya.
- `Streamlit`: berisi aplikasi dashboard berbasis streamlit untuk melihat proyeksi, pertanyaan bisnis seperti "berapa pelanggan telat bayar?"
Jawaban FAQ runtime dihasilkan dari sheet `Knowledge_Base`; index retriever hanya memakai variasi train. Variasi test digunakan sebagai regression test dan tidak dimasukkan ke index.
