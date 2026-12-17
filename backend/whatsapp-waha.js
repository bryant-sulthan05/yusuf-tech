import crypto from 'node:crypto';
import express from 'express';
import { answerWithRag } from '../ai-engineer/rag.js';

const MAX_MESSAGE_LENGTH = 500;
const processedMessageIds = new Set();

export function calculateTypingDelay(text, maxSeconds = 20) {
  const length = String(text || '').length;
  return Math.min(maxSeconds, Math.max(1, 1 + (length / 25)));
}

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

const VOCATIVE_SUFFIX = '(?:\\s+(?:kak|kakak|min|admin|bang|bro|gan|sis|mas|mbak|om|ya|yaa|nih|deh|dong|banyak|banget|bgt))*';

export function getGreetingOrClosingReply(text) {
  const normalized = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!normalized) return null;

  if (new RegExp(`^(?:ass?alam|salamualaikum|assalamu alaikum|assalamualaikum)(?: warahmatullahi wabarakatuh| wr wb)?${VOCATIVE_SUFFIX}$`).test(normalized)) {
    return { type: 'salam', reply: 'Waalaikumsalam warahmatullahi wabarakatuh kak, apa yang bisa kami bantu?' };
  }

  const greetings = [
    ['(?:selamat )?pagi', 'Selamat pagi kak, apa yang bisa kami bantu?'],
    ['(?:selamat )?siang', 'Selamat siang kak, apa yang bisa kami bantu?'],
    ['(?:selamat )?sore', 'Selamat sore kak, apa yang bisa kami bantu?'],
    ['(?:selamat )?malam', 'Selamat malam kak, apa yang bisa kami bantu?'],
    ['(?:halo|hallo|hello|hi|hey|hai|permisi|punten|p)', 'Halo kak, apa yang bisa kami bantu?'],
  ];
  for (const [pattern, reply] of greetings) {
    if (new RegExp(`^${pattern}${VOCATIVE_SUFFIX}$`).test(normalized)) {
      return { type: 'greeting', reply };
    }
  }

  if (new RegExp(`^(?:(?:oke+|ok+|okay|okey|sip+|siap+|baik+) )*(?:makasih|maakasih|terima ?kasih|thanks|thank you|thx|tq|mksh|tengkyu|nuhun|matur nuwun)${VOCATIVE_SUFFIX}$`).test(normalized)) {
    return { type: 'closing', reply: 'Sama-sama kak! Jika ada yang ingin ditanyakan lagi seputar layanan kami, silakan chat ya.' };
  }

  if (new RegExp(`^(?:(?:oke+|ok+|sip+|siap+|baik+) )*(?:mantap+|mantul|keren|bagus|gokil|nice|good|top)${VOCATIVE_SUFFIX}(?: (?:makasih|terima ?kasih|thanks|thx)${VOCATIVE_SUFFIX})?$`).test(normalized)) {
    return { type: 'closing', reply: 'Terima kasih kak! Senang bisa membantu.' };
  }

  if (new RegExp(`^(?:oke+|ok+|okay|okey|sip+|siap+|baik+|noted|paham|mengerti)(?: (?:oke+|ok+|okay|okey|sip+|siap+|baik+|noted|paham|mengerti))*${VOCATIVE_SUFFIX}$`).test(normalized)) {
    return { type: 'closing', reply: 'Baik kak, terima kasih! Silakan kabari kami jika butuh bantuan lagi ya.' };
  }

  return null;
}

export function classifyGreeting(text) {
  return getGreetingOrClosingReply(text)?.type || 'none';
}

function truncateLogText(text) {
  const normalized = String(text || '').replace(/\s+/g, ' ').trim();
  return normalized.length > MAX_MESSAGE_LENGTH
    ? `${normalized.slice(0, MAX_MESSAGE_LENGTH)}...`
    : normalized;
}

export function extractIncomingText(message) {
  const payload = message?.payload || message;
  return (
    payload?.body
    || payload?.text?.body
    || payload?.text
    || payload?._data?.body
    || payload?.caption
    || ''
  );
}

export function shouldHandleWahaMessage(message) {
  const payload = message?.payload || message;
  const chatId = extractIncomingChatId(payload);
  return Boolean(
    !payload?.fromMe
    && !payload?._data?.fromMe
    && chatId
    && !chatId.endsWith('@g.us')
    && !chatId.endsWith('@newsletter')
    && chatId !== 'status@broadcast'
  );
}

export function extractIncomingChatId(message) {
  const payload = message?.payload || message;
  const data = payload?._data || {};

  const candidates = [
    payload?.chatId,
    payload?.from,
    payload?.sender?.id,
    payload?.fromId,
  ];

  const remote = data?.id?.remote;
  if (typeof remote === 'string' && remote && remote !== 'status@broadcast') {
    candidates.unshift(remote);
  }

  const dataFrom = data?.from;
  if (typeof dataFrom === 'string' && dataFrom) candidates.unshift(dataFrom);
  if (typeof dataFrom?.serialized === 'string' && dataFrom.serialized) candidates.unshift(dataFrom.serialized);
  if (typeof dataFrom?._serialized === 'string' && dataFrom._serialized) candidates.unshift(dataFrom._serialized);
  if (typeof dataFrom?.user === 'string' && dataFrom.user) {
    candidates.unshift(`${dataFrom.user}@${dataFrom.server === 'lid' ? 'lid' : 'c.us'}`);
  }

  return candidates.find((value) => typeof value === 'string' && value) || '';
}

function getWebhookPayload(req) {
  if (req.body?.payload) return req.body.payload;
  return req.body;
}

function verifyWebhookSecret(req) {
  const secret = process.env.WAHA_WEBHOOK_SECRET;
  if (!secret) return true;

  const hmac = req.get('x-webhook-hmac');
  if (hmac) {
    const rawBody = req.rawBody;
    if (!rawBody) return false;
    const expected = crypto.createHmac('sha512', secret).update(rawBody).digest('hex');
    const provided = Buffer.from(hmac, 'utf8');
    const calculated = Buffer.from(expected, 'utf8');
    return provided.length === calculated.length
      && crypto.timingSafeEqual(provided, calculated);
  }

  const apiKey = req.get('x-api-key');
  const webhookSecret = req.get('x-webhook-secret');
  const authorization = req.get('authorization');
  return apiKey === secret
    || webhookSecret === secret
    || authorization === `Bearer ${secret}`;
}

async function getRagAnswer(question) {
  const ragUrl = process.env.RAG_CHATBOT_URL;
  if (!ragUrl) {
    const result = answerWithRag(question);
    if (typeof result.text !== 'string' || !result.text.trim()) {
      throw new Error('RAG JavaScript memberikan jawaban kosong.');
    }
    return result.text.trim();
  }

  const response = await fetch(ragUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`Layanan RAG merespons dengan status ${response.status}.`);

  const result = await response.json();
  if (typeof result.answer !== 'string' || !result.answer.trim()) {
    throw new Error('Layanan RAG memberikan jawaban kosong.');
  }
  return result.answer.trim();
}

async function sendWahaText(chatId, text) {
  const baseUrl = (process.env.WAHA_BASE_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
  const session = process.env.WAHA_SESSION || 'default';
  const url = `${baseUrl}/api/sendText`;
  const headers = { 'Content-Type': 'application/json' };
  if (process.env.WAHA_API_KEY) headers['X-Api-Key'] = process.env.WAHA_API_KEY;

  const response = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({ session, chatId, text }),
    signal: AbortSignal.timeout(10000),
  });
  const responseText = await response.text();
  if (!response.ok) {
    throw new Error(`WAHA merespons dengan status ${response.status}: ${responseText}`);
  }
  console.info('[WAHA] Respons sendText:', {
    chatId,
    status: response.status,
    response: truncateLogText(responseText),
  });
}

async function wahaAction(endpoint, body) {
  const baseUrl = (process.env.WAHA_BASE_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
  const response = await fetch(`${baseUrl}${endpoint}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(process.env.WAHA_API_KEY ? { 'X-Api-Key': process.env.WAHA_API_KEY } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    const responseText = await response.text();
    throw new Error(`WAHA action merespons dengan status ${response.status}: ${responseText}`);
  }
}

async function markWahaSeen(chatId) {
  await wahaAction('/api/sendSeen', {
    session: process.env.WAHA_SESSION || 'default',
    chatId,
  });
}

async function setWahaPresence(chatId, presence) {
  await wahaAction(`/api/${encodeURIComponent(process.env.WAHA_SESSION || 'default')}/presence`, {
    chatId,
    presence,
  });
}

export function createWahaWebhookRouter(options = {}) {
  const router = express.Router();
  const getAnswer = options.getAnswer || getRagAnswer;
  const sendText = options.sendText || sendWahaText;
  const markSeen = options.markSeen || markWahaSeen;
  const setPresence = options.setPresence || setWahaPresence;
  const sleep = options.sleep || delay;

  const handleWebhook = async (req, res) => {
    if (!verifyWebhookSecret(req)) {
      return res.status(401).json({ status: 'fail', message: 'Webhook WAHA tidak sah.' });
    }

    const event = req.body?.event;
    if (event && event !== 'message' && event !== 'message.any') {
      return res.status(200).json({ status: 'success', data: { ignored: true } });
    }

    const payload = getWebhookPayload(req);
    if (!shouldHandleWahaMessage(payload)) {
      return res.status(200).json({ status: 'success', data: { ignored: true } });
    }

    const text = String(extractIncomingText(payload) || '').trim();
    if (!text) {
      return res.status(200).json({ status: 'success', data: { ignored: true } });
    }

    const greetingMatch = getGreetingOrClosingReply(text);

    const messageId = payload.id || payload.messageId;
    if (messageId && processedMessageIds.has(messageId)) {
      return res.status(200).json({ status: 'success', data: { ignored: true } });
    }
    if (messageId) {
      processedMessageIds.add(messageId);
      if (processedMessageIds.size > 5000) {
        processedMessageIds.delete(processedMessageIds.values().next().value);
      }
    }

    const chatId = extractIncomingChatId(payload);
    console.info('[WAHA] Pesan masuk:', {
      chatId,
      text: truncateLogText(text),
      payloadFrom: payload?.from,
      remote: payload?._data?.id?.remote,
    });

    try {
      await markSeen(chatId);
      console.info('[WAHA] Pesan ditandai dibaca:', chatId);
    } catch (error) {
      console.error('Gagal menandai pesan WhatsApp sebagai dibaca:', error);
    }
    await sleep(1000);

    let answer;
    if (greetingMatch) {
      answer = greetingMatch.reply;
    } else {
      try {
        answer = text.length > MAX_MESSAGE_LENGTH
          ? `Pesan maksimal ${MAX_MESSAGE_LENGTH} karakter. Silakan kirim pertanyaan yang lebih singkat.`
          : await getAnswer(text);
      } catch (error) {
        console.error('Gagal memproses pesan WhatsApp melalui RAG:', error);
        answer = 'Maaf, layanan chatbot sedang mengalami gangguan. Silakan coba lagi sebentar.';
      }
    }
    console.info('[WAHA] Jawaban:', {
      chatId,
      text: truncateLogText(answer),
    });

    const typingDelaySeconds = calculateTypingDelay(answer);
    try {
      await setPresence(chatId, 'typing');
      console.info('[WAHA] Menunjukkan status mengetik:', {
        chatId,
        seconds: Number(typingDelaySeconds.toFixed(1)),
      });
      await sleep(Math.round(typingDelaySeconds * 1000));
      await setPresence(chatId, 'paused');
    } catch (error) {
      console.error('Gagal mengatur status mengetik WAHA:', error);
      try {
        await setPresence(chatId, 'paused');
      } catch (_error) {
        // Tetap kirim balasan meskipun status typing tidak didukung instance WAHA.
      }
    }

    try {
      await sendText(chatId, answer);
      console.info('[WAHA] Balasan terkirim:', chatId);
    } catch (error) {
      console.error('Gagal mengirim balasan WhatsApp melalui WAHA:', error);
    }

    return res.status(200).json({ status: 'success', data: { received: true } });
  };

  router.post('/api/v1/whatsapp/webhook', handleWebhook);
  router.post('/webhooks/whatsapp', handleWebhook);

  return router;
}
