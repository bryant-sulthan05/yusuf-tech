// Adapter Axios tiruan untuk fitur selain chatbot; data disimpan di localStorage.
import { AxiosError } from 'axios';

const KEY = 'yt_mock_db_v1';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function seed() {
  const iso = (d) => d;
  return {
    seq: { invoice: 15, customer: 10, reminder: 4, product: 6 },
    summary: { billed: 4350000, paid: 3250000, overdue: 1100000, active: 12 },
    monthly: [
      { month: 'Jun', paid: 3.1, overdue: 0.4 }, { month: 'Jul', paid: 3.3, overdue: 0.3 },
      { month: 'Agu', paid: 3.0, overdue: 0.6 }, { month: 'Sep', paid: 3.5, overdue: 0.7 },
      { month: 'Okt', paid: 3.8, overdue: 0.5 }, { month: 'Nov', paid: 3.25, overdue: 1.1 },
    ],
    packages: [
      { id: 'PKG-1', name: 'Hosting Basic', price: 100000, type: 'hosting' }, { id: 'PKG-2', name: 'Hosting Pro', price: 150000, type: 'hosting' },
      { id: 'PKG-3', name: 'VPS Starter', price: 250000, type: 'hosting' }, { id: 'PKG-4', name: 'VPS Business', price: 450000, type: 'hosting' },
      { id: 'PKG-5', name: 'VPS Hybrid', price: 650000, type: 'hosting' },
      { id: 'PKG-6', name: 'Domain .com', price: 160000, type: 'domain' },
    ],
    customers: [
      { id: 'CUST-001', name: 'PT Maju Jaya', email: 'admin@majujaya.id', packageId: 'PKG-3', hostingAccount: 'cust001_host' },
      { id: 'CUST-002', name: 'CV Sinar Digital', email: 'kontak@sinardigital.id', packageId: 'PKG-1', hostingAccount: 'cust002_host' },
      { id: 'CUST-003', name: 'Warung Digital', email: 'halo@warungdigital.id', packageId: 'PKG-2', hostingAccount: 'cust003_host' },
      { id: 'CUST-004', name: 'PT Contoh', email: 'billing@contoh-pt.id', packageId: 'PKG-4', hostingAccount: 'cust004_host' },
      { id: 'CUST-005', name: 'Klinik Sehat', email: 'admin@kliniksehat.id', packageId: 'PKG-2', hostingAccount: 'cust005_host' },
      { id: 'CUST-006', name: 'Rina Studio', email: 'rina@studio.id', packageId: 'PKG-2', hostingAccount: 'cust006_host' },
      { id: 'CUST-008', name: 'Bengkel Jaya', email: 'info@bengkeljaya.id', packageId: 'PKG-1', hostingAccount: 'cust008_host' },
      { id: 'CUST-009', name: 'Toko Andi', email: 'andi@toko', packageId: 'PKG-1', hostingAccount: 'cust009_host' },
    ],
    invoices: [
      { id: 'INV-2026-014', customerId: 'CUST-002', amount: 100000, dueDate: iso('2026-11-18'), status: 'pending', createdAt: '2026-11-12T09:00:00' },
      { id: 'INV-2026-012', customerId: 'CUST-004', amount: 450000, dueDate: iso('2026-11-20'), status: 'pending', createdAt: '2026-11-10T09:00:00' },
      { id: 'INV-2026-011', customerId: 'CUST-009', amount: 100000, dueDate: iso('2026-11-10'), status: 'overdue', createdAt: '2026-11-03T09:00:00' },
      { id: 'INV-2026-010', customerId: 'CUST-001', amount: 250000, dueDate: iso('2026-11-05'), status: 'paid', createdAt: '2026-11-01T09:00:00' },
      { id: 'INV-2026-009', customerId: 'CUST-006', amount: 150000, dueDate: iso('2026-11-03'), status: 'paid', createdAt: '2026-10-30T09:00:00' },
      { id: 'INV-2026-008', customerId: 'CUST-002', amount: 100000, dueDate: iso('2026-11-01'), status: 'paid', createdAt: '2026-10-28T09:00:00' },
    ],
    reminders: [
      { id: 'REM-1', customerId: 'CUST-004', invoiceId: 'INV-2026-012', dueDate: '2026-11-20', amount: 450000, status: 'sent' },
      { id: 'REM-2', customerId: 'CUST-002', invoiceId: 'INV-2026-014', dueDate: '2026-11-18', amount: 100000, status: 'pending' },
      { id: 'REM-3', customerId: 'CUST-009', invoiceId: 'INV-2026-011', dueDate: '2026-11-10', amount: 100000, status: 'failed' },
    ],
    suspendLogs: [
      { id: 'LOG-1', at: '2026-11-16T08:00:00', account: 'cust009_host', action: 'suspend', result: 'success', note: 'Invoice INV-2026-011 lewat tenggat + masa tenggang' },
      { id: 'LOG-2', at: '2026-11-16T08:00:00', account: 'cust005_host', action: 'suspend', result: 'failed', note: 'Token API tidak valid. Status tidak diubah.' },
      { id: 'LOG-3', at: '2026-11-14T10:12:00', account: 'cust003_host', action: 'unsuspend', result: 'success', note: 'Pembayaran INV-2026-007 dikonfirmasi' },
      { id: 'LOG-4', at: '2026-11-16T08:01:00', account: 'cust008_host', action: 'suspend', result: 'processing', note: 'Menunggu respons API' },
    ],
    chatFaqs: [],
    settings: {
      cpanel: { host: 'https://server.yusuftech.id:2087', username: 'root', token: '' },
      smtp: { host: 'smtp.yusuftech.id', port: '465', encryption: 'SSL', username: 'noreply@yusuftech.id', password: '', from: 'billing@yusuftech.id' },
      whatsapp: { token: '' },
      theme: { accent: '#18181b' },
      suspend: { graceDays: 3, autoSuspend: true },
    },
    predictions: [
      { customerId: 'CUST-009', name: 'Toko Andi', riskScore: 82, level: 'high', reason: '3 dari 6 invoice terakhir terlambat; email tidak valid' },
      { customerId: 'CUST-005', name: 'Klinik Sehat', riskScore: 54, level: 'medium', reason: '2 dari 6 invoice terakhir terlambat' },
      { customerId: 'CUST-011', name: 'Kedai Kopi Rasa', riskScore: 12, level: 'low', reason: 'Selalu membayar sebelum jatuh tempo' },
    ],
  };
}

function load() {
  try { const r = localStorage.getItem(KEY); if (r) return JSON.parse(r); } catch { /* abaikan */ }
  const d = seed(); save(d); return d;
}
function save(d) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* abaikan */ } }

class HttpErr extends Error { constructor(status, message, errors) { super(message); this.status = status; this.errors = errors; } }
const pad = (n) => String(n).padStart(3, '0');

const routes = [];
const on = (m, p, h) => routes.push([m, new RegExp('^' + p + '$'), h]);
const V = '/api/v1';

function parseProduct(body) {
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const type = body?.type;
  const priceStart = Number(body?.priceStart ?? body?.price_start ?? body?.price);
  const duration = body?.duration || (type === 'domain' ? '12 Bulan' : '1 Bulan');
  const priceNextValue = body?.priceNext ?? body?.price_next;
  const priceNext = priceNextValue === '' || priceNextValue == null ? null : Number(priceNextValue);
  const description = typeof body?.description === 'string' ? body.description.trim() : '';
  const errors = {};
  if (!name) errors.name = 'Nama produk wajib diisi.';
  else if (name.length > 120) errors.name = 'Nama produk maksimal 120 karakter.';
  if (!['hosting', 'domain'].includes(type)) errors.type = 'Pilih jenis hosting atau domain.';
  if (!Number.isSafeInteger(priceStart) || priceStart <= 0) errors.priceStart = 'Harga awal harus berupa bilangan bulat lebih dari 0.';
  if (!['1 Bulan', '12 Bulan'].includes(duration)) errors.duration = 'Pilih durasi 1 Bulan atau 12 Bulan.';
  if (priceNext !== null && (!Number.isSafeInteger(priceNext) || priceNext <= 0)) errors.priceNext = 'Harga perpanjangan harus bilangan bulat lebih dari 0.';
  if (description.length > 1000) errors.description = 'Deskripsi maksimal 1000 karakter.';
  if (Object.keys(errors).length) throw new HttpErr(422, 'Data produk belum benar.', errors);
  return { name, type, price: priceStart, priceStart, duration, priceNext, description };
}

on('get', `${V}/dashboard/summary`, ({ db }) => ({ ...db.summary, monthly: db.monthly }));
on('get', `${V}/products`, ({ db }) => db.packages.map((product) => ({
  ...product,
  type: product.type || 'hosting',
  priceStart: Number(product.priceStart ?? product.price_start ?? product.price ?? 0),
  duration: product.duration || '',
  priceNext: product.priceNext ?? product.price_next ?? '',
  description: product.description || '',
})));
on('post', `${V}/products`, ({ db, body }) => {
  const product = parseProduct(body);
  const sequence = Number.isSafeInteger(db.seq.product) ? db.seq.product : 1;
  db.seq.product = sequence + 1;
  product.id = `PRD-MOCK-${sequence}`;
  db.packages.push(product);
  return product;
});
on('put', `${V}/products/([^/]+)`, ({ db, body, params }) => {
  const product = db.packages.find((item) => item.id === params[0]);
  if (!product) throw new HttpErr(404, 'Produk tidak ditemukan.');
  const updated = parseProduct(body);
  const referenced = db.customers.some((customer) => customer.packageId === product.id)
    || db.invoices.some((invoice) => invoice.packageId === product.id);
  if (referenced && updated.type !== (product.type || 'hosting')) {
    throw new HttpErr(409, 'Jenis produk tidak dapat diubah karena sudah dipakai pelanggan atau invoice.');
  }
  Object.assign(product, updated);
  return product;
});
on('delete', `${V}/products/([^/]+)`, ({ db, params }) => {
  const index = db.packages.findIndex((item) => item.id === params[0]);
  if (index < 0) throw new HttpErr(404, 'Produk tidak ditemukan.');
  const id = db.packages[index].id;
  if (db.customers.some((customer) => customer.packageId === id) || db.invoices.some((invoice) => invoice.packageId === id)) {
    throw new HttpErr(409, 'Produk tidak dapat dihapus karena sudah dipakai pelanggan atau invoice.');
  }
  db.packages.splice(index, 1);
  return { id };
});
on('get', `${V}/packages`, ({ db }) => db.packages
  .filter((product) => (product.type || 'hosting') === 'hosting')
  .map((product) => ({
    ...product,
    price: Number(product.priceStart ?? product.price_start ?? product.price ?? 0),
  })));
on('get', `${V}/customers`, ({ db }) => db.customers.map((c) => ({ ...c, domainName: c.domainName || '', packageName: db.packages.find((p) => p.id === c.packageId)?.name })));
on('post', `${V}/customers`, ({ db, body }) => {
  const errors = {};
  if (!body.name?.trim()) errors.name = 'Nama pelanggan wajib diisi.';
  if (!EMAIL.test(body.email || '')) errors.email = 'Format email tidak valid.';
  if (!body.packageId) errors.packageId = 'Pilih paket hosting.';
  if (!body.hostingAccount?.trim()) errors.hostingAccount = 'Akun hosting (cPanel) wajib diisi.';
  if (Object.keys(errors).length) throw new HttpErr(422, 'Gagal: data pelanggan belum lengkap. Pelanggan tidak disimpan.', errors);
  const c = { id: `CUST-${pad(db.seq.customer++)}`, name: body.name.trim(), email: body.email, packageId: body.packageId, hostingAccount: body.hostingAccount.trim() };
  db.customers.push(c);
  return c;
});
on('patch', `${V}/customers/([^/]+)`, ({ db, params, body }) => {
  const customer = db.customers.find((c) => c.id === params[0]);
  if (!customer) throw new HttpErr(404, 'Pelanggan tidak ditemukan.');
  customer.domainName = String(body.domainName || '').trim();
  return customer;
});
on('get', `${V}/invoices`, ({ db, query }) => {
  let list = [...db.invoices].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (query.status) list = list.filter((i) => i.status === query.status);
  return list.map((i) => ({ ...i, customerName: db.customers.find((c) => c.id === i.customerId)?.name }));
});
on('post', `${V}/invoices`, ({ db, body }) => {
  const errors = {};
  if (!body.customerId) errors.customerId = 'Pelanggan belum dipilih.';
  if (!(Number(body.amount) > 0)) errors.amount = 'Nominal harus lebih dari 0.';
  if (!body.dueDate) errors.dueDate = 'Tanggal jatuh tempo wajib diisi.';
  if (!EMAIL.test(body.email || '')) errors.email = 'Format email tidak valid.';
  if (errors.customerId) throw new HttpErr(422, 'Gagal: pelanggan belum dipilih. Invoice tidak disimpan.', errors);
  if (Object.keys(errors).length) throw new HttpErr(422, 'Gagal: data invoice belum benar. Invoice tidak disimpan.', errors);
  const id = `INV-2026-${pad(db.seq.invoice++).slice(-3).padStart(3, '0')}`;
  const inv = { id, customerId: body.customerId, packageId: body.packageId, amount: Number(body.amount), dueDate: body.dueDate, status: 'pending', createdAt: new Date().toISOString() };
  db.invoices.push(inv);
  db.summary.billed += inv.amount; db.summary.active += 1;
  db.reminders.push({ id: `REM-${db.seq.reminder++}`, customerId: inv.customerId, invoiceId: id, dueDate: inv.dueDate, amount: inv.amount, status: 'pending' });
  return inv;
});
on('patch', `${V}/invoices/([^/]+)`, ({ db, params, body }) => {
  const inv = db.invoices.find((i) => i.id === params[0]);
  if (!inv) throw new HttpErr(404, 'Invoice tidak ditemukan.');
  if (body.dueDate) {
    inv.dueDate = body.dueDate;
    db.reminders.filter((r) => r.invoiceId === inv.id).forEach((r) => { r.dueDate = body.dueDate; });
  }
  if (['pending', 'overdue', 'paid'].includes(body.status)) inv.status = body.status;
  return inv;
});
on('patch', `${V}/invoices/([^/]+)/pay`, ({ db, params }) => {
  const inv = db.invoices.find((i) => i.id === params[0]);
  if (!inv) throw new HttpErr(404, 'Invoice tidak ditemukan.');
  if (inv.status === 'paid') throw new HttpErr(409, 'Invoice ini sudah lunas.');
  const wasOverdue = inv.status === 'overdue';
  inv.status = 'paid';
  db.summary.paid += inv.amount; db.summary.active = Math.max(0, db.summary.active - 1);
  const last = db.monthly[db.monthly.length - 1];
  last.paid = +(last.paid + inv.amount / 1e6).toFixed(2);
  if (wasOverdue) { db.summary.overdue = Math.max(0, db.summary.overdue - inv.amount); last.overdue = Math.max(0, +(last.overdue - inv.amount / 1e6).toFixed(2)); }
  db.reminders = db.reminders.filter((r) => r.invoiceId !== inv.id);
  return inv;
});
on('get', `${V}/reminders`, ({ db }) => db.reminders.map((r) => {
  const c = db.customers.find((x) => x.id === r.customerId);
  return { ...r, customerName: c?.name, email: c?.email };
}));
on('post', `${V}/reminders/([^/]+)/send`, ({ db, params }) => {
  const r = db.reminders.find((x) => x.id === params[0]);
  if (!r) throw new HttpErr(404, 'Pengingat tidak ditemukan.');
  const c = db.customers.find((x) => x.id === r.customerId);
  if (!EMAIL.test(c?.email || '')) { r.status = 'failed'; throw new HttpErr(422, `Gagal kirim ke ${c?.id}: alamat email tidak valid. Perbaiki data pelanggan terlebih dulu.`); }
  r.status = 'sent';
  return r;
});
on('get', `${V}/suspend-logs`, ({ db }) => db.suspendLogs);
on('get', `${V}/settings`, ({ db }) => db.settings);
on('put', `${V}/settings`, ({ db, body }) => {
  const errors = {};
  if (!body?.cpanel?.host?.trim()) errors['cpanel.host'] = 'Host cPanel wajib diisi.';
  if (!body?.smtp?.host?.trim()) errors['smtp.host'] = 'Host SMTP wajib diisi.';
  if (!(Number(body?.smtp?.port) > 0)) errors['smtp.port'] = 'Port harus berupa angka.';
  if (!EMAIL.test(body?.smtp?.from || '')) errors['smtp.from'] = 'Email pengirim tidak valid.';
  if (Object.keys(errors).length) throw new HttpErr(422, 'Gagal: ada isian pengaturan yang belum benar.', errors);
  db.settings = body;
  return db.settings;
});
on('get', `${V}/chatbot/faqs`, ({ db }) => db.chatFaqs);
on('post', `${V}/chatbot/faqs`, ({ db, body }) => {
  if (!body.question?.trim() || body.question.trim().length < 3) throw new HttpErr(422, 'Pertanyaan minimal 3 karakter wajib diisi.');
  if (!body.answer?.trim() || body.answer.trim().length < 3) throw new HttpErr(422, 'Jawaban minimal 3 karakter wajib diisi.');
  const item = {
    faq_id: `FAQ-MOCK-${db.chatFaqs.length + 1}`,
    question: body.question.trim(),
    answer: body.answer.trim(),
    topic: body.topic?.trim() || '',
    variations: Array.isArray(body.variations) ? body.variations : [],
  };
  db.chatFaqs.push(item);
  return item;
});
on('get', `${V}/predictions`, ({ db }) => db.predictions);

function resp(config, status, data) { return { data, status, statusText: String(status), headers: {}, config, request: {} }; }

export async function mockAdapter(config) {
  await wait(500 + Math.random() * 500);
  const [path, qs] = (config.url || '').split('?');
  const method = (config.method || 'get').toLowerCase();
  const query = { ...Object.fromEntries(new URLSearchParams(qs || '')), ...(config.params || {}) };
  const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data || {};
  try {
    for (const [m, re, h] of routes) {
      if (m !== method) continue;
      const mt = path.match(re);
      if (!mt) continue;
      const db = load();
      const out = h({ db, body, query, params: mt.slice(1) });
      save(db);
      return resp(config, method === 'post' ? 201 : 200, { status: 'success', data: out });
    }
    throw new HttpErr(404, 'Endpoint tidak ditemukan.');
  } catch (e) {
    if (e instanceof HttpErr) {
      const r = resp(config, e.status, { status: 'fail', message: e.message, errors: e.errors });
      // simpan perubahan status gagal-kirim pada pengingat
      throw new AxiosError(e.message, 'ERR_BAD_REQUEST', config, null, r);
    }
    throw e;
  }
}
