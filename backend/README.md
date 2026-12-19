# Backend (Express) - Fullstack

## Database Supabase

Salin `.env.example` menjadi `.env`, lalu isi password database pada `DATABASE_URL`.
Encode karakter khusus password untuk URL. Backend memakai TLS dan memverifikasi CA
dari `backend/prod-ca-2021.crt`; untuk lokasi lain, atur `PGSSLROOTCERT`.
Jangan commit atau kirim `.env`; file tersebut diabaikan Git. Saat backend
pertama kali dijalankan, skema tabel yang belum ada dibuat dan kolom chatbot
yang diperlukan ditambahkan.

## Login admin

Untuk satu admin, simpan `ADMIN_EMAIL`, `ADMIN_PASSWORD`, dan `AUTH_SECRET`
di `backend/.env`; akun tidak perlu disimpan di database. Gunakan password unik
dan `AUTH_SECRET` acak yang panjang. `AUTH_SECRET` harus tetap sama setelah backend
dimulai ulang agar sesi login tetap valid. Saat deploy, isi ketiganya pada pengaturan
Environment Variables/Secrets di penyedia hosting, bukan di frontend atau Git.
Setelah mengubah nilainya, mulai ulang backend.

## Email transaksi dan pengingat

Isi konfigurasi SMTP di `backend/.env` (atau Environment Variables/Secrets pada
hosting backend):

- `SMTP_HOST`: hostname SMTP dari provider, tanpa `https://` dan tanpa path.
- `SMTP_PORT`: port provider, umumnya `465` untuk TLS atau `587` untuk STARTTLS.
- `SMTP_SECURE`: opsional; kosongkan agar port `465` otomatis memakai TLS dan port
  lain memakai STARTTLS. Isi `true`/`false` hanya bila provider meminta pengaturan khusus.
- `SMTP_USER`: username SMTP, umumnya alamat email penuh.
- `SMTP_PASS`: password SMTP atau app password dari provider email.
- `SMTP_FROM`: opsional, alamat pengirim yang sudah diizinkan provider; default ke `SMTP_USER`.

Contoh format tersedia di `.env.example`. Jangan kirim isi `.env` lewat chat atau
commit ke Git. Setelah mengisi konfigurasi, mulai ulang backend. Pembayaran yang
sudah berhasil tetap bisa mengirim ulang invoice dan informasi pesanan dari portal
customer jika pengiriman pertamanya gagal.

## Produk admin

Produk hosting dan domain disimpan pada tabel `packages` dengan jenis produk.
Endpoint berikut memerlukan login admin:

- `GET /api/v1/products` — membaca produk.
- `POST /api/v1/products` — menambahkan `{ "name": "...", "type": "hosting|domain", "priceStart": 35000, "duration": "1 Bulan|12 Bulan", "priceNext": 40000, "description": "..." }`.
- `PUT /api/v1/products/:id` — mengubah produk.
- `DELETE /api/v1/products/:id` — menghapus produk yang belum dipakai pelanggan atau invoice.
- `GET /api/v1/packages` — hanya mengembalikan produk hosting untuk pilihan paket pelanggan.

## Chatbot RAG API

Kontrak request/response untuk integrasi Frontend, backend Express, dan layanan AI FastAPI tersedia di [Kontrak API Chatbot pada README AI Engineer](../ai-engineer/README.md#kontrak-api-chatbot).

Secara default backend memakai RAG JavaScript dari `../ai-engineer/rag.js` untuk chat web maupun WhatsApp, jadi layanan Python tidak perlu dijalankan. Jika `RAG_CHATBOT_URL` diatur, backend akan meneruskan pertanyaan ke layanan FastAPI di URL tersebut.

```powershell
# Jalankan backend dari folder backend
cd backend
npm install
npm run dev
```

Untuk memakai layanan Python secara opsional, jalankan Uvicorn di `ai-engineer\chatbot-service` pada port `8001`, lalu isi `RAG_CHATBOT_URL=http://127.0.0.1:8001/api/v1/chat` di `backend/.env` dan mulai ulang backend.

Server berjalan di `http://localhost:34903` (ubah dengan `PORT`). Origin frontend yang diizinkan secara default adalah `http://localhost:5173` dan `http://127.0.0.1:5173`; atur `CORS_ORIGIN` sebagai daftar origin dipisahkan koma jika berbeda.

Endpoint:

- `GET /health`
- `GET /api/v1/chatbot/history`
- `POST /api/v1/chatbot/messages` dengan body `{ "message": "..." }`

Riwayat percakapan tersimpan melalui adapter database backend. Jalankan `npm test` untuk menguji kontrak chatbot, WAHA, dan pembayaran.

Layanan Python memakai TF-IDF dan jawaban ekstraktif; jangan mengeksposnya langsung ke internet. Penambahan FAQ melalui endpoint admin memerlukan layanan Python serta `ADMIN_API_KEY` yang sama pada backend dan Python.

## Pembayaran Midtrans Snap

Backend memakai `midtrans-client`. Untuk uji Sandbox, isi **Server Key Sandbox** dari Midtrans MAP pada environment backend; jangan pernah menaruh Server Key di frontend, variabel `VITE_*`, Git, atau chat:

```powershell
# Dari folder backend. Ambil nilai Server Key Sandbox dari Midtrans MAP > Settings > Access Keys.
$env:MIDTRANS_SERVER_KEY = 'SB-Mid-server-...'
$env:MIDTRANS_IS_PRODUCTION = 'false'
$env:FRONTEND_URL = 'http://localhost:5173'
npm run dev
```

Atau buat `backend/.env` dari `backend/.env.example`, lalu isi Server Key Sandbox. File `.env` otomatis dibaca saat backend mulai dan tidak dicatat Git.

Server Key Production hanya dipakai setelah uji dan persetujuan operasional: set `MIDTRANS_IS_PRODUCTION=true` **dan** `MIDTRANS_LIVE_CONFIRMED=true`, ganti `MIDTRANS_SERVER_KEY` dengan key Production, dan set `FRONTEND_URL` ke alamat website HTTPS. Default-nya Sandbox walaupun hanya salah satu flag live yang aktif. Metode yang muncul di halaman Snap mengikuti metode yang sudah diaktifkan di akun Midtrans.

Endpoint:

- `GET /api/v1/catalog` — katalog produk dari database untuk checkout.
- `POST /api/v1/payments` — body memuat `name`, `email`, `accountMode`, `password`, `packageId`, dan `domainName`; harga selalu dibaca dari database.
- `GET /api/v1/payments/:orderId/status` — memverifikasi status langsung di Midtrans. Checkout harus mengirim `X-Checkout-Secret`.
- `POST /api/v1/payments/notification` — webhook untuk checkout baru dan invoice perpanjangan; daftarkan URL backend publik HTTPS ini di pengaturan Payment Notification URL Midtrans.
- `POST /api/v1/customer/login` dan `GET /api/v1/customer/account` — login customer dan invoice miliknya.
- `POST /api/v1/customer/activation/request` dan `/api/v1/customer/activation/verify` — aktivasi akun customer lama melalui kode email satu kali.

Customer lama yang belum mempunyai password dapat meminta kode aktivasi ke email yang tercatat di database, lalu membuat password baru. Kode berlaku 10 menit, dibatasi lima percobaan, dan permintaan ulang memiliki jeda satu menit. Fitur ini memerlukan `AUTH_SECRET` tetap dan konfigurasi SMTP (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`). Gunakan detail SMTP dari provider email UMKM; port 465 memakai TLS, sedangkan 587 memakai STARTTLS. Jangan isi `SMTP_HOST` dengan `localhost`.

Pesanan, akun customer, invoice awal, invoice perpanjangan, layanan, serta item invoice disimpan secara idempoten setelah pembayaran terverifikasi. Password customer di-hash dengan scrypt; browser memperoleh sesi customer setelah status Midtrans sukses. Pengingat dan invoice perpanjangan menjadi dasar masa tenggang serta suspend/unsuspend layanan hosting.

Untuk percobaan ini, `SUSPEND_DRY_RUN=true` membuat suspend/unsuspend hanya simulasi. Aksi WHM baru bisa berjalan jika `SUSPEND_DRY_RUN=false` **dan** `WHM_LIVE_CONFIRMED=true`. Provisioning akun cPanel nyata belum diaktifkan; email menjelaskan bahwa akun masih simulasi dan tidak mengirim password cPanel. Registrasi domain juga masih manual karena belum ada registrar yang dikonfigurasi.

Migrasi menambah tabel `customer_auth`, `customer_orders`, dan `customer_activations`, serta kolom layanan yang dibutuhkan. Migrasi dijalankan saat backend mulai; jangan gunakan konfigurasi pembayaran production sebelum uji Sandbox dan tinjauan operasional selesai.

## Menghubungkan WhatsApp melalui WAHA

Backend menerima webhook WAHA dan mengirim balasan melalui WAHA REST API. Jalankan backend dan konfigurasi environment berikut:

```powershell
$env:WHATSAPP_PROVIDER = 'waha'
$env:WAHA_BASE_URL = 'http://127.0.0.1:3001'
$env:WAHA_SESSION = 'YusufTech_Cloud'
$env:WAHA_API_KEY = 'api-key-waha'
$env:WAHA_WEBHOOK_SECRET = 'rahasia-webhook'
npm run dev
```

Daftarkan salah satu URL webhook publik di WAHA:

- `https://domain-backend/webhooks/whatsapp`
- `https://domain-backend/api/v1/whatsapp/webhook`

`WAHA_BASE_URL` harus mengarah ke port WAHA yang dipublikasikan di host. `WAHA_API_KEY` dipakai untuk mengirim pesan. Isi `WAHA_WEBHOOK_SECRET` dan set secret/header yang sama di WAHA agar webhook memvalidasi secret atau HMAC.

## Mengelola FAQ dari halaman admin

Admin dapat melihat FAQ di menu **Kelola FAQ**. Penambahan FAQ memerlukan layanan Python agar indeks RAG diperbarui; tanpa `RAG_CHATBOT_URL`, FAQ statis tetap dapat dilihat dan chatbot tetap berjalan memakai RAG JavaScript.

Untuk mengaktifkan endpoint admin:

```powershell
$env:ADMIN_API_KEY = 'buat-admin-api-key-tersendiri'
$env:RAG_CHATBOT_URL = 'http://127.0.0.1:8001/api/v1/chat'
```

Layanan Python harus dijalankan dengan nilai `ADMIN_API_KEY` yang sama:

```powershell
$env:ADMIN_API_KEY = 'buat-admin-api-key-tersendiri'
python -m uvicorn main:app --host 127.0.0.1 --port 8001
```

Untuk setiap pesan masuk, backend menandainya dibaca lalu menunggu 1 detik sebelum memproses jawaban. Status mengetik WAHA ditampilkan sesuai panjang jawaban: sekitar 1 detik ditambah 1 detik per 25 karakter, maksimal 20 detik.

Untuk pesan masuk, backend mengambil chat ID customer secara otomatis dari payload webhook dan membalas ke chat pengirim. Tidak perlu mengisi chat ID customer secara manual.
