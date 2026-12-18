import express from 'express';
import midtransClient from 'midtrans-client';
import { randomUUID } from 'node:crypto';

const ORDER_ID_PATTERN = /^YT-\d{13}-[a-f0-9]{8}$/;
const PAYMENT_METHOD_MAP = {
  all: null,
  qris: ['other_qris'],
  va: ['bca_va', 'bni_va', 'bri_va', 'echannel', 'permata_va', 'other_va'],
  ewallet: ['gopay', 'shopeepay'],
  credit_card: ['credit_card'],
  cstore: ['alfamart', 'indomaret'],
};

function useProductionMidtrans(env) {
  return env.MIDTRANS_IS_PRODUCTION === 'true' && env.MIDTRANS_LIVE_CONFIRMED === 'true';
}

export function createSnapClient(env = process.env) {
  const serverKey = typeof env.MIDTRANS_SERVER_KEY === 'string' ? env.MIDTRANS_SERVER_KEY.trim() : '';
  if (!serverKey || serverKey.includes('ISI_KEY')) {
    const error = new Error('MIDTRANS_SERVER_KEY belum dikonfigurasi.');
    error.code = 'MIDTRANS_NOT_CONFIGURED';
    throw error;
  }

  // Gunakan Server Key Sandbox saat uji coba; ubah ke Production hanya setelah siap transaksi nyata.
  return new midtransClient.Snap({
    isProduction: useProductionMidtrans(env),
    serverKey,
  });
}

function paymentError(res, error, message) {
  if (error.code === 'MIDTRANS_NOT_CONFIGURED') {
    return res.status(503).json({ status: 'fail', message: error.message });
  }

  const applicationStatus = Number(error?.status);
  if (applicationStatus >= 400 && applicationStatus < 500) {
    return res.status(applicationStatus).json({ status: 'fail', message: error.message });
  }

  const statusCode = Number(error?.httpStatusCode);
  if (statusCode === 401) {
    console.error(message, 'Midtrans mengembalikan 401 Unauthorized.');
    return res.status(503).json({
      status: 'fail',
      message: 'Autentikasi Midtrans ditolak (401). Periksa MIDTRANS_SERVER_KEY dan MIDTRANS_IS_PRODUCTION di konfigurasi backend.',
    });
  }
  if (statusCode === 404) {
    return res.status(404).json({
      status: 'fail',
      message: 'Transaksi tidak ditemukan di Midtrans.',
    });
  }
  if (statusCode === 400) {
    const detail = Array.isArray(error?.ApiResponse?.error_messages)
      ? error.ApiResponse.error_messages.join(' ')
      : '';
    return res.status(422).json({
      status: 'fail',
      message: detail || 'Data transaksi ditolak oleh Midtrans.',
    });
  }

  console.error(message, error?.message || error);
  return res.status(502).json({ status: 'fail', message: 'Layanan pembayaran sedang bermasalah. Coba lagi nanti.' });
}

export function createPaymentRouter({
  snapClientFactory = createSnapClient,
  frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173',
  orderFlow,
  handleInvoiceNotification = async () => false,
} = {}) {
  const router = express.Router();

  router.get('/config', (_req, res) => {
    res.json({
      status: 'success',
      data: {
        clientKey: typeof process.env.MIDTRANS_CLIENT_KEY === 'string' ? process.env.MIDTRANS_CLIENT_KEY.trim() : '',
        isProduction: useProductionMidtrans(process.env),
      },
    });
  });

  router.post('/', async (req, res) => {
    const paymentMethod = req.body?.paymentMethod === undefined
      ? 'all'
      : (typeof req.body.paymentMethod === 'string' ? req.body.paymentMethod.trim() : '');
    if (!Object.hasOwn(PAYMENT_METHOD_MAP, paymentMethod)) {
      return res.status(422).json({
        status: 'fail',
        message: 'Metode pembayaran tidak valid.',
      });
    }
    if (!orderFlow) {
      return res.status(503).json({ status: 'fail', message: 'Alur pesanan customer belum dikonfigurasi.' });
    }

    let snap;
    try {
      snap = snapClientFactory();
    } catch (error) {
      return paymentError(res, error, 'Gagal menyiapkan pembayaran Midtrans:');
    }

    const isProduction = useProductionMidtrans(process.env);
    let callbackUrl;
    try {
      callbackUrl = new URL(frontendUrl);
    } catch (error) {
      console.error('FRONTEND_URL bukan URL yang valid:', error);
      return res.status(503).json({
        status: 'fail',
        message: 'FRONTEND_URL belum dikonfigurasi dengan URL yang valid.',
      });
    }
    const localSandboxUrl = !isProduction
      && callbackUrl.protocol === 'http:'
      && ['localhost', '127.0.0.1'].includes(callbackUrl.hostname);
    if (callbackUrl.protocol !== 'https:' && !localSandboxUrl) {
      return res.status(503).json({
        status: 'fail',
        message: 'FRONTEND_URL harus menggunakan HTTPS, kecuali localhost saat memakai Sandbox.',
      });
    }

    const orderId = `YT-${Date.now()}-${randomUUID().slice(0, 8)}`;
    let created;
    try {
      const customerToken = (req.headers.authorization || '').replace(/^Bearer /, '');
      created = await orderFlow.createOrder(req.body, orderId, customerToken);
    } catch (error) {
      return res.status(error.status || 500).json({ status: 'fail', message: error.message || 'Pesanan tidak dapat dibuat.' });
    }

    const enabledPayments = PAYMENT_METHOD_MAP[paymentMethod];
    const params = {
      transaction_details: {
        order_id: orderId,
        gross_amount: created.order.amount,
      },
      item_details: [{
        id: created.product.id,
        price: created.order.amount,
        quantity: 1,
        name: created.itemName,
      }],
      customer_details: {
        first_name: created.order.name,
        email: created.order.email,
      },
      ...(enabledPayments ? { enabled_payments: enabledPayments } : {}),
      callbacks: {
        finish: new URL('/pembayaran', callbackUrl.origin).toString(),
        unfinish: new URL('/pembayaran', callbackUrl.origin).toString(),
        error: new URL('/pembayaran', callbackUrl.origin).toString(),
      },
    };

    try {
      const transaction = await snap.createTransaction(params);
      const redirectUrl = new URL(transaction.redirect_url);
      const allowedHosts = useProductionMidtrans(process.env)
        ? ['app.midtrans.com']
        : ['app.sandbox.midtrans.com'];

      if (redirectUrl.protocol !== 'https:' || !allowedHosts.includes(redirectUrl.hostname)) {
        console.error('Midtrans mengembalikan URL pembayaran yang tidak diizinkan:', transaction.redirect_url);
        return res.status(502).json({ status: 'fail', message: 'URL pembayaran dari Midtrans tidak valid.' });
      }

      return res.status(201).json({
        status: 'success',
        data: {
          orderId,
          redirectUrl: redirectUrl.toString(),
          snapToken: transaction.token,
          checkoutSecret: created.checkoutSecret,
        },
      });
    } catch (error) {
      await orderFlow.markCreationFailed(orderId).catch((saveError) => {
        console.error('Gagal menyimpan status pembuatan transaksi:', saveError.message);
      });
      return paymentError(res, error, 'Gagal membuat transaksi Midtrans:');
    }
  });

  router.post('/notification', async (req, res) => {
    if (!orderFlow) {
      return res.status(503).json({ status: 'fail', message: 'Alur pesanan customer belum dikonfigurasi.' });
    }
    try {
      const transaction = await snapClientFactory().transaction.notification(req.body);

      if (transaction.order_id !== req.body?.order_id) {
        return res.status(422).json({ status: 'fail', message: 'Notifikasi transaksi tidak cocok.' });
      }

      if (!ORDER_ID_PATTERN.test(transaction.order_id)) {
        if (await handleInvoiceNotification(transaction)) return res.status(200).json({ status: 'success' });
        return res.status(422).json({ status: 'fail', message: 'Notifikasi tidak cocok dengan pesanan yang tersimpan.' });
      }

      const order = orderFlow.getOrder(transaction.order_id);
      if (Number(transaction.gross_amount) !== Number(order.amount)) {
        return res.status(422).json({ status: 'fail', message: 'Nominal notifikasi tidak cocok dengan pesanan.' });
      }
      await orderFlow.updatePayment(transaction.order_id, transaction);
      return res.status(200).json({ status: 'success' });
    } catch (error) {
      return paymentError(res, error, 'Gagal memverifikasi notifikasi Midtrans:');
    }
  });

  router.get('/:orderId/status', async (req, res) => {
    if (!ORDER_ID_PATTERN.test(req.params.orderId)) {
      return res.status(422).json({ status: 'fail', message: 'ID pesanan tidak valid.' });
    }
    if (!orderFlow) {
      return res.status(503).json({ status: 'fail', message: 'Alur pesanan customer belum dikonfigurasi.' });
    }

    try {
      const order = orderFlow.getAuthorizedOrder(req.params.orderId, req.get('x-checkout-secret'));
      const transaction = await snapClientFactory().transaction.status(req.params.orderId);
      if (transaction.order_id !== req.params.orderId || Number(transaction.gross_amount) !== Number(order.amount)) {
        return res.status(404).json({ status: 'fail', message: 'Transaksi tidak ditemukan.' });
      }

      const result = await orderFlow.updatePayment(req.params.orderId, transaction);
      return res.json({
        status: 'success',
        data: {
          orderId: transaction.order_id,
          transactionStatus: transaction.transaction_status,
          fraudStatus: transaction.fraud_status,
          paymentStatus: result.paymentStatus,
          invoiceId: result.invoiceId,
          emailStatus: result.emailStatus,
          customerToken: result.customerToken,
        },
      });
    } catch (error) {
      return paymentError(res, error, 'Gagal memeriksa status transaksi Midtrans:');
    }
  });

  return router;
}
