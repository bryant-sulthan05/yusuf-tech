import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import express from 'express';
import { app, mapPythonResponse } from './app.js';
import { createPaymentRouter, createSnapClient } from './payments.js';
import {
  calculateTypingDelay,
  classifyGreeting,
  createWahaWebhookRouter,
  extractIncomingChatId,
  extractIncomingText,
  getGreetingOrClosingReply,
  shouldHandleWahaMessage,
} from './whatsapp-waha.js';

let server;
let baseUrl;

before(async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

test('serves RAG chatbot messages and persists history for the process lifetime', async () => {
  const historyResponse = await fetch(`${baseUrl}/api/v1/chatbot/history`);
  assert.equal(historyResponse.status, 200);
  assert.deepEqual((await historyResponse.json()).data, []);

  const messageResponse = await fetch(`${baseUrl}/api/v1/chatbot/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'Berapa harga hosting per bulan?' }),
  });
  const payload = await messageResponse.json();
  assert.equal(messageResponse.status, 201);
  assert.equal(payload.data.bot.intent, 'IN_SCOPE_FAQ');
  assert.ok(payload.data.bot.text.includes('Rp35.000'));

  const savedHistory = await fetch(`${baseUrl}/api/v1/chatbot/history`);
  assert.equal((await savedHistory.json()).data.length, 2);
});

test('rejects empty chatbot messages', async () => {
  const response = await fetch(`${baseUrl}/api/v1/chatbot/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: '  ' }),
  });
  const payload = await response.json();

  assert.equal(response.status, 422);
  assert.equal(payload.status, 'fail');
  assert.match(payload.message, /tidak boleh kosong/i);
});

test('adapts Python chatbot answers to the frontend response contract', () => {
  const bot = mapPythonResponse({
    status: 'OWNER_HANDOFF',
    answer: 'Silakan hubungi owner.',
    matched: false,
    score: 0.21,
    faq_id: null,
    sources: [],
    owner_whatsapp_link: 'https://wa.me/6281383601632',
  }, '2026-12-08T00:00:00.000Z');

  assert.equal(bot.intent, 'OWNER_HANDOFF');
  assert.equal(bot.confidence, 0.21);
  assert.equal(bot.ownerWhatsappLink, 'https://wa.me/6281383601632');
  assert.equal(bot.createdAt, '2026-12-08T00:00:00.000Z');
});

test('WAHA accepts direct user text and ignores messages from groups or the account itself', () => {
  const directMessage = {
    payload: { id: 'wamid-1', from: '6281234567890@c.us', fromMe: false, body: 'Berapa harga hosting?' },
  };

  assert.equal(shouldHandleWahaMessage(directMessage), true);
  assert.equal(extractIncomingText(directMessage), 'Berapa harga hosting?');
  assert.equal(shouldHandleWahaMessage({ payload: { from: '123@g.us', fromMe: false } }), false);
  assert.equal(shouldHandleWahaMessage({ payload: { from: '6281234567890@c.us', fromMe: true } }), false);
  assert.equal(extractIncomingChatId({
    payload: {
      from: '6285353723420@lid',
      _data: { id: { remote: '6281234567890@c.us' } },
    },
  }), '6281234567890@c.us');
});

test('calculates typing delay from answer length and caps it at 20 seconds', () => {
  assert.equal(calculateTypingDelay(''), 1);
  assert.equal(calculateTypingDelay('a'.repeat(250)), 11);
  assert.equal(calculateTypingDelay('a'.repeat(500)), 20);
  assert.equal(calculateTypingDelay('a'.repeat(500), 10), 10);
});

test('classifies Islamic salam, ordinary greetings, and closing messages', () => {
  assert.equal(classifyGreeting('Assalamualaikum'), 'salam');
  assert.equal(classifyGreeting('Assalamu alaikum wr wb'), 'salam');
  assert.equal(classifyGreeting('selamat pagi'), 'greeting');
  assert.equal(classifyGreeting('halo kak'), 'greeting');
  assert.equal(classifyGreeting('makasih kak'), 'closing');
  assert.equal(classifyGreeting('mantap'), 'closing');
  assert.equal(classifyGreeting('oke siap'), 'closing');
  assert.equal(classifyGreeting('harga domain .com berapa?'), 'none');

  assert.match(getGreetingOrClosingReply('selamat pagi').reply, /Selamat pagi kak, apa yang bisa kami bantu\?/);
  assert.match(getGreetingOrClosingReply('makasih').reply, /Sama-sama kak/);
  assert.match(getGreetingOrClosingReply('mantap').reply, /Terima kasih kak/);
});

test('WAHA replies to ordinary greeting and closing messages without querying RAG', async () => {
  let ragCalled = false;
  const sentMessages = [];
  const testApp = express();
  testApp.use(express.json());
  testApp.use(createWahaWebhookRouter({
    getAnswer: async () => {
      ragCalled = true;
      return 'Owner handoff';
    },
    markSeen: async () => { },
    setPresence: async () => { },
    sleep: async () => { },
    sendText: async (_chatId, text) => {
      sentMessages.push(text);
    },
  }));

  const testServer = testApp.listen(0, '127.0.0.1');
  await new Promise((resolve) => testServer.once('listening', resolve));
  try {
    const base = `http://127.0.0.1:${testServer.address().port}/api/v1/whatsapp/webhook`;
    await fetch(base, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: 'message',
        payload: { id: 'greeting-test', from: '6281234567890@c.us', fromMe: false, body: 'selamat pagi' },
      }),
    });
    await fetch(base, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: 'message',
        payload: { id: 'closing-test', from: '6281234567890@c.us', fromMe: false, body: 'makasih kak' },
      }),
    });
    assert.equal(ragCalled, false);
    assert.equal(sentMessages[0], 'Selamat pagi kak, apa yang bisa kami bantu?');
    assert.match(sentMessages[1], /Sama-sama kak/);
  } finally {
    await new Promise((resolve, reject) => testServer.close((error) => error ? reject(error) : resolve()));
  }
});

test('WAHA answers Islamic salam without querying RAG', async () => {
  let sentText;
  let ragCalled = false;
  const testApp = express();
  testApp.use(express.json());
  testApp.use(createWahaWebhookRouter({
    getAnswer: async () => {
      ragCalled = true;
      return 'Unexpected RAG response';
    },
    markSeen: async () => { },
    setPresence: async () => { },
    sleep: async () => { },
    sendText: async (_chatId, text) => { sentText = text; },
  }));

  const testServer = testApp.listen(0, '127.0.0.1');
  await new Promise((resolve) => testServer.once('listening', resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${testServer.address().port}/api/v1/whatsapp/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: 'message',
        payload: { id: 'salam-test', from: '6281234567890@c.us', fromMe: false, body: 'Assalamualaikum' },
      }),
    });
    assert.equal(response.status, 200);
    assert.equal(ragCalled, false);
    assert.match(sentText, /Waalaikumsalam/);
  } finally {
    await new Promise((resolve, reject) => testServer.close((error) => error ? reject(error) : resolve()));
  }
});

test('WAHA uses JavaScript RAG when the Python service URL is not configured', async () => {
  const configuredRagUrl = process.env.RAG_CHATBOT_URL;
  delete process.env.RAG_CHATBOT_URL;

  let sentText;
  const testApp = express();
  testApp.use(express.json());
  testApp.use(createWahaWebhookRouter({
    markSeen: async () => { },
    setPresence: async () => { },
    sleep: async () => { },
    sendText: async (_chatId, text) => { sentText = text; },
  }));

  const testServer = testApp.listen(0, '127.0.0.1');
  await new Promise((resolve) => testServer.once('listening', resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${testServer.address().port}/api/v1/whatsapp/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: 'message',
        payload: {
          id: 'javascript-rag-fallback-test',
          from: '6281234567890@c.us',
          fromMe: false,
          body: 'Berapa harga hosting per bulan?',
        },
      }),
    });

    assert.equal(response.status, 200);
    assert.match(sentText, /Rp35\.000/);
  } finally {
    if (configuredRagUrl === undefined) delete process.env.RAG_CHATBOT_URL;
    else process.env.RAG_CHATBOT_URL = configuredRagUrl;
    await new Promise((resolve, reject) => testServer.close((error) => error ? reject(error) : resolve()));
  }
});

test('WAHA webhook replies to the sender without requiring a configured customer chat ID', async () => {
  let sentChatId;
  let sentText;
  const actions = [];
  const delays = [];
  const testApp = express();
  testApp.use(express.json());
  testApp.use(createWahaWebhookRouter({
    getAnswer: async () => 'a'.repeat(250),
    markSeen: async (chatId) => actions.push(['seen', chatId]),
    setPresence: async (chatId, presence) => actions.push([presence, chatId]),
    sleep: async (milliseconds) => delays.push(milliseconds),
    sendText: async (chatId, text) => {
      sentChatId = chatId;
      sentText = text;
    },
  }));

  const testServer = testApp.listen(0, '127.0.0.1');
  await new Promise((resolve) => testServer.once('listening', resolve));
  const testUrl = `http://127.0.0.1:${testServer.address().port}/api/v1/whatsapp/webhook`;

  try {
    const response = await fetch(testUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: 'message',
        payload: {
          id: 'wamid-auto-sender',
          from: '6281234567890@c.us',
          fromMe: false,
          body: 'Berapa harga domain .com?',
        },
      }),
    });
    assert.equal(response.status, 200);
    assert.equal(sentChatId, '6281234567890@c.us');
    assert.equal(sentText, 'a'.repeat(250));
    assert.deepEqual(delays, [1000, 11000]);
    assert.deepEqual(actions, [
      ['seen', '6281234567890@c.us'],
      ['typing', '6281234567890@c.us'],
      ['paused', '6281234567890@c.us'],
    ]);
  } finally {
    await new Promise((resolve, reject) => testServer.close((error) => error ? reject(error) : resolve()));
  }
});

async function withPaymentRouter(router, run) {
  const testApp = express();
  testApp.use(express.json());
  testApp.use('/api/v1/payments', router);
  const paymentServer = testApp.listen(0, '127.0.0.1');
  await new Promise((resolve) => paymentServer.once('listening', resolve));
  const url = `http://127.0.0.1:${paymentServer.address().port}/api/v1/payments`;
  try {
    await run(url);
  } finally {
    await new Promise((resolve, reject) => paymentServer.close((error) => error ? reject(error) : resolve()));
  }
}

function createTestOrderFlow() {
  const orders = new Map();
  const getOrder = (orderId) => orders.get(orderId) || { id: orderId, amount: 35000 };
  return {
    createOrder: async (body, id) => {
      if (!body?.name?.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email || '')) {
        throw Object.assign(new Error('Nama dan email wajib diisi.'), { status: 422 });
      }
      if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(body.domainName || '')) {
        throw Object.assign(new Error('Domain tidak valid.'), { status: 422 });
      }
      const domainOrder = body.packageId === 'PKG-DOMAIN';
      const product = {
        id: domainOrder ? 'PKG-DOMAIN' : 'PKG-HOSTING',
        name: domainOrder ? 'Domain .com' : 'Hosting Basic',
        priceStart: domainOrder ? 160000 : 35000,
        duration: domainOrder ? '12 Bulan' : '1 Bulan',
      };
      const order = { id, amount: product.priceStart, name: body.name, email: body.email };
      orders.set(id, order);
      return {
        order,
        product,
        itemName: `${product.name} - ${body.domainName || 'example.test'} (${product.duration})`,
        checkoutSecret: 'test-checkout-secret',
      };
    },
    getOrder,
    getAuthorizedOrder: (orderId, secret) => {
      if (secret !== 'test-checkout-secret') throw Object.assign(new Error('Invalid checkout secret.'), { status: 403 });
      return getOrder(orderId);
    },
    updatePayment: async () => ({ paymentStatus: 'paid', invoiceId: 'INV-1', emailStatus: 'sent', customerToken: 'test-customer-token' }),
    markCreationFailed: async () => { },
  };
}

const checkoutBody = { name: 'Yusuf Test', email: 'yusuf@example.com', packageId: 'PKG-HOSTING', domainName: 'yusuf.example', accountMode: 'new', password: 'secure-password' };

test('creates a Snap transaction with server-owned price and valid Midtrans redirect URL', async () => {
  let receivedParams;
  const router = createPaymentRouter({
    frontendUrl: 'https://yusuftech.example/',
    orderFlow: createTestOrderFlow(),
    snapClientFactory: () => ({
      createTransaction: async (params) => {
        receivedParams = params;
        return { redirect_url: 'https://app.sandbox.midtrans.com/snap/v2/test-token' };
      },
    }),
  });

  await withPaymentRouter(router, async (url) => {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...checkoutBody, amount: 1 }),
    });
    const payload = await response.json();

    assert.equal(response.status, 201);
    assert.match(payload.data.orderId, /^YT-\d{13}-[a-f0-9]{8}$/);
    assert.equal(payload.data.redirectUrl, 'https://app.sandbox.midtrans.com/snap/v2/test-token');
    assert.equal(receivedParams.transaction_details.gross_amount, 35000);
    assert.equal(receivedParams.item_details[0].price, 35000);
    assert.equal(receivedParams.customer_details.email, 'yusuf@example.com');
    assert.equal(receivedParams.callbacks.finish, 'https://yusuftech.example/pembayaran');
  });
});

test('rejects invalid payment details before contacting Midtrans', async () => {
  let contactedMidtrans = false;
  const router = createPaymentRouter({
    orderFlow: createTestOrderFlow(),
    snapClientFactory: () => ({
      createTransaction: async () => {
        contactedMidtrans = true;
        throw new Error('Should not be called');
      },
    }),
  });

  await withPaymentRouter(router, async (url) => {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Yusuf', email: 'invalid' }),
    });
    assert.equal(response.status, 422);
    assert.equal(contactedMidtrans, false);
  });
});

test('reports missing Midtrans Server Key without making a transaction', async () => {
  const router = createPaymentRouter({
    orderFlow: createTestOrderFlow(),
    snapClientFactory: () => createSnapClient({}),
  });

  await withPaymentRouter(router, async (url) => {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(checkoutBody),
    });
    const payload = await response.json();
    assert.equal(response.status, 503);
    assert.match(payload.message, /MIDTRANS_SERVER_KEY/);
  });
});

test('returns only the verified Midtrans status for a matching order and amount', async () => {
  const router = createPaymentRouter({
    orderFlow: createTestOrderFlow(),
    snapClientFactory: () => ({
      transaction: {
        status: async (orderId) => ({
          order_id: orderId,
          gross_amount: '35000.00',
          transaction_status: 'settlement',
          fraud_status: 'accept',
        }),
      },
    }),
  });

  await withPaymentRouter(router, async (url) => {
    const response = await fetch(`${url}/YT-1234567890123-ab12cd34/status`, { headers: { 'X-Checkout-Secret': 'test-checkout-secret' } });
    const payload = await response.json();
    assert.equal(response.status, 200);
    assert.equal(payload.data.transactionStatus, 'settlement');
    assert.equal(payload.data.fraudStatus, 'accept');

    const invalidResponse = await fetch(`${url}/not-a-valid-order/status`);
    assert.equal(invalidResponse.status, 422);
  });
});

test('requires a checkout secret before checking payment status', async () => {
  let contactedMidtrans = false;
  const router = createPaymentRouter({
    orderFlow: createTestOrderFlow(),
    snapClientFactory: () => ({
      transaction: {
        status: async () => {
          contactedMidtrans = true;
          return {};
        },
      },
    }),
  });

  await withPaymentRouter(router, async (url) => {
    const response = await fetch(`${url}/YT-1234567890123-ab12cd34/status`);
    assert.equal(response.status, 403);
    assert.equal(contactedMidtrans, false);
  });
});

test('accepts a notification only when the Midtrans-verified order and amount match', async () => {
  const router = createPaymentRouter({
    orderFlow: createTestOrderFlow(),
    snapClientFactory: () => ({
      transaction: {
        notification: async () => ({
          order_id: 'YT-1234567890123-ab12cd34',
          gross_amount: '35000.00',
          transaction_status: 'settlement',
        }),
      },
    }),
  });

  await withPaymentRouter(router, async (url) => {
    const response = await fetch(`${url}/notification`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ order_id: 'YT-1234567890123-ab12cd34' }),
    });
    assert.equal(response.status, 200);
  });
});

test('routes verified renewal-invoice notifications through the shared Midtrans webhook', async () => {
  let invoiceNotification;
  const router = createPaymentRouter({
    orderFlow: createTestOrderFlow(),
    handleInvoiceNotification: async (transaction) => {
      invoiceNotification = transaction;
      return true;
    },
    snapClientFactory: () => ({
      transaction: {
        notification: async () => ({
          order_id: 'INV-123_1710000000000',
          gross_amount: '99000.00',
          transaction_status: 'settlement',
        }),
      },
    }),
  });

  await withPaymentRouter(router, async (url) => {
    const response = await fetch(`${url}/notification`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ order_id: 'INV-123_1710000000000' }),
    });
    assert.equal(response.status, 200);
    assert.equal(invoiceNotification.transaction_status, 'settlement');
  });
});

test('treats placeholder MIDTRANS_SERVER_KEY as not configured', async () => {
  const router = createPaymentRouter({
    orderFlow: createTestOrderFlow(),
    snapClientFactory: () => createSnapClient({ MIDTRANS_SERVER_KEY: 'SB-Mid-server-ISI_KEY_SANDBOX' }),
  });

  await withPaymentRouter(router, async (url) => {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(checkoutBody),
    });
    const payload = await response.json();
    assert.equal(response.status, 503);
    assert.match(payload.message, /MIDTRANS_SERVER_KEY/);
  });
});

test('returns 503 with clear message when Midtrans rejects Server Key with 401', async () => {
  const router = createPaymentRouter({
    orderFlow: createTestOrderFlow(),
    snapClientFactory: () => ({
      createTransaction: async () => {
        const err = new Error('Midtrans API is returning API error. HTTP status code: 401.');
        err.httpStatusCode = 401;
        err.ApiResponse = { error: 'Unauthorized' };
        throw err;
      },
    }),
  });

  await withPaymentRouter(router, async (url) => {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(checkoutBody),
    });
    const payload = await response.json();
    assert.equal(response.status, 503);
    assert.match(payload.message, /401/);
  });
});

test('returns 404 when Midtrans reports transaction not found on status check', async () => {
  const router = createPaymentRouter({
    orderFlow: createTestOrderFlow(),
    snapClientFactory: () => ({
      transaction: {
        status: async () => {
          const err = new Error('Transaction does not exist.');
          err.httpStatusCode = 404;
          throw err;
        },
      },
    }),
  });

  await withPaymentRouter(router, async (url) => {
    const response = await fetch(`${url}/YT-1234567890123-ab12cd34/status`, { headers: { 'X-Checkout-Secret': 'test-checkout-secret' } });
    assert.equal(response.status, 404);
  });
});

test('passes enabled_payments to Midtrans when a specific paymentMethod is selected and rejects unknown methods', async () => {
  let receivedParams;
  const router = createPaymentRouter({
    frontendUrl: 'https://yusuftech.example/',
    orderFlow: createTestOrderFlow(),
    snapClientFactory: () => ({
      createTransaction: async (params) => {
        receivedParams = params;
        return { redirect_url: 'https://app.sandbox.midtrans.com/snap/v2/test-token' };
      },
    }),
  });

  await withPaymentRouter(router, async (url) => {
    const okRes = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...checkoutBody, paymentMethod: 'qris' }),
    });
    assert.equal(okRes.status, 201);
    assert.deepEqual(receivedParams.enabled_payments, ['other_qris']);

    const badRes = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...checkoutBody, paymentMethod: 'crypto' }),
    });
    assert.equal(badRes.status, 422);
  });
});

test('creates a Snap transaction for domain checkout with server-owned extension price', async () => {
  let receivedParams;
  const router = createPaymentRouter({
    frontendUrl: 'https://yusuftech.example/',
    orderFlow: createTestOrderFlow(),
    snapClientFactory: () => ({
      createTransaction: async (params) => {
        receivedParams = params;
        return { redirect_url: 'https://app.sandbox.midtrans.com/snap/v2/test-domain-token' };
      },
    }),
  });

  await withPaymentRouter(router, async (url) => {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Yusuf Test',
        email: 'yusuf@example.com',
        packageId: 'PKG-DOMAIN',
        accountMode: 'new',
        password: 'secure-password',
        domainName: 'tokoku.com',
      }),
    });
    const payload = await response.json();
    assert.equal(response.status, 201);
    assert.equal(receivedParams.transaction_details.gross_amount, 160000);
    assert.equal(receivedParams.item_details[0].name, 'Domain .com - tokoku.com (12 Bulan)');
    assert.equal(payload.data.redirectUrl, 'https://app.sandbox.midtrans.com/snap/v2/test-domain-token');

    const badDomain = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Yusuf Test',
        email: 'yusuf@example.com',
        packageId: 'PKG-DOMAIN',
        accountMode: 'new',
        password: 'secure-password',
        domainName: 'toko ku!.com',
      }),
    });
    assert.equal(badDomain.status, 422);
  });
});
