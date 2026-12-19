# YusufTech Cloud — Frontend

Frontend aplikasi **YusufTech Cloud** (manajemen invoice, pengingat email, suspend/unsuspend cPanel, chatbot WhatsApp, prediksi risiko telat bayar).
Dibangun dari desain Figma: https://www.figma.com/design/bNY4k4G1Bck9LWeppJjFbu

**Stack:** React (JavaScript) · Vite · MUI (Material UI) · Axios · React Router · Recharts

## Menjalankan
Jalankan backend dan frontend di terminal terpisah dari root repository:

```powershell
cd backend
npm install
npm run dev
```

```powershell
cd frontend
npm install
Copy-Item .env.example .env
npm run dev              # http://localhost:5173
npm run build            # hasil di dist/
```

## Mode mock vs backend asli
| `.env` | Perilaku |
|---|---|
| `VITE_USE_MOCK=false` (default) | Fitur admin, chatbot, dan FAQ memakai backend Express dan database. |
| `VITE_USE_MOCK=true` | Fitur admin, chatbot, dan FAQ memakai adapter tiruan (`src/api/mock.js`) di localStorage. Pembayaran publik tetap menghubungi backend. |
| `VITE_USE_MOCK=false` + `VITE_API_URL=https://cloud-api.yusufghazali.com` | Request dikirim ke backend Express sungguhan. |

Mode backend sungguhan memerlukan login admin untuk fitur chatbot dan FAQ. Jalankan backend di folder `../backend`.

### Tampilan pelanggan
Halaman publik pelanggan tersedia di `/customer`, dengan checkout Midtrans di `/pembayaran`. Payment API memerlukan `MIDTRANS_SERVER_KEY` di backend dan memakai Sandbox secara default.

### Chatbot FAQ berbasis RAG
Endpoint `/api/v1/chatbot/messages` memakai retriever BM25 dan jawaban ekstraktif di `../ai-engineer/rag.js`. Basis pengetahuan dibangun dari workbook di `../data-science/`; hanya variasi pertanyaan split `train` yang diindeks. Model juga menangani sapaan, pertanyaan di luar konteks, dan eskalasi ke tautan WhatsApp Owner.

Chatbot berjalan melalui backend Express saat `VITE_USE_MOCK=false`; dalam mode mock, jawaban chatbot disediakan adapter tiruan. Gemini dan dense retrieval opsional dari notebook belum diaktifkan. Jangan menyimpan API key model di frontend.

## Kontrak API

Spesifikasi request/response chatbot lintas Frontend, Express, dan layanan AI tersedia di [Kontrak API Chatbot pada README AI Engineer](../ai-engineer/README.md#kontrak-api-chatbot). Dokumen itu mengikuti implementasi saat ini; persetujuan tim tetap perlu dikonfirmasi sebelum dianggap sign-off.
Respons sukses `{ "status": "success", "data": ... }`; gagal `{ "status": "fail", "message": "...", "errors": { "field": "pesan" } }`.

| Method | URL | Keterangan |
|---|---|---|
| GET | `/api/v1/dashboard/summary` | total tagihan/terbayar/menunggak/aktif + `monthly[{month,paid,overdue}]` (juta Rp) |
| GET/POST | `/api/v1/customers` | `{name,email,packageId,hostingAccount}` |
| GET | `/api/v1/packages` | Daftar paket hosting untuk pelanggan |
| GET/POST | `/api/v1/products` | Daftar dan tambah produk `{name,type,priceStart,duration,priceNext,description}` |
| PUT/DELETE | `/api/v1/products/:id` | Edit atau hapus produk yang tidak dipakai pelanggan/invoice |
| GET/POST | `/api/v1/invoices` | query `?status=pending\|overdue\|paid`; POST `{customerId,packageId,amount,dueDate,email}` |
| PATCH | `/api/v1/invoices/:id/pay` | tandai lunas |
| GET | `/api/v1/reminders` | pengingat email |
| POST | `/api/v1/reminders/:id/send` | kirim manual |
| GET | `/api/v1/suspend-logs` | log cPanel API |
| GET/PUT | `/api/v1/settings` | `{cpanel,smtp,whatsapp,theme,suspend}` |
| GET | `/api/v1/chatbot/history` | riwayat percakapan |
| POST | `/api/v1/chatbot/messages` | `{message}` → `{user, bot:{text,intent,confidence,source,topics,mode,ownerWhatsappLink}}` |
| GET/POST | `/api/v1/chatbot/faqs` | daftar FAQ dan penambahan FAQ (layanan Python opsional) |
| GET | `/api/v1/predictions` | Data Science: `[{customerId,name,riskScore,level,reason}]` |

## Deploy (Netlify / Cloudflare Pages)
Build command `npm run build`, publish directory `dist`. `public/_redirects` sudah ada untuk SPA routing. URL default `VITE_API_URL` dan `VITE_CHATBOT_API_URL` adalah `https://cloud-api.yusufghazali.com`. Atur `VITE_USE_MOCK=false` agar request dikirim ke backend sungguhan.

## Struktur
```
src/api/        client.js (Axios), services.js (daftar endpoint), mock.js (backend tiruan)
src/components/ Layout, Toast, ThemeModeProvider, ui.jsx (Card, Modal, Badge, Table, Tabs, Alert, ...)
src/theme.js    Theme MUI (palet light/dark + override komponen); warna utama dari Pengaturan
src/pages/      Dashboard, Invoice, Pelanggan, Pengingat, Chatbot, Kelola FAQ, Prediksi, Pengaturan
src/hooks/      useAsync (loading/error/data)
```

Jalankan pengujian retriever dari folder `../ai-engineer` dan pengujian API dari folder `../backend` dengan `npm test`.
