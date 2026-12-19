import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import nodemailer from 'nodemailer';
import crypto from 'node:crypto';
import { loadData, save, flush, hasPackageReferences, deletePackageById } from './db.js';
import { answerWithRag } from '../ai-engineer/rag.js';
import ragData from '../ai-engineer/ragData.js';
import { createPaymentRouter } from './payments.js';
import { createWahaWebhookRouter } from './whatsapp-waha.js';
import { createProductHandlers } from './product-handlers.js';
import { createCustomerOrderFlow } from './customer-orders.js';

const env = process.env;
let cpanelCredentials = { username: '', password: '' };
try {
  const credentialsModule = await import('./cpanel-credentials.local.js');
  cpanelCredentials = credentialsModule.default || cpanelCredentials;
} catch (error) {
  if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error;
}
const PORT = env.PORT || 34903;
const PUBLIC_URL = env.PUBLIC_URL || `http://localhost:${PORT}`;
const DRY = !(env.SUSPEND_DRY_RUN === 'false' && env.WHM_LIVE_CONFIRMED === 'true');
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const allowedOrigins = new Set(
  (env.CORS_ORIGIN || `${env.FRONTEND_URL || 'http://localhost:5173'},http://127.0.0.1:5173`)
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
);

const db = await loadData({
  packages: [],
  customers: [], services: [], invoices: [], invoice_items: [], reminders: [], logs: [], chat: [],
  customer_auth: [], customer_orders: [], customer_activations: [], customer_password_resets: [],
  settings: { cpanel: { host: env.WHM_HOST || '', username: 'root', token: '' }, smtp: { host: env.SMTP_HOST || '', port: '465', encryption: 'SSL', username: '', password: '', from: '' }, whatsapp: { token: '' }, theme: { accent: '#18181b' }, suspend: { graceDays: 3, autoSuspend: true } },
});
const newId = (p) => `${p}-${crypto.randomBytes(4).toString('hex')}`;
const day = (offset = 0) => new Date(Date.now() + 7 * 3600e3 + offset * 864e5).toISOString().slice(0, 10); // WIB
const cust = (id) => db.customers.find((c) => c.id === id);
const isSuspended = (target) => String(target?.status ?? '').toLowerCase() === 'suspend' || Boolean(target?.suspended);
const fail = (status, message, errors) => Object.assign(new Error(message), { status, errors });
const find = (list, id, label) => list.find((x) => x.id === id) || (() => { throw fail(404, `${label} tidak ditemukan.`); })();
const intentByStatus = {
  ANSWERED: 'IN_SCOPE_FAQ',
  SAPAAN: 'GREETING',
  PENUTUP: 'CLOSING',
  OUT_OF_CONTEXT: 'OUT_OF_CONTEXT',
  OWNER_HANDOFF: 'OWNER_HANDOFF',
};

function mapPythonResponse(result, createdAt) {
  return {
    text: result.answer,
    intent: intentByStatus[result.status] || 'OUT_OF_CONTEXT',
    confidence: Number(result.score) || 0,
    source: result.faq_id || result.sources?.[0]?.faq_id || result.status,
    topics: (result.sources || []).map((source) => ({
      id: source.faq_id,
      category: source.topic || source.question || source.faq_id,
    })),
    mode: result.matched ? 'tfidf_extractive' : String(result.status || 'unknown').toLowerCase(),
    ...(result.status === 'OWNER_HANDOFF' && {
      ownerWhatsappLink: result.owner_whatsapp_link || ragData.alerts.ownerWhatsappLink,
      ownerWhatsappNumber: ragData.alerts.ownerWhatsappNumber,
    }),
    createdAt,
  };
}

async function answerWithPython(question, createdAt) {
  let response;
  try {
    response = await fetch(env.RAG_CHATBOT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question }),
      signal: AbortSignal.timeout(20000),
    });
  } catch (e) {
    console.error('Layanan chatbot Python tidak dapat dijangkau:', e.message);
    throw fail(503, 'Layanan chatbot sedang tidak tersedia. Coba lagi sebentar.');
  }
  let result;
  try { result = await response.json(); }
  catch { throw fail(502, 'Respons layanan chatbot tidak valid.'); }
  if (!response.ok) {
    throw fail(response.status >= 500 ? 503 : response.status, result.detail || 'Layanan chatbot gagal memproses pesan.');
  }
  if (typeof result?.answer !== 'string' || !result.answer.trim()) throw fail(502, 'Layanan chatbot memberikan jawaban kosong.');
  return mapPythonResponse(result, createdAt);
}

// ---------- Suspend / unsuspend (UMKM API or WHM API) ----------
async function whm(target, action, note, invoice = null) {
  const normalizedAction = String(action || '').toLowerCase();
  const account = target.hosting_account || target.hostingAccount;
  const websiteName = target.domain_name || target.domainName || account;
  const log = { id: newId('LOG'), at: new Date().toISOString(), account: websiteName || account || '', action: normalizedAction, result: 'success', note };
  try {
    if (!websiteName) throw new Error('Nama website/domain belum tersedia.');
    if (!DRY && !env.UMKM_SUSPEND_API_URL && target.provisioning_status === 'simulated') {
      throw new Error('Akun cPanel simulasi tidak dapat diproses melalui WHM nyata.');
    }
    if (DRY) log.note = `[SIMULASI] ${note}`;
    else {
      if (env.UMKM_SUSPEND_API_URL) {
        if (!env.UMKM_ADMIN_USER || !env.UMKM_ADMIN_PASSWORD) {
          throw new Error('UMKM_ADMIN_USER dan UMKM_ADMIN_PASSWORD harus dikonfigurasi.');
        }
        const r = await fetch(env.UMKM_SUSPEND_API_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            adminUser: env.UMKM_ADMIN_USER,
            adminPass: env.UMKM_ADMIN_PASSWORD,
            websiteName,
            state: normalizedAction === 'suspend' ? 'Suspend' : 'unsuspend',
          }),
          signal: AbortSignal.timeout(15000),
        });
        const responseText = await r.text();
        let body;
        try { body = responseText ? JSON.parse(responseText) : {}; } catch { body = { message: responseText }; }
        const apiState = normalizedAction === 'suspend' ? 'Suspend' : 'unsuspend';
        const responseSummary = [body.success, body.status, body.message, body.error]
          .filter((value) => value !== undefined && value !== null && value !== '')
          .map((value) => String(value)).join(' | ').slice(0, 300);
        console.info(`[UMKM suspend] website=${websiteName} state=${apiState} HTTP=${r.status}${responseSummary ? ` response=${responseSummary}` : ''}`);
        const rejected = body.success === false || body.success === 0 || body.result === false
          || ['error', 'failed', 'fail'].includes(String(body.status || '').toLowerCase());
        if (!r.ok || rejected) {
          throw new Error(body.message || body.error || `HTTP ${r.status}`);
        }
      } else {
        if (!account) throw new Error('Nama akun cPanel belum tersedia.');
        const q = new URLSearchParams({ 'api.version': '1', user: account });
        const r = await fetch(`${env.WHM_HOST}/json-api/${normalizedAction}acct?${q}`, { headers: { Authorization: `whm ${env.WHM_USER}:${env.WHM_TOKEN}` }, signal: AbortSignal.timeout(15000) });
        const body = await r.json();
        if (body.metadata?.result !== 1) throw new Error(body.metadata?.reason || `HTTP ${r.status}`);
      }
    }
    if ('hosting_account' in target) {
      target.status = normalizedAction === 'suspend' ? 'suspend' : 'unsuspend';
      target.updated_at = new Date().toISOString();
    } else {
      target.suspended = normalizedAction === 'suspend';
    }
    if (!DRY && normalizedAction === 'suspend' && invoice) {
      const customer = cust(target.customer_id || target.id);
      try {
        if (!customer?.email) throw new Error('Email customer tidak tersedia.');
        await sendSuspensionEmail({ customer, invoice, service: target });
      } catch (error) {
        log.note = `${note}. Email suspend gagal dikirim: ${error.message}`;
        console.error(`Email suspend gagal dikirim untuk invoice ${invoice.id}: ${error.message}`);
      }
    }
  } catch (e) {
    log.result = 'failed'; log.note = `${e.message}. Status tidak diubah.`;
    console.error(`[Suspend API] action=${action} website=${websiteName || '(kosong)'} gagal: ${e.message}`);
  }
  db.logs.unshift(log); save();
}

async function markPaid(inv) {
  if (inv.status === 'paid') return;
  inv.status = 'paid'; inv.paidAt = new Date().toISOString();
  db.reminders = db.reminders.filter((r) => r.invoiceId !== inv.id);
  save();
  const c = cust(inv.customerId);
  const serviceIds = db.invoice_items.filter((item) => item.invoice_id === inv.id).map((item) => item.service_id);
  const services = db.services.filter((service) => serviceIds.includes(service.id));
  for (const service of services) {
    const hasOverdue = db.invoices.some((item) => item.customerId === service.customer_id
      && item.status === 'overdue'
      && db.invoice_items.some((line) => line.invoice_id === item.id && line.service_id === service.id));
    if (isSuspended(service) && !hasOverdue) await whm(service, 'unsuspend', `Pembayaran ${inv.id} diterima`);
  }
  if (!services.length && isSuspended(c) && !db.invoices.some((i) => i.customerId === c.id && i.status === 'overdue')) {
    await whm(c, 'unsuspend', `Pembayaran ${inv.id} diterima`);
  }
}

async function refreshInvoicePaymentStatus(inv) {
  if (!['pending', 'overdue'].includes(inv.status) || !inv.midtransOrderId || !env.MIDTRANS_SERVER_KEY) return;
  const production = env.MIDTRANS_IS_PRODUCTION === 'true' && env.MIDTRANS_LIVE_CONFIRMED === 'true';
  const apiBase = production ? 'https://api.midtrans.com' : 'https://api.sandbox.midtrans.com';
  try {
    const response = await fetch(`${apiBase}/v2/${encodeURIComponent(inv.midtransOrderId)}/status`, {
      headers: { Authorization: `Basic ${Buffer.from(`${env.MIDTRANS_SERVER_KEY}:`).toString('base64')}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return;
    const transaction = await response.json();
    if (transaction.order_id !== inv.midtransOrderId || Number(transaction.gross_amount) !== Number(inv.amount)) return;
    const paid = transaction.transaction_status === 'settlement'
      || (transaction.transaction_status === 'capture' && transaction.fraud_status === 'accept');
    if (paid) await markPaid(inv);
  } catch (error) {
    console.error(`Gagal memperbarui status invoice ${inv.id} dari Midtrans: ${error.message}`);
  }
}

// ---------- Email pengingat ----------
const smtpPort = Number(env.SMTP_PORT || 465);
const smtpHost = String(env.SMTP_HOST || '').trim();
const mailer = nodemailer.createTransport({
  host: smtpHost,
  port: smtpPort,
  secure: env.SMTP_SECURE ? env.SMTP_SECURE.toLowerCase() === 'true' : smtpPort === 465,
  auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
});
const emailFrom = env.SMTP_FROM || env.SMTP_USER;
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character]));
const formatRupiah = (amount) => `Rp${Number(amount).toLocaleString('id-ID')}`;
function emailHtml({ preheader, title, greeting, body, details = '', actionLabel, actionUrl }) {
  const button = actionLabel && actionUrl
    ? `<tr><td align="center" style="padding:24px 0 8px"><a href="${escapeHtml(actionUrl)}" style="display:inline-block;background:#2457d6;color:#ffffff;text-decoration:none;font-weight:700;padding:14px 24px;border-radius:8px">${escapeHtml(actionLabel)}</a></td></tr>`
    : '';
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title></head><body style="margin:0;padding:0;background:#f3f5f9;font-family:Arial,Helvetica,sans-serif;color:#1d2939"><div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(preheader)}</div><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f5f9;padding:32px 12px"><tr><td align="center"><table role="presentation" width="600" cellspacing="0" cellpadding="0" style="width:100%;max-width:600px;background:#ffffff;border:1px solid #e5eaf2;border-radius:14px;overflow:hidden"><tr><td style="background:#172554;padding:24px 32px;color:#ffffff;font-size:18px;font-weight:700">YusufTech Cloud</td></tr><tr><td style="padding:32px"><p style="margin:0 0 8px;color:#667085;font-size:13px">${escapeHtml(preheader)}</p><h1 style="margin:0 0 20px;font-size:24px;line-height:1.3;color:#172554">${escapeHtml(title)}</h1><p style="margin:0 0 16px;font-size:15px;line-height:1.7">${escapeHtml(greeting)}</p><div style="font-size:15px;line-height:1.7">${body}</div>${details}<table role="presentation" width="100%" cellspacing="0" cellpadding="0">${button}</table><p style="margin:28px 0 0;padding-top:20px;border-top:1px solid #e5eaf2;color:#667085;font-size:12px;line-height:1.6">Email ini dikirim otomatis oleh YusufTech Cloud. Jika membutuhkan bantuan, silakan hubungi tim kami.</p></td></tr></table><p style="margin:16px 0 0;color:#98a2b3;font-size:11px">© ${new Date().getFullYear()} YusufTech Cloud</p></td></tr></table></body></html>`;
}
const detailTable = (rows) => `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:20px 0;background:#f8fafc;border:1px solid #e5eaf2;border-radius:10px">${rows.map(([label, value]) => `<tr><td style="padding:11px 14px;color:#667085;font-size:13px;border-bottom:1px solid #e5eaf2">${escapeHtml(label)}</td><td align="right" style="padding:11px 14px;color:#1d2939;font-size:13px;font-weight:700;border-bottom:1px solid #e5eaf2">${escapeHtml(value)}</td></tr>`).join('')}</table>`;
function requireSmtpConfig() {
  if (!smtpHost || !env.SMTP_USER || !env.SMTP_PASS) {
    throw new Error('Konfigurasi email belum lengkap. Isi SMTP_HOST, SMTP_USER, dan SMTP_PASS di backend/.env, lalu mulai ulang backend.');
  }
  if (smtpHost.includes('://') || smtpHost.includes('/')) {
    throw new Error('SMTP_HOST harus berupa nama host saja (contoh: mail.domain.com), tanpa https:// atau path.');
  }
  if (!Number.isInteger(smtpPort) || smtpPort < 1 || smtpPort > 65535) {
    throw new Error('SMTP_PORT harus berupa nomor port yang valid, biasanya 465 atau 587.');
  }
}
const payUrl = (inv) => `${PUBLIC_URL}/pay/${inv.payToken}`;
async function sendFulfillmentEmail({ order, customer, invoice, service }) {
  requireSmtpConfig();
  const serviceInfo = order.product_type === 'hosting'
    ? (() => {
      const credentials = cpanelCredentials;
      const domain = order.domain_name || 'akan diinformasikan';
      if (typeof credentials?.username === 'string' && credentials.username.trim()
        && typeof credentials?.password === 'string' && credentials.password) {
        return `Kredensial cPanel:\nUsername: ${credentials.username.trim()}\nPassword: ${credentials.password}\nDomain: ${domain}\n\nSimpan informasi ini dengan aman.\n\nLogin ke cPanel: https://panel.yusufghazali.com:53619/`;
      }
      return `Kredensial cPanel belum tersedia. Tim kami akan mengirimkannya setelah akun disiapkan.\nDomain: ${domain}`;
    })()
    : `Domain: ${order.domain_name}\nStatus: menunggu registrasi manual; registrar belum terhubung.`;
  const product = db.packages.find((item) => item.id === order.package_id);
  const amount = formatRupiah(invoice.amount);
  const portalUrl = `${env.FRONTEND_URL || 'http://localhost:5173'}/customer/account`;
  const serviceHtml = order.product_type === 'hosting'
    ? (cpanelCredentials?.username?.trim() && cpanelCredentials?.password
      ? `<h2 style="margin:24px 0 10px;font-size:17px;color:#172554">Akun cPanel</h2>${detailTable([['Username', cpanelCredentials.username.trim()], ['Password', cpanelCredentials.password], ['Domain', order.domain_name || 'akan diinformasikan']])}<p style="font-size:13px;color:#667085">Simpan kredensial ini dengan aman. <a href="https://panel.yusufghazali.com:53619/" style="color:#2457d6">Masuk ke cPanel</a>.</p>`
      : `<div style="margin-top:20px;padding:16px;background:#fff8e7;border:1px solid #f5d98d;border-radius:8px;color:#7a4b00">Akun cPanel sedang disiapkan. Kredensial akan dikirimkan setelah tersedia.<br>Domain: ${escapeHtml(order.domain_name || 'akan diinformasikan')}</div>`)
    : `<div style="margin-top:20px;padding:16px;background:#f8fafc;border:1px solid #e5eaf2;border-radius:8px">Domain <strong>${escapeHtml(order.domain_name)}</strong> menunggu proses registrasi manual.</div>`;
  const html = emailHtml({
    preheader: `Pembayaran diterima untuk invoice ${invoice.id}`,
    title: 'Pembayaran berhasil',
    greeting: `Halo ${customer.name}, pembayaran Anda sudah kami terima.`,
    body: `<p style="margin:0">Pesanan <strong>${escapeHtml(order.id)}</strong> untuk produk <strong>${escapeHtml(product?.name || order.product_type)}</strong> telah terverifikasi.</p><h2 style="margin:24px 0 10px;font-size:17px;color:#172554">Rincian invoice</h2>${detailTable([['Nomor invoice', invoice.id], ['Jumlah', amount], ['Status', 'Lunas']])}${serviceHtml}`,
    actionLabel: 'Buka portal customer',
    actionUrl: portalUrl,
  });
  await mailer.sendMail({
    from: emailFrom,
    to: customer.email,
    subject: `Pembayaran diterima — ${invoice.id}`,
    text: `Halo ${customer.name},\n\nPembayaran pesanan ${order.id} sudah diverifikasi.\nProduk: ${product?.name || order.product_type}\n${serviceInfo}\n\nInvoice: ${invoice.id}\nJumlah: ${amount}\nStatus: Lunas\nPortal invoice: ${portalUrl}\n\nYusufTech Cloud`,
    html,
  });
}

async function sendAccountActivationEmail({ customer, code, expiresAt }) {
  requireSmtpConfig();
  const expiryTime = `${new Date(expiresAt).toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB`;
  await mailer.sendMail({
    from: emailFrom,
    to: customer.email,
    subject: 'Kode aktivasi akun customer YusufTech Cloud',
    text: `Halo ${customer.name},\n\nKode aktivasi akun customer Anda: ${code}\nKode berlaku sampai ${expiryTime} (maksimal 10 menit).\n\nJika Anda tidak meminta aktivasi, abaikan email ini.\n\nYusufTech Cloud`,
    html: emailHtml({
      preheader: 'Kode aktivasi akun customer',
      title: 'Aktivasi akun customer',
      greeting: `Halo ${customer.name}, gunakan kode berikut untuk mengaktifkan akun Anda.`,
      body: `<div style="margin:20px 0;padding:20px;text-align:center;background:#f3f6ff;border:1px solid #dbe5ff;border-radius:10px;font-size:30px;font-weight:700;letter-spacing:8px;color:#172554">${escapeHtml(code)}</div><p>Kode berlaku sampai <strong>${escapeHtml(expiryTime)}</strong> dan hanya dapat digunakan satu kali.</p><p style="color:#667085;font-size:13px">Jika Anda tidak meminta aktivasi, abaikan email ini.</p>`,
    }),
  });
}

async function sendPasswordResetEmail({ customer, code, expiresAt }) {
  requireSmtpConfig();
  const expiryTime = `${new Date(expiresAt).toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB`;
  await mailer.sendMail({
    from: emailFrom,
    to: customer.email,
    subject: 'Kode OTP reset password YusufTech Cloud',
    text: `Halo ${customer.name},\n\nKode OTP untuk membuat password baru: ${code}\nKode berlaku sampai ${expiryTime} (maksimal 10 menit) dan hanya dapat digunakan satu kali.\n\nJika Anda tidak meminta reset password, abaikan email ini.\n\nYusufTech Cloud`,
    html: emailHtml({
      preheader: 'Kode OTP untuk reset password akun customer',
      title: 'Reset password',
      greeting: `Halo ${customer.name}, gunakan kode berikut untuk membuat password baru.`,
      body: `<div style="margin:20px 0;padding:20px;text-align:center;background:#f3f6ff;border:1px solid #dbe5ff;border-radius:10px;font-size:30px;font-weight:700;letter-spacing:8px;color:#172554">${escapeHtml(code)}</div><p>Kode berlaku sampai <strong>${escapeHtml(expiryTime)}</strong> dan hanya dapat digunakan satu kali.</p><p style="color:#667085;font-size:13px">Jika Anda tidak meminta reset password, abaikan email ini.</p>`,
    }),
  });
}

async function sendCpanelCredentialsEmail(customer, { username, password, message }) {
  requireSmtpConfig();
  const service = db.services.find((item) => item.customer_id === customer.id && item.hosting_account);
  const domain = service?.domain_name || '';
  await mailer.sendMail({
    from: emailFrom,
    to: customer.email,
    subject: `Informasi akun cPanel${domain ? ` - ${domain}` : ''}`,
    text: `Halo ${customer.name},\n\nBerikut kredensial akun cPanel Anda:\nUsername: ${username}\nPassword: ${password}${domain ? `\nDomain: ${domain}` : ''}${message ? `\n\nPesan dari tim kami:\n${message}` : ''}\n\nSimpan informasi ini dengan aman.\n\nLogin ke cPanel: https://panel.yusufghazali.com:53619/\n\nYusufTech Cloud`,
    html: emailHtml({
      preheader: 'Informasi akses akun cPanel Anda',
      title: 'Akun cPanel siap digunakan',
      greeting: `Halo ${customer.name}, berikut informasi akses hosting Anda.`,
      body: `${detailTable([['Username', username], ['Password', password], ...(domain ? [['Domain', domain]] : [])])}${message ? `<div style="margin-top:18px;padding:16px;background:#f8fafc;border-left:4px solid #2457d6;border-radius:4px"><strong>Pesan dari tim kami</strong><br>${escapeHtml(message).replace(/\r?\n/g, '<br>')}</div>` : ''}<p style="margin-top:18px;color:#667085;font-size:13px">Simpan kredensial ini dengan aman dan jangan bagikan kepada orang lain.</p>`,
      actionLabel: 'Masuk ke cPanel',
      actionUrl: 'https://panel.yusufghazali.com:53619/',
    }),
  });
}

const customerOrderFlow = createCustomerOrderFlow({
  db,
  save,
  flush,
  newId,
  authSecret: env.AUTH_SECRET,
  sendFulfillmentEmail,
  sendAccountActivationEmail,
  sendPasswordResetEmail,
});

async function sendReminder(r) {
  const inv = find(db.invoices, r.invoiceId, 'Invoice');
  const c = cust(r.customerId);
  try {
    requireSmtpConfig();
    const amount = formatRupiah(inv.amount);
    const paymentUrl = payUrl(inv);
    await mailer.sendMail({
      from: emailFrom, to: c.email, subject: `Invoice ${inv.id} segera jatuh tempo - ${inv.dueDate}`,
      text: `Halo ${c.name},\n\nInvoice pembayaran ${inv.id} sebesar ${amount} akan jatuh tempo pada ${inv.dueDate}. Mohon segera lunasi sebelum tanggal tersebut.\n\nLink pembayaran: ${paymentUrl}\n\nYusufTech Cloud`,
      html: emailHtml({
        preheader: `Invoice ${inv.id} jatuh tempo ${inv.dueDate}`,
        title: 'Pengingat jatuh tempo invoice',
        greeting: `Halo ${c.name}, invoice Anda akan segera jatuh tempo.`,
        body: `<p style="margin:0">Mohon lunasi tagihan sebelum tanggal jatuh tempo agar layanan tetap aktif.</p>${detailTable([['Nomor invoice', inv.id], ['Jumlah yang perlu dibayar', amount], ['Jatuh tempo', inv.dueDate]])}`,
        actionLabel: 'Bayar invoice',
        actionUrl: paymentUrl,
      }),
    });
    r.status = 'sent'; save();
  } catch (e) { r.status = 'failed'; save(); throw fail(502, `Gagal kirim email ke ${c.email}: ${e.message}`); }
}

async function sendSuspensionEmail({ customer, invoice, service }) {
  requireSmtpConfig();
  const paymentUrl = payUrl(invoice);
  const amount = formatRupiah(invoice.amount);
  const domain = service?.domain_name || invoice.domainName || 'layanan hosting Anda';
  await mailer.sendMail({
    from: emailFrom,
    to: customer.email,
    subject: `Layanan ditangguhkan - invoice ${invoice.id}`,
    text: `Halo ${customer.name},\n\nLayanan hosting ${domain} telah ditangguhkan karena invoice ${invoice.id} sebesar ${amount} belum dibayar setelah melewati masa tenggang.\n\nSilakan bayar invoice ini melalui link berikut: ${paymentUrl}\n\nJika ada invoice overdue lainnya, mohon lunasi juga. Layanan akan diaktifkan kembali otomatis setelah seluruh tunggakan lunas.\n\nYusufTech Cloud`,
    html: emailHtml({
      preheader: `Layanan hosting ditangguhkan karena invoice ${invoice.id} belum lunas`,
      title: 'Layanan hosting ditangguhkan',
      greeting: `Halo ${customer.name}, layanan hosting Anda untuk ${domain} telah ditangguhkan karena invoice melewati masa tenggang.`,
      body: `<p style="margin:0">Silakan lunasi invoice berikut untuk memulihkan layanan. Jika ada invoice overdue lainnya, lunasi semuanya agar layanan dapat aktif kembali secara otomatis.</p>${detailTable([['Nomor invoice', invoice.id], ['Jumlah tunggakan', amount], ['Jatuh tempo', invoice.dueDate]])}`,
      actionLabel: 'Bayar dan pulihkan layanan',
      actionUrl: paymentUrl,
    }),
  });
}

// ---------- Penjadwal ----------
let running = false;
async function tick() {
  if (running) return;
  running = true;
  try {
    for (const inv of db.invoices) if (inv.status === 'pending' && inv.dueDate < day()) inv.status = 'overdue';
    save();
    for (const r of db.reminders.filter((x) => x.status === 'pending' && x.dueDate >= day() && x.dueDate <= day(5))) await sendReminder(r).catch((e) => console.error(e.message));
    const { autoSuspend, graceDays } = db.settings.suspend;
    if (autoSuspend) for (const inv of db.invoices.filter((i) => i.status === 'overdue' && i.dueDate < day(-graceDays))) {
      const serviceIds = db.invoice_items.filter((item) => item.invoice_id === inv.id).map((item) => item.service_id);
      const services = db.services.filter((service) => serviceIds.includes(service.id)
        && service.hosting_account
        && (DRY || env.UMKM_SUSPEND_API_URL || service.provisioning_status !== 'simulated'));
      if (services.length) {
        for (const service of services) {
          if (!isSuspended(service)) await whm(service, 'suspend', `Invoice ${inv.id} lewat tenggat + masa tenggang`, inv);
        }
      } else {
        const c = cust(inv.customerId);
        if (c?.hostingAccount && !isSuspended(c)) await whm(c, 'suspend', `Invoice ${inv.id} lewat tenggat + masa tenggang`, inv);
      }
    }
  } finally { running = false; }
}

// ---------- Routes ----------
const app = express();
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.has(origin)) return callback(null, true);
    return callback(new Error('Origin tidak diizinkan oleh konfigurasi CORS.'));
  },
}), express.json({
  limit: '16kb',
  verify: (req, _res, buffer) => { req.rawBody = buffer; },
}));
app.use(createWahaWebhookRouter());
app.use('/api/v1/payments', createPaymentRouter({
  orderFlow: customerOrderFlow,
  handleInvoiceNotification: async (transaction) => {
    const invoice = db.invoices.find((item) => transaction.order_id.startsWith(`${item.id}_`));
    if (!invoice || Number(transaction.gross_amount) !== Number(invoice.amount)) return false;
    const paid = transaction.transaction_status === 'settlement'
      || (transaction.transaction_status === 'capture' && transaction.fraud_status === 'accept');
    if (paid) await markPaid(invoice);
    await flush();
    return true;
  },
}));
app.get('/health', (_req, res) => res.json({ status: 'success', data: { service: 'yusuftech-backend' } }));
const route = (method, path, fn) => app[method](path, async (req, res, next) => {
  try { const data = await fn(req, res); await flush(); if (!res.headersSent) res.status(method === 'post' ? 201 : 200).json({ status: 'success', data }); } catch (e) { next(e); }
});
const V = '/api/v1';
app.use(`${V}/customer`, (_req, res, next) => {
  res.set('Cache-Control', 'private, no-store, no-cache, must-revalidate');
  res.set('Pragma', 'no-cache');
  next();
});
const productHandlers = createProductHandlers({
  db,
  save,
  newId,
  hasReferences: hasPackageReferences,
  deleteProduct: deletePackageById,
});
const faqServiceUrl = () => {
  const url = new URL(env.RAG_CHATBOT_URL);
  if (url.pathname.endsWith('/api/v1/chat')) url.pathname = url.pathname.replace(/\/api\/v1\/chat$/, '/api/v1/faq');
  return url;
};

// ---------- Login admin ----------
const SECRET = env.AUTH_SECRET || '';
const sign = (data) => crypto.createHmac('sha256', SECRET).update(data).digest('base64url');
const same = (a, b) => { const x = Buffer.from(String(a ?? '')), y = Buffer.from(String(b ?? '')); return x.length === y.length && crypto.timingSafeEqual(x, y); };
route('post', `${V}/auth/login`, ({ body: b }) => {
  if (!SECRET || !env.ADMIN_EMAIL || !env.ADMIN_PASSWORD) throw fail(500, 'Login belum diatur di server (.env).');
  if (!same(b.email, env.ADMIN_EMAIL) || !same(b.password, env.ADMIN_PASSWORD)) throw fail(401, 'Email atau password salah.');
  const payload = Buffer.from(JSON.stringify({ email: env.ADMIN_EMAIL, exp: Date.now() + 12 * 3600e3 })).toString('base64url');
  return { token: `${payload}.${sign(payload)}`, email: env.ADMIN_EMAIL };
});
route('get', `${V}/catalog`, () => customerOrderFlow.catalog());
route('get', `${V}/domain-availability`, ({ query }) => customerOrderFlow.checkDomainAvailability(query.domain));
route('post', `${V}/customer/login`, ({ body }) => customerOrderFlow.login(body?.email, body?.password));
route('post', `${V}/customer/activation/request`, ({ body }) => customerOrderFlow.requestLegacyAccountActivation(body?.email));
route('post', `${V}/customer/activation/verify`, ({ body }) => customerOrderFlow.activateLegacyAccount(body?.email, body?.code, body?.password));
route('post', `${V}/customer/password-reset/request`, ({ body }) => customerOrderFlow.requestPasswordReset(body?.email));
route('post', `${V}/customer/password-reset/verify`, ({ body }) => customerOrderFlow.resetPassword(body?.email, body?.code, body?.password));
app.use(`${V}/customer`, (req, _res, next) => {
  const token = (req.headers.authorization || '').replace(/^Bearer /, '');
  const payload = customerOrderFlow.verifyCustomerToken(token);
  if (!payload) return next(fail(401, 'Silakan masuk ke akun customer.'));
  req.customerId = payload.customerId;
  next();
});
route('get', `${V}/customer/account`, async ({ customerId }) => {
  await Promise.all(db.invoices
    .filter((invoice) => invoice.customerId === customerId && ['pending', 'overdue'].includes(invoice.status))
    .map(refreshInvoicePaymentStatus));
  const account = customerOrderFlow.getAccount(customerId);
  return {
    ...account,
    invoices: account.invoices.map(({ payToken, ...invoice }) => ({
      ...invoice,
      payUrl: invoice.status === 'paid' ? '' : `${PUBLIC_URL}/pay/${payToken}`,
    })),
  };
});
route('patch', `${V}/customer/account`, async ({ customerId, body }) => {
  const account = await customerOrderFlow.updateProfile(customerId, body);
  return {
    ...account,
    invoices: account.invoices.map(({ payToken, ...invoice }) => ({
      ...invoice,
      payUrl: invoice.status === 'paid' ? '' : `${PUBLIC_URL}/pay/${payToken}`,
    })),
  };
});
route('post', `${V}/customer/fulfillment-email/resend`, ({ customerId }) => customerOrderFlow.resendFulfillmentEmail(customerId));
// semua /api/v1 wajib login, kecuali notifikasi Midtrans (dicek pakai signature)
app.use(V, (req, res, next) => {
  if (req.path === '/midtrans/notification') return next();
  const [payload, sig] = (req.headers.authorization || '').replace(/^Bearer /, '').split('.');
  try {
    if (SECRET && payload && same(sig, sign(payload)) && JSON.parse(Buffer.from(payload, 'base64url')).exp > Date.now()) return next();
  } catch { }
  next(fail(401, 'Silakan login dulu.'));
});

route('get', `${V}/products`, productHandlers.list);
route('post', `${V}/products`, productHandlers.create);
route('put', `${V}/products/:id`, productHandlers.update);
route('delete', `${V}/products/:id`, productHandlers.remove);
route('get', `${V}/packages`, () => db.packages
  .filter((p) => (p.type || 'hosting') === 'hosting')
  .map((p) => ({ ...p, price: Number(p.price_start ?? p.price ?? p.priceStart ?? 0) })));
route('get', `${V}/customers`, () => db.customers.map((customer) => {
  const service = db.services.find((item) => item.customer_id === customer.id && item.hosting_account);
  const packageId = service?.packages_id || customer.packageId;
  return {
    ...customer,
    packageId,
    packageName: db.packages.find((product) => product.id === packageId)?.name,
    hostingAccount: service?.hosting_account || customer.hostingAccount || '',
    domainName: service?.domain_name || '',
    suspended: service ? isSuspended(service) : Boolean(customer.suspended),
  };
}));
route('post', `${V}/customers/:id/send-cpanel-credentials`, async ({ params, body }) => {
  const customer = find(db.customers, params.id, 'Pelanggan');
  const username = typeof body?.username === 'string' ? body.username.trim() : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  const message = typeof body?.message === 'string' ? body.message.trim() : '';
  if (!username || username.length > 128) throw fail(422, 'Username cPanel wajib diisi (maksimal 128 karakter).');
  if (!password || password.length > 256) throw fail(422, 'Password cPanel wajib diisi (maksimal 256 karakter).');
  if (message.length > 2000) throw fail(422, 'Pesan tambahan maksimal 2000 karakter.');
  try {
    await sendCpanelCredentialsEmail(customer, { username, password, message });
  } catch (error) {
    console.error(`Email kredensial cPanel gagal dikirim ke ${customer.email}: ${error.message}`);
    throw fail(502, `Email ke ${customer.email} gagal dikirim: ${error.message}`);
  }
  return { message: `Kredensial cPanel berhasil dikirim ke ${customer.email}.` };
});
route('post', `${V}/customers`, ({ body: b }) => {
  const errors = {};
  if (!b.name?.trim()) errors.name = 'Nama pelanggan wajib diisi.';
  if (!EMAIL.test(b.email || '')) errors.email = 'Format email tidak valid.';
  if (db.customers.some((customer) => customer.email.toLowerCase() === String(b.email || '').trim().toLowerCase())) errors.email = 'Email sudah terdaftar.';
  const product = db.packages.find((p) => p.id === b.packageId && (p.type || 'hosting') === 'hosting');
  if (!product) errors.packageId = 'Pilih paket hosting.';
  if (!b.hostingAccount?.trim()) errors.hostingAccount = 'Akun hosting wajib diisi.';
  if (Object.keys(errors).length) throw fail(422, 'Data pelanggan belum benar.', errors);
  const now = new Date();
  const c = {
    id: newId('CUST'),
    name: b.name.trim(),
    email: b.email.trim().toLowerCase(),
    phone: null,
    tipe: 'personal',
    createdAt: now.toISOString(),
    modifyAt: now.toISOString(),
  };
  const periodMonths = product.duration === '12 Bulan' ? 12 : 1;
  const periodEnd = new Date(now);
  periodEnd.setUTCMonth(periodEnd.getUTCMonth() + periodMonths);
  const service = {
    id: crypto.randomUUID(),
    customer_id: c.id,
    packages_id: product.id,
    status: 'unsuspend',
    billing_cycle: periodMonths === 12 ? 'yearly' : 'monthly',
    price: Number(product.price_start ?? product.price ?? 0),
    start_date: now.toISOString(),
    current_period_start: now.toISOString(),
    current_period_end: periodEnd.toISOString(),
    next_due_at: periodEnd.toISOString(),
    created_at: now.toISOString(),
    updated_at: now.toISOString(),
    domain_name: null,
    hosting_account: b.hostingAccount.trim(),
    provisioning_status: 'manual',
  };
  db.customers.push(c);
  db.services.push(service);
  save();
  return { ...c, packageId: product.id, packageName: product.name, hostingAccount: service.hosting_account };
});
route('patch', `${V}/customers/:id`, ({ params, body: b }) => {
  const customer = find(db.customers, params.id, 'Pelanggan');
  const service = db.services.find((item) => item.customer_id === customer.id && item.hosting_account);
  if (!service) throw fail(404, 'Layanan hosting pelanggan tidak ditemukan.');
  if (typeof b.domainName !== 'string') throw fail(422, 'Nama website tidak valid.');
  service.domain_name = b.domainName.trim() || null;
  service.updated_at = new Date().toISOString();
  save();
  return { ...customer, domainName: service.domain_name || '', hostingAccount: service.hosting_account };
});
route('get', `${V}/invoices`, ({ query }) => db.invoices.filter((i) => !query.status || i.status === query.status)
  .map((i) => ({ ...i, packageId: i.packagesId || i.packageId, customerName: cust(i.customerId)?.name, payUrl: payUrl(i) })).reverse());
route('post', `${V}/invoices`, ({ body: b }) => {
  const errors = {};
  if (!cust(b.customerId)) errors.customerId = 'Pelanggan belum dipilih.';
  if (!db.packages.some((product) => product.id === b.packageId)) errors.packageId = 'Pilih produk yang valid.';
  if (!(Number.isInteger(Number(b.amount)) && Number(b.amount) > 0)) errors.amount = 'Nominal harus bilangan bulat lebih dari 0.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.dueDate || '')) errors.dueDate = 'Tanggal jatuh tempo wajib diisi.';
  if (Object.keys(errors).length) throw fail(422, 'Data invoice belum benar.', errors);
  const inv = { id: newId('INV'), payToken: crypto.randomUUID(), customerId: b.customerId, packageId: b.packageId, packagesId: b.packageId, amount: Number(b.amount), dueDate: b.dueDate, status: 'pending', createdAt: new Date().toISOString() };
  const service = db.services.find((item) => item.customer_id === inv.customerId && item.packages_id === inv.packageId);
  db.invoices.push(inv);
  db.invoice_items.push({
    id: crypto.randomUUID(),
    invoice_id: inv.id,
    packages_id: inv.packageId,
    service_id: service?.id || null,
    amount: inv.amount,
    created_at: new Date().toISOString(),
  });
  db.reminders.push({ id: newId('REM'), customerId: inv.customerId, invoiceId: inv.id, dueDate: inv.dueDate, amount: inv.amount, status: 'pending' });
  save(); return inv;
});
route('patch', `${V}/invoices/:id`, async ({ params, body: b }) => {
  const inv = find(db.invoices, params.id, 'Invoice');
  if (b.dueDate !== undefined) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.dueDate)) throw fail(422, 'Tanggal jatuh tempo tidak valid.');
    inv.dueDate = b.dueDate;
    for (const reminder of db.reminders.filter((item) => item.invoiceId === inv.id)) reminder.dueDate = inv.dueDate;
  }
  if (b.status !== undefined) {
    if (!['pending', 'overdue', 'paid'].includes(b.status)) throw fail(422, 'Status invoice tidak valid.');
    if (b.status === 'paid' && inv.status !== 'paid') await markPaid(inv);
    else inv.status = b.status;
  }
  save();
  return inv;
});
route('patch', `${V}/invoices/:id/pay`, async ({ params }) => { const inv = find(db.invoices, params.id, 'Invoice'); await markPaid(inv); return inv; });
route('get', `${V}/reminders`, () => db.reminders.map((r) => ({ ...r, customerName: cust(r.customerId)?.name, email: cust(r.customerId)?.email })));
route('post', `${V}/reminders/:id/send`, async ({ params }) => { const r = find(db.reminders, params.id, 'Pengingat'); await sendReminder(r); return r; });
route('get', `${V}/suspend-logs`, () => db.logs);
route('get', `${V}/settings`, () => db.settings);
route('put', `${V}/settings`, ({ body: b }) => { // rahasia hanya dari .env, tidak disimpan
  db.settings = { ...b, cpanel: { ...b.cpanel, token: '' }, smtp: { ...b.smtp, password: '' }, whatsapp: { token: '' } }; save(); return db.settings;
});
route('get', `${V}/dashboard/summary`, () => {
  const sum = (list) => list.reduce((a, i) => a + i.amount, 0);
  const by = (s, list = db.invoices) => list.filter((i) => i.status === s);
  const months = [...new Set(db.invoices.map((i) => i.dueDate.slice(0, 7)))].sort().slice(-6);
  return {
    billed: sum(db.invoices), paid: sum(by('paid')), overdue: sum(by('overdue')), active: db.customers.filter((c) => !c.suspended).length,
    monthly: months.map((m) => { const l = db.invoices.filter((i) => i.dueDate.startsWith(m)); return { month: m, paid: sum(by('paid', l)) / 1e6, overdue: sum(by('overdue', l)) / 1e6 }; })
  };
});
route('get', `${V}/predictions`, () => []); // menunggu tim Data Science
route('get', `${V}/chatbot/history`, () => db.chat);
route('get', `${V}/chatbot/faqs`, async () => {
  if (!env.RAG_CHATBOT_URL) return ragData.faqs;
  let response;
  try {
    response = await fetch(faqServiceUrl(), { signal: AbortSignal.timeout(10000) });
  } catch (e) {
    console.error('Layanan chatbot tidak dapat dijangkau:', e.message);
    throw fail(503, 'Layanan chatbot tidak dapat dijangkau.');
  }
  let result;
  try { result = await response.json(); }
  catch { throw fail(502, 'Respons layanan chatbot tidak valid.'); }
  if (!response.ok) throw fail(response.status >= 500 ? 503 : response.status, result?.detail || 'FAQ tidak dapat dimuat.');
  if (!Array.isArray(result?.data)) throw fail(502, 'Format daftar FAQ dari layanan chatbot tidak valid.');
  return result.data;
});
route('post', `${V}/chatbot/faqs`, async ({ body }) => {
  const question = typeof body?.question === 'string' ? body.question.trim() : '';
  const answer = typeof body?.answer === 'string' ? body.answer.trim() : '';
  if (question.length < 3 || answer.length < 3) throw fail(422, 'Pertanyaan dan jawaban masing-masing minimal 3 karakter.');
  if (!env.RAG_CHATBOT_URL) throw fail(503, 'Untuk menambah FAQ, konfigurasi RAG_CHATBOT_URL ke layanan Python.');

  let response;
  try {
    response = await fetch(faqServiceUrl(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(env.ADMIN_API_KEY ? { 'X-Admin-Key': env.ADMIN_API_KEY } : {}),
      },
      body: JSON.stringify({
        question,
        answer,
        topic: typeof body.topic === 'string' ? body.topic.trim() : '',
        keywords: typeof body.keywords === 'string' ? body.keywords.trim() : '',
        synonyms: typeof body.synonyms === 'string' ? body.synonyms.trim() : '',
        related_faq: typeof body.related_faq === 'string' ? body.related_faq.trim() : '',
        variations: Array.isArray(body.variations) ? body.variations : [],
      }),
      signal: AbortSignal.timeout(20000),
    });
  } catch (e) {
    console.error('Gagal menambahkan FAQ ke layanan chatbot:', e.message);
    throw fail(503, 'Layanan chatbot tidak dapat dijangkau.');
  }
  let result;
  try { result = await response.json(); }
  catch { throw fail(502, 'Respons layanan chatbot tidak valid.'); }
  if (!response.ok) throw fail(response.status >= 500 ? 503 : response.status, result?.detail || 'FAQ gagal ditambahkan.');
  if (!result || typeof result !== 'object') throw fail(502, 'Format respons penambahan FAQ tidak valid.');
  return result;
});
route('post', `${V}/chatbot/messages`, async ({ body }) => {
  const text = typeof body?.message === 'string' ? body.message.trim() : '';
  if (!text) throw fail(422, 'Pesan tidak boleh kosong.');
  if (text.length > 500) throw fail(422, 'Pesan maksimal 500 karakter.');
  if (text.toLowerCase() === '/gagal') throw fail(503, 'Layanan chatbot sedang tidak tersedia. Pesanmu belum diproses, silakan coba lagi.');

  const createdAt = new Date().toISOString();
  const user = { id: newId('MSG'), role: 'user', text, createdAt };
  const answer = env.RAG_CHATBOT_URL
    ? await answerWithPython(text, createdAt)
    : { ...answerWithRag(text), createdAt };
  const bot = { id: newId('MSG'), role: 'bot', ...answer };
  db.chat.push(user, bot);
  save();
  return { user, bot };
});

// ---------- Midtrans Snap (sandbox) ----------
route('get', '/pay/:token', async ({ params }, res) => {
  const inv = db.invoices.find((i) => i.payToken === params.token);
  if (!inv) throw fail(404, 'Tagihan tidak ditemukan.');
  if (inv.status === 'paid') return res.send('Tagihan ini sudah lunas. Terima kasih!');
  const c = cust(inv.customerId);
  const midtransUrl = env.MIDTRANS_IS_PRODUCTION === 'true' && env.MIDTRANS_LIVE_CONFIRMED === 'true'
    ? 'https://app.midtrans.com/snap/v1/transactions'
    : 'https://app.sandbox.midtrans.com/snap/v1/transactions';
  const midtransOrderId = `${inv.id}_${Date.now()}`;
  inv.midtransOrderId = midtransOrderId;
  save();
  await flush();
  const r = await fetch(midtransUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: `Basic ${Buffer.from(`${env.MIDTRANS_SERVER_KEY}:`).toString('base64')}` },
    body: JSON.stringify({ transaction_details: { order_id: midtransOrderId, gross_amount: inv.amount }, customer_details: { first_name: c.name, email: c.email } }),
  });
  const body = await r.json();
  if (!r.ok) throw fail(502, `Midtrans: ${body.error_messages?.join(', ') || r.status}`);
  let redirectUrl;
  try { redirectUrl = new URL(body.redirect_url); }
  catch { throw fail(502, 'URL pembayaran dari Midtrans tidak valid.'); }
  const allowedHosts = env.MIDTRANS_IS_PRODUCTION === 'true' && env.MIDTRANS_LIVE_CONFIRMED === 'true'
    ? ['app.midtrans.com']
    : ['app.sandbox.midtrans.com'];
  if (redirectUrl.protocol !== 'https:' || !allowedHosts.includes(redirectUrl.hostname)) {
    throw fail(502, 'URL pembayaran dari Midtrans tidak valid.');
  }
  res.redirect(redirectUrl.toString());
});
route('post', '/api/v1/midtrans/notification', async ({ body: b }, res) => {
  const key = env.MIDTRANS_SERVER_KEY;
  const sig = crypto.createHash('sha512').update(`${b.order_id}${b.status_code}${b.gross_amount}${key}`).digest('hex');
  if (!key || sig !== b.signature_key) throw fail(403, 'Signature tidak valid.');
  const inv = db.invoices.find((i) => i.id === String(b.order_id).split('_')[0]);
  const ok = b.transaction_status === 'settlement' || (b.transaction_status === 'capture' && b.fraud_status === 'accept');
  if (inv && ok && Number(b.gross_amount) === inv.amount) await markPaid(inv);
  await flush();
  res.status(200).json({ status: 'success' });
});

app.use((e, req, res, next) => res.status(e.status || 500).json({ status: 'fail', message: e.message, errors: e.errors }));
app.listen(PORT, () => { console.log(`API jalan di :${PORT} (suspend ${DRY ? 'SIMULASI' : 'ASLI'})`); tick(); setInterval(tick, 60_000); });
