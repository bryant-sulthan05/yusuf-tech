import cors from 'cors';
import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { answerWithRag } from '../ai-engineer/rag.js';
import ragData from '../ai-engineer/ragData.js';
import { createWahaWebhookRouter } from './whatsapp-waha.js';

const app = express();
const allowedOrigins = new Set(
  (process.env.CORS_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
);
const chatHistory = [];
let nextMessageId = 1;

export function mapPythonResponse(result, createdAt = new Date().toISOString()) {
  const intentByStatus = {
    ANSWERED: 'IN_SCOPE_FAQ',
    SAPAAN: 'GREETING',
    PENUTUP: 'CLOSING',
    OUT_OF_CONTEXT: 'OUT_OF_CONTEXT',
    OWNER_HANDOFF: 'OWNER_HANDOFF',
  };
  const topics = (result.sources || []).map((source) => ({
    id: source.faq_id,
    category: source.topic || source.question || source.faq_id,
  }));
  return {
    id: `MSG-${nextMessageId++}`,
    role: 'bot',
    text: result.answer,
    intent: intentByStatus[result.status] || 'OUT_OF_CONTEXT',
    confidence: Number(result.score) || 0,
    source: result.faq_id || result.sources?.[0]?.faq_id || result.status,
    topics,
    mode: result.matched ? 'tfidf_extractive' : result.status.toLowerCase(),
    ...(result.status === 'OWNER_HANDOFF' && {
      ownerWhatsappLink: result.owner_whatsapp_link || ragData.alerts.ownerWhatsappLink,
      ownerWhatsappNumber: ragData.alerts.ownerWhatsappNumber,
    }),
    createdAt,
  };
}

app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.has(origin)) return callback(null, true);
    return callback(new Error('Origin tidak diizinkan oleh konfigurasi CORS.'));
  },
}));
app.use(express.json({
  limit: '16kb',
  verify: (req, _res, buffer) => {
    req.rawBody = buffer;
  },
}));
app.use(createWahaWebhookRouter());

app.get('/health', (_req, res) => {
  res.json({ status: 'success', data: { service: 'chatbot-backend' } });
});

app.get('/api/v1/chatbot/history', (_req, res) => {
  res.json({ status: 'success', data: chatHistory });
});

const backendDir = path.dirname(fileURLToPath(import.meta.url));
const extraFaqPath = path.resolve(backendDir, '../ai-engineer/chatbot-service/faq_tambahan.json');

app.get('/api/v1/chatbot/faqs', async (_req, res) => {
  const ragUrl = process.env.RAG_CHATBOT_URL;
  if (ragUrl) {
    try {
      const response = await fetch(ragUrl.replace(/\/api\/v1\/chat$/, '/api/v1/faq'), {
        signal: AbortSignal.timeout(10000),
      });
      if (response.ok) {
        const result = await response.json();
        return res.json({ status: 'success', data: result.data || [] });
      }
    } catch (_error) {
      // Fallback membaca faq_tambahan.json bila layanan Python tidak aktif
    }
  }
  try {
    const content = await fs.readFile(extraFaqPath, 'utf8');
    res.json({ status: 'success', data: JSON.parse(content || '[]') });
  } catch (error) {
    if (error.code === 'ENOENT') return res.json({ status: 'success', data: [] });
    console.error('Gagal membaca FAQ tambahan:', error);
    return res.status(500).json({ status: 'fail', message: 'FAQ tambahan tidak dapat dibaca.' });
  }
});

app.post('/api/v1/chatbot/faqs', async (req, res) => {
  const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
  const answer = typeof req.body?.answer === 'string' ? req.body.answer.trim() : '';
  const topic = typeof req.body?.topic === 'string' ? req.body.topic.trim() : '';
  const keywords = typeof req.body?.keywords === 'string' ? req.body.keywords.trim() : '';
  const synonyms = typeof req.body?.synonyms === 'string' ? req.body.synonyms.trim() : '';
  const related_faq = typeof req.body?.related_faq === 'string' ? req.body.related_faq.trim() : '';
  const variations = Array.isArray(req.body?.variations)
    ? req.body.variations.map((item) => String(item).trim()).filter(Boolean)
    : [];

  if (!question || question.length < 3 || !answer || answer.length < 3) {
    return res.status(422).json({
      status: 'fail',
      message: 'Pertanyaan minimal 3 karakter dan jawaban minimal 3 karakter wajib diisi.',
    });
  }

  const ragUrl = process.env.RAG_CHATBOT_URL;
  if (!ragUrl) {
    return res.status(503).json({ status: 'fail', message: 'Layanan chatbot belum dikonfigurasi.' });
  }

  try {
    const response = await fetch(ragUrl.replace(/\/api\/v1\/chat$/, '/api/v1/faq'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(process.env.ADMIN_API_KEY ? { 'X-Admin-Key': process.env.ADMIN_API_KEY } : {}),
      },
      body: JSON.stringify({ question, answer, topic, keywords, synonyms, related_faq, variations }),
      signal: AbortSignal.timeout(20000),
    });
    const result = await response.json();
    if (!response.ok) {
      return res.status(response.status >= 500 ? 503 : response.status).json({
        status: 'fail',
        message: result.detail || 'FAQ gagal ditambahkan.',
      });
    }
    return res.status(201).json({ status: 'success', data: result });
  } catch (error) {
    console.error('Gagal menambahkan FAQ ke layanan chatbot:', error);
    return res.status(503).json({ status: 'fail', message: 'Layanan chatbot tidak dapat dijangkau.' });
  }
});

app.post('/api/v1/chatbot/messages', async (req, res) => {
  if (typeof req.body?.message !== 'string' || !req.body.message.trim()) {
    return res.status(422).json({ status: 'fail', message: 'Pesan tidak boleh kosong.' });
  }

  const text = req.body.message.trim();
  if (text.length > 500) {
    return res.status(422).json({ status: 'fail', message: 'Pesan maksimal 500 karakter.' });
  }
  if (text.toLowerCase() === '/gagal') {
    return res.status(503).json({
      status: 'fail',
      message: 'Layanan chatbot sedang tidak tersedia. Pesanmu belum diproses, silakan coba lagi.',
    });
  }

  const createdAt = new Date().toISOString();
  const user = { id: `MSG-${nextMessageId++}`, role: 'user', text, createdAt };
  let bot;
  if (process.env.RAG_CHATBOT_URL) {
    let response;
    try {
      response = await fetch(process.env.RAG_CHATBOT_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: text }),
        signal: AbortSignal.timeout(20000),
      });
    } catch (error) {
      console.error('Python chatbot service tidak dapat dijangkau:', error);
      return res.status(503).json({
        status: 'fail',
        message: 'Layanan chatbot sedang tidak tersedia. Pastikan chatbot Python berjalan lalu coba lagi.',
      });
    }

    let result;
    try {
      result = await response.json();
    } catch (error) {
      console.error('Respons Python chatbot bukan JSON yang valid:', error);
      return res.status(502).json({ status: 'fail', message: 'Respons layanan chatbot tidak valid.' });
    }
    if (!response.ok) {
      const message = typeof result.detail === 'string'
        ? result.detail
        : 'Layanan chatbot gagal memproses pesan.';
      return res.status(response.status >= 500 ? 503 : response.status).json({ status: 'fail', message });
    }
    bot = mapPythonResponse(result, createdAt);
  } else {
    bot = {
      id: `MSG-${nextMessageId++}`,
      role: 'bot',
      ...answerWithRag(text),
      createdAt,
    };
  }
  chatHistory.push(user, bot);
  return res.status(201).json({ status: 'success', data: { user, bot } });
});

app.use((error, _req, res, _next) => {
  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({ status: 'fail', message: 'Format JSON request tidak valid.' });
  }
  if (error.type === 'entity.too.large') {
    return res.status(413).json({ status: 'fail', message: 'Ukuran request terlalu besar.' });
  }
  console.error(error);
  return res.status(500).json({ status: 'fail', message: 'Terjadi kesalahan di server.' });
});

export { app };
