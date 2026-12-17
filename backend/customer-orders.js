import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(crypto.scrypt);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DOMAIN = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const PAID_STATUSES = new Set(['settlement', 'capture']);
const TERMINAL_STATUSES = new Set(['deny', 'cancel', 'expire', 'refund', 'chargeback']);
const PERSISTED_ORDER_ARRAYS = [
  'customers',
  'services',
  'invoices',
  'invoice_items',
  'reminders',
  'customer_auth',
  'customer_orders',
  'customer_password_resets',
];

function fail(status, message) {
  return Object.assign(new Error(message), { status });
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left || ''));
  const b = Buffer.from(String(right || ''));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = await scrypt(password, salt, 64);
  return { salt, hash: derived.toString('hex') };
}

async function passwordMatches(password, account) {
  const derived = await scrypt(password, account.password_salt, 64);
  return safeEqual(derived.toString('hex'), account.password_hash);
}

function toProduct(product) {
  return {
    id: product.id,
    name: product.name,
    type: product.type || 'hosting',
    priceStart: Number(product.price_start ?? product.price ?? 0),
    duration: product.duration || '',
    priceNext: product.price_next == null ? null : Number(product.price_next),
    description: product.description || '',
  };
}

function addMonths(date, months) {
  const result = new Date(date);
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
  result.setUTCDate(Math.min(day, lastDay));
  return result;
}

function dateOnly(date) {
  return date.toISOString().slice(0, 10);
}

function makeUsername(customerId) {
  return `sim${customerId.replace(/[^a-z0-9]/gi, '').slice(-10).toLowerCase()}`.slice(0, 16);
}

export function createCustomerOrderFlow({
  db,
  save,
  flush,
  newId,
  authSecret,
  sendFulfillmentEmail = async () => {},
  sendAccountActivationEmail = async () => {},
  sendPasswordResetEmail = async () => {},
}) {
  db.customer_password_resets ||= [];
  const persist = async () => {
    save();
    await flush();
  };

  const signToken = (payload) => {
    if (!authSecret) throw fail(503, 'AUTH_SECRET belum dikonfigurasi untuk akun customer.');
    const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const signature = crypto.createHmac('sha256', authSecret).update(encoded).digest('base64url');
    return `${encoded}.${signature}`;
  };

  const verifyCustomerToken = (token) => {
    const [encoded, signature] = String(token || '').split('.');
    if (!authSecret || !encoded || !signature) return null;
    try {
      const expected = crypto.createHmac('sha256', authSecret).update(encoded).digest('base64url');
      if (!safeEqual(signature, expected)) return null;
      const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
      if (payload.role !== 'customer' || payload.expiresAt <= Date.now()) return null;
      return payload;
    } catch {
      return null;
    }
  };

  const customerToken = (customerId) => signToken({
    role: 'customer',
    customerId,
    expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000,
  });

  const activationCodeHash = (customerId, code) => crypto
    .createHmac('sha256', authSecret)
    .update(`${customerId}:${code}`)
    .digest('hex');

  const getOrder = (orderId) => db.customer_orders.find((order) => order.id === orderId)
    || (() => { throw fail(404, 'Pesanan tidak ditemukan.'); })();

  const getProduct = (productId) => {
    const product = db.packages.find((item) => item.id === productId);
    if (!product || !['hosting', 'domain'].includes(product.type || 'hosting')) {
      throw fail(422, 'Produk tidak tersedia.');
    }
    const mapped = toProduct(product);
    if (!Number.isSafeInteger(mapped.priceStart) || mapped.priceStart <= 0) {
      throw fail(422, 'Harga produk belum dikonfigurasi dengan benar.');
    }
    return { ...product, ...mapped };
  };

  function checkDomainAvailability(domainName) {
    const normalized = typeof domainName === 'string' ? domainName.trim().toLowerCase() : '';
    if (!DOMAIN.test(normalized)) throw fail(422, 'Masukkan nama domain lengkap yang valid, misalnya tokoku.id.');
    const now = Date.now();
    const unavailable = db.services.some((service) => {
      if (String(service.domain_name || '').trim().toLowerCase() !== normalized) return false;
      if (['cancelled', 'canceled', 'terminated', 'expired'].includes(String(service.status || '').toLowerCase())) return false;
      return !service.current_period_end || Date.parse(service.current_period_end) > now;
    });
    return { domainName: normalized, available: !unavailable };
  }

  async function createOrder(body, orderId, customerToken = '') {
    const tokenPayload = customerToken ? verifyCustomerToken(customerToken) : null;
    if (customerToken && !tokenPayload) throw fail(401, 'Sesi customer berakhir. Silakan masuk kembali.');
    const sessionCustomer = tokenPayload && db.customers.find((item) => item.id === tokenPayload.customerId);
    if (tokenPayload && (!sessionCustomer || !db.customer_auth.some((item) => item.id === sessionCustomer.id))) {
      throw fail(401, 'Akun customer tidak ditemukan. Silakan masuk kembali.');
    }
    const accountMode = sessionCustomer ? 'existing' : body?.accountMode;
    const name = sessionCustomer?.name || (typeof body?.name === 'string' ? body.name.trim() : '');
    const email = sessionCustomer?.email?.trim().toLowerCase() || (typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '');
    const phone = sessionCustomer?.phone || (typeof body?.phone === 'string' ? body.phone.trim() : '');
    const password = typeof body?.password === 'string' ? body.password : '';
    const customerType = body?.customerType || 'personal';
    const domainName = typeof body?.domainName === 'string' ? body.domainName.trim().toLowerCase() : '';
    const productId = typeof body?.packageId === 'string' ? body.packageId : '';
    const product = getProduct(productId);

    if (!authSecret) throw fail(503, 'Login customer belum dikonfigurasi di backend.');
    if (!EMAIL.test(email) || email.length > 254) throw fail(422, 'Alamat email tidak valid.');
    if (product.type === 'domain' && !DOMAIN.test(domainName)) {
      throw fail(422, 'Masukkan nama domain lengkap yang valid, misalnya tokoku.id.');
    }
    if (product.type === 'domain' && !checkDomainAvailability(domainName).available) {
      throw fail(409, 'Alamat domain sudah tersedia.');
    }
    if (product.type === 'hosting' && domainName && !DOMAIN.test(domainName)) {
      throw fail(422, 'Masukkan nama domain lengkap yang valid, misalnya tokoku.id.');
    }
    if (!['new', 'existing'].includes(accountMode)) throw fail(422, 'Jenis akun customer tidak valid.');
    if (!sessionCustomer && (password.length < 8 || password.length > 256)) throw fail(422, 'Password harus terdiri dari 8 sampai 256 karakter.');
    if (accountMode === 'new' && (!name || name.length > 100)) throw fail(422, 'Nama lengkap wajib diisi.');
    if (accountMode === 'new' && !['personal', 'company'].includes(customerType)) throw fail(422, 'Pilih jenis customer perorangan atau PT.');

    let customerId = null;
    let passwordCredentials = {};
    if (sessionCustomer) {
      customerId = sessionCustomer.id;
    } else if (accountMode === 'existing') {
      const account = db.customer_auth.find((item) => item.email.toLowerCase() === email);
      if (!account || !(await passwordMatches(password, account))) {
        throw fail(401, 'Email atau password customer salah.');
      }
      customerId = account.id;
    } else {
      const emailInUse = db.customer_auth.some((item) => item.email.toLowerCase() === email)
        || db.customers.some((item) => item.email.toLowerCase() === email)
        || db.customer_orders.some((item) => item.email.toLowerCase() === email
          && item.account_mode === 'new'
          && item.payment_status === 'pending');
      if (emailInUse) {
        throw fail(409, 'Email sudah terdaftar atau memiliki pesanan yang belum selesai. Gunakan akun terdaftar atau email lain.');
      }
      passwordCredentials = await hashPassword(password);
    }

    const checkoutSecret = crypto.randomBytes(32).toString('base64url');
    const order = {
      id: orderId,
      name: accountMode === 'new' ? name : db.customers.find((item) => item.id === customerId)?.name || email.split('@')[0],
      email,
      phone,
      package_id: product.id,
      product_type: product.type,
      domain_name: domainName,
      account_mode: accountMode,
      customer_type: accountMode === 'new' ? customerType : null,
      customer_id: customerId,
      password_hash: passwordCredentials.hash || null,
      password_salt: passwordCredentials.salt || null,
      checkout_secret_hash: sha256(checkoutSecret),
      amount: product.priceStart,
      payment_status: 'pending',
      created_at: new Date().toISOString(),
      paid_at: null,
      invoice_id: null,
      service_id: null,
      fulfillment_email_status: 'pending',
    };

    db.customer_orders.push(order);
    try {
      await persist();
    } catch (error) {
      db.customer_orders.splice(db.customer_orders.indexOf(order), 1);
      throw error;
    }

    return {
      order,
      checkoutSecret,
      product,
      itemName: `${product.name} - ${domainName} (${product.duration || 'durasi belum diatur'})`,
    };
  }

  function getAuthorizedOrder(orderId, checkoutSecret) {
    const order = getOrder(orderId);
    if (!checkoutSecret || !safeEqual(order.checkout_secret_hash, sha256(checkoutSecret))) {
      throw fail(403, 'Akses status pesanan tidak valid. Masuk dengan akun customer untuk melihat invoice.');
    }
    return order;
  }

  async function fulfillPaidOrder(order) {
    if (order.invoice_id && order.customer_id) return;

    const snapshots = Object.fromEntries(PERSISTED_ORDER_ARRAYS.map((key) => [key, structuredClone(db[key])]));
    try {
      let customer;
      if (order.account_mode === 'new') {
        const duplicate = db.customer_auth.some((item) => item.email.toLowerCase() === order.email)
          || db.customers.some((item) => item.email.toLowerCase() === order.email);
        if (duplicate) throw fail(409, 'Email sudah mempunyai akun customer. Hubungi admin untuk menyelesaikan pesanan.');

        customer = {
          id: newId('CUST'),
          name: order.name,
          email: order.email,
          phone: order.phone || null,
          tipe: order.customer_type || 'personal',
          createdAt: new Date().toISOString(),
          modifyAt: new Date().toISOString(),
        };
        db.customers.push(customer);
        db.customer_auth.push({
          id: customer.id,
          email: customer.email,
          password_hash: order.password_hash,
          password_salt: order.password_salt,
          created_at: new Date().toISOString(),
        });
        order.customer_id = customer.id;
      } else {
        customer = db.customers.find((item) => item.id === order.customer_id);
        if (!customer) throw fail(409, 'Akun customer untuk pesanan tidak ditemukan.');
      }

      const product = getProduct(order.package_id);
      const now = new Date();
      const periodMonths = product.duration === '12 Bulan' || product.type === 'domain' ? 12 : 1;
      const periodEnd = addMonths(now, periodMonths);
      const serviceId = crypto.randomUUID();
      const invoiceId = newId('INV');
      const dueDate = dateOnly(now);
      const service = {
        id: serviceId,
        customer_id: customer.id,
        packages_id: product.id,
        status: product.type === 'hosting' ? 'unsuspend' : 'pending',
        billing_cycle: periodMonths === 12 ? 'yearly' : 'monthly',
        price: order.amount,
        start_date: now.toISOString(),
        current_period_start: now.toISOString(),
        current_period_end: periodEnd.toISOString(),
        next_due_at: periodEnd.toISOString(),
        created_at: now.toISOString(),
        updated_at: now.toISOString(),
        domain_name: order.domain_name,
        hosting_account: product.type === 'hosting' ? makeUsername(customer.id) : null,
        provisioning_status: product.type === 'hosting' ? 'simulated' : 'manual_registration',
      };
      const invoice = {
        id: invoiceId,
        payToken: crypto.randomUUID(),
        customerId: customer.id,
        packageId: product.id,
        packagesId: product.id,
        amount: order.amount,
        dueDate,
        status: 'paid',
        createdAt: now.toISOString(),
        paidAt: now.toISOString(),
      };
      const nextInvoice = {
        id: newId('INV'),
        payToken: crypto.randomUUID(),
        customerId: customer.id,
        packageId: product.id,
        packagesId: product.id,
        amount: product.priceNext || product.priceStart,
        dueDate: dateOnly(periodEnd),
        status: 'pending',
        createdAt: now.toISOString(),
        paidAt: null,
      };

      db.services.push(service);
      db.invoices.push(invoice, nextInvoice);
      db.invoice_items.push(
        { id: crypto.randomUUID(), invoice_id: invoice.id, packages_id: product.id, service_id: serviceId, amount: order.amount, created_at: now.toISOString() },
        { id: crypto.randomUUID(), invoice_id: nextInvoice.id, packages_id: product.id, service_id: serviceId, amount: nextInvoice.amount, created_at: now.toISOString() },
      );
      db.reminders.push({
        id: newId('REM'),
        customerId: customer.id,
        invoiceId: nextInvoice.id,
        dueDate: nextInvoice.dueDate,
        amount: nextInvoice.amount,
        status: 'pending',
      });

      order.payment_status = 'paid';
      order.paid_at = now.toISOString();
      order.invoice_id = invoice.id;
      order.service_id = serviceId;
      order.password_hash = null;
      order.password_salt = null;
      await persist();
    } catch (error) {
      for (const key of PERSISTED_ORDER_ARRAYS) db[key] = snapshots[key];
      throw error;
    }
  }

  async function updatePayment(orderId, transaction) {
    const order = getOrder(orderId);
    if (Number(transaction.gross_amount) !== Number(order.amount)) {
      throw fail(422, 'Nominal pembayaran tidak cocok dengan pesanan.');
    }

    const paid = PAID_STATUSES.has(transaction.transaction_status)
      && (transaction.transaction_status !== 'capture' || transaction.fraud_status === 'accept');
    if (paid) {
      await fulfillPaidOrder(order);
      if (order.fulfillment_email_status === 'pending') {
        try {
          await sendFulfillmentEmail({
            order,
            customer: db.customers.find((item) => item.id === order.customer_id),
            invoice: db.invoices.find((item) => item.id === order.invoice_id),
            service: db.services.find((item) => item.id === order.service_id),
          });
          order.fulfillment_email_status = 'sent';
        } catch (error) {
          order.fulfillment_email_status = 'failed';
          console.error('Email pemenuhan pesanan gagal dikirim:', error.message);
        }
        await persist();
      }
    } else if (TERMINAL_STATUSES.has(transaction.transaction_status) && order.payment_status !== 'paid') {
      order.payment_status = 'cancelled';
      await persist();
    }

    return {
      paymentStatus: order.payment_status,
      invoiceId: order.invoice_id,
      emailStatus: order.fulfillment_email_status,
      customerToken: order.payment_status === 'paid' && order.customer_id ? customerToken(order.customer_id) : null,
    };
  }

  async function login(emailInput, password) {
    const email = typeof emailInput === 'string' ? emailInput.trim().toLowerCase() : '';
    const account = db.customer_auth.find((item) => item.email.toLowerCase() === email);
    if (!account || typeof password !== 'string' || !(await passwordMatches(password, account))) {
      throw fail(401, 'Email atau password customer salah.');
    }
    const customer = db.customers.find((item) => item.id === account.id);
    if (!customer) throw fail(401, 'Akun customer tidak ditemukan.');
    return { token: customerToken(customer.id), account: { id: customer.id, name: customer.name, email: customer.email } };
  }

  async function resendFulfillmentEmail(customerId) {
    const order = db.customer_orders
      .filter((item) => item.customer_id === customerId
        && item.payment_status === 'paid'
        && item.fulfillment_email_status !== 'sent')
      .sort((a, b) => String(b.paid_at || '').localeCompare(String(a.paid_at || '')))[0];
    if (!order) throw fail(404, 'Tidak ada email pesanan yang perlu dikirim ulang.');

    try {
      await sendFulfillmentEmail({
        order,
        customer: db.customers.find((item) => item.id === customerId),
        invoice: db.invoices.find((item) => item.id === order.invoice_id),
        service: db.services.find((item) => item.id === order.service_id),
      });
      order.fulfillment_email_status = 'sent';
      await persist();
      return { message: 'Email invoice dan informasi pesanan berhasil dikirim ulang.' };
    } catch (error) {
      order.fulfillment_email_status = 'failed';
      await persist();
      throw fail(502, `Email belum berhasil dikirim: ${error.message}`);
    }
  }

  async function requestLegacyAccountActivation(emailInput) {
    const email = typeof emailInput === 'string' ? emailInput.trim().toLowerCase() : '';
    if (!authSecret) throw fail(503, 'AUTH_SECRET belum dikonfigurasi untuk aktivasi akun customer.');
    if (!EMAIL.test(email) || email.length > 254) throw fail(422, 'Alamat email tidak valid.');

    const customer = db.customers.find((item) => item.email?.trim().toLowerCase() === email);
    const alreadyActive = db.customer_auth.some((item) => item.email?.trim().toLowerCase() === email);
    if (!customer || alreadyActive) return { message: 'Jika email tersebut terdaftar sebagai akun lama, kode aktivasi akan dikirim.' };

    const now = Date.now();
    const existing = db.customer_activations.find((item) => item.customer_id === customer.id);
    if (existing && now - Date.parse(existing.requested_at) < 60_000) {
      return { message: 'Jika email tersebut terdaftar sebagai akun lama, kode aktivasi akan dikirim.' };
    }

    const code = String(crypto.randomInt(100_000, 1_000_000));
    const activation = {
      id: customer.id,
      customer_id: customer.id,
      code_hash: activationCodeHash(customer.id, code),
      expires_at: new Date(now + 10 * 60_000).toISOString(),
      requested_at: new Date(now).toISOString(),
      attempts: 0,
    };
    if (existing) {
      db.customer_activations.splice(db.customer_activations.indexOf(existing), 1, activation);
    } else {
      db.customer_activations.push(activation);
    }
    await persist();

    try {
      await sendAccountActivationEmail({ customer, code, expiresAt: activation.expires_at });
    } catch (error) {
      db.customer_activations = db.customer_activations.filter((item) => item.customer_id !== customer.id);
      await persist();
      console.error('Email aktivasi akun customer gagal dikirim:', error.message);
      throw fail(503, 'Email aktivasi belum dapat dikirim. Periksa konfigurasi email backend.');
    }

    return { message: 'Jika email tersebut terdaftar sebagai akun lama, kode aktivasi akan dikirim.' };
  }

  async function activateLegacyAccount(emailInput, codeInput, password) {
    const email = typeof emailInput === 'string' ? emailInput.trim().toLowerCase() : '';
    const code = typeof codeInput === 'string' ? codeInput.trim() : '';
    if (!authSecret) throw fail(503, 'AUTH_SECRET belum dikonfigurasi untuk aktivasi akun customer.');
    if (!EMAIL.test(email) || email.length > 254) throw fail(422, 'Alamat email tidak valid.');
    if (!/^\d{6}$/.test(code)) throw fail(422, 'Kode aktivasi tidak valid atau kedaluwarsa.');
    if (typeof password !== 'string' || password.length < 8 || password.length > 256) {
      throw fail(422, 'Password baru harus terdiri dari 8 sampai 256 karakter.');
    }

    const customer = db.customers.find((item) => item.email?.trim().toLowerCase() === email);
    const activation = customer && db.customer_activations.find((item) => item.customer_id === customer.id);
    if (!customer || !activation || Date.parse(activation.expires_at) <= Date.now() || activation.attempts >= 5) {
      throw fail(422, 'Kode aktivasi tidak valid atau kedaluwarsa.');
    }
    if (!safeEqual(activation.code_hash, activationCodeHash(customer.id, code))) {
      activation.attempts += 1;
      await persist();
      throw fail(422, 'Kode aktivasi tidak valid atau kedaluwarsa.');
    }
    if (db.customer_auth.some((item) => item.id === customer.id || item.email?.trim().toLowerCase() === email)) {
      throw fail(409, 'Akun customer sudah aktif. Silakan masuk.');
    }

    const credentials = await hashPassword(password);
    const account = {
      id: customer.id,
      email: customer.email.trim().toLowerCase(),
      password_hash: credentials.hash,
      password_salt: credentials.salt,
      created_at: new Date().toISOString(),
    };
    db.customer_auth.push(account);
    db.customer_activations = db.customer_activations.filter((item) => item.customer_id !== customer.id);
    try {
      await persist();
    } catch (error) {
      db.customer_auth = db.customer_auth.filter((item) => item.id !== customer.id);
      db.customer_activations.push(activation);
      throw error;
    }
    return login(email, password);
  }

  async function requestPasswordReset(emailInput) {
    const email = typeof emailInput === 'string' ? emailInput.trim().toLowerCase() : '';
    if (!authSecret) throw fail(503, 'Reset password belum dikonfigurasi di backend.');
    if (!EMAIL.test(email) || email.length > 254) throw fail(422, 'Alamat email tidak valid.');
    const account = db.customer_auth.find((item) => item.email?.trim().toLowerCase() === email);
    const customer = account && db.customers.find((item) => item.id === account.id);
    const message = 'Jika email terdaftar, kode OTP akan dikirim. Periksa inbox dan folder spam.';
    if (!account || !customer) return { message };

    const now = Date.now();
    const existing = db.customer_password_resets.find((item) => item.customer_id === customer.id);
    if (existing && now - Date.parse(existing.requested_at) < 60_000) return { message };
    const code = String(crypto.randomInt(100_000, 1_000_000));
    const reset = {
      id: customer.id,
      customer_id: customer.id,
      code_hash: activationCodeHash(customer.id, code),
      expires_at: new Date(now + 10 * 60_000).toISOString(),
      requested_at: new Date(now).toISOString(),
      attempts: 0,
    };
    if (existing) db.customer_password_resets.splice(db.customer_password_resets.indexOf(existing), 1, reset);
    else db.customer_password_resets.push(reset);
    await persist();
    try {
      await sendPasswordResetEmail({ customer, code, expiresAt: reset.expires_at });
    } catch (error) {
      db.customer_password_resets = db.customer_password_resets.filter((item) => item.customer_id !== customer.id);
      await persist();
      console.error('Email OTP reset password gagal dikirim:', error.message);
      throw fail(503, 'Email OTP belum dapat dikirim. Periksa konfigurasi email backend.');
    }
    return { message };
  }

  async function resetPassword(emailInput, codeInput, password) {
    const email = typeof emailInput === 'string' ? emailInput.trim().toLowerCase() : '';
    const code = typeof codeInput === 'string' ? codeInput.trim() : '';
    if (!authSecret) throw fail(503, 'Reset password belum dikonfigurasi di backend.');
    if (!EMAIL.test(email) || email.length > 254) throw fail(422, 'Alamat email tidak valid.');
    if (!/^\d{6}$/.test(code)) throw fail(422, 'Kode OTP tidak valid atau kedaluwarsa.');
    if (typeof password !== 'string' || password.length < 8 || password.length > 256) {
      throw fail(422, 'Password baru harus terdiri dari 8 sampai 256 karakter.');
    }
    const account = db.customer_auth.find((item) => item.email?.trim().toLowerCase() === email);
    const reset = account && db.customer_password_resets.find((item) => item.customer_id === account.id);
    if (!account || !reset || Date.parse(reset.expires_at) <= Date.now() || reset.attempts >= 5) {
      throw fail(422, 'Kode OTP tidak valid atau kedaluwarsa.');
    }
    if (!safeEqual(reset.code_hash, activationCodeHash(account.id, code))) {
      reset.attempts += 1;
      await persist();
      throw fail(422, 'Kode OTP tidak valid atau kedaluwarsa.');
    }
    const previousCredentials = { password_hash: account.password_hash, password_salt: account.password_salt };
    const credentials = await hashPassword(password);
    account.password_hash = credentials.hash;
    account.password_salt = credentials.salt;
    db.customer_password_resets = db.customer_password_resets.filter((item) => item.customer_id !== account.id);
    try {
      await persist();
    } catch (error) {
      Object.assign(account, previousCredentials);
      db.customer_password_resets.push(reset);
      throw error;
    }
    return { message: 'Password berhasil diperbarui. Silakan masuk menggunakan password baru.' };
  }

  async function updateProfile(customerId, body) {
    const customer = db.customers.find((item) => item.id === customerId);
    if (!customer) throw fail(401, 'Akun customer tidak ditemukan.');
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const phone = typeof body?.phone === 'string' ? body.phone.trim() : '';
    const customerType = body?.customerType === 'company' ? 'company' : body?.customerType === 'personal' ? 'personal' : '';
    if (!name || name.length > 100) throw fail(422, 'Nama harus diisi dan maksimal 100 karakter.');
    if (!customerType) throw fail(422, 'Jenis customer tidak valid.');
    const previous = { name: customer.name, phone: customer.phone, tipe: customer.tipe };
    customer.name = name;
    customer.phone = phone || null;
    customer.tipe = customerType;
    customer.modifyAt = new Date().toISOString();
    try {
      await persist();
    } catch (error) {
      Object.assign(customer, previous);
      throw error;
    }
    return getAccount(customerId);
  }

  function getAccount(customerId) {
    const customer = db.customers.find((item) => item.id === customerId);
    if (!customer) throw fail(401, 'Akun customer tidak ditemukan.');
    const invoices = db.invoices
      .filter((invoice) => invoice.customerId === customerId)
      .map((invoice) => {
        const item = db.invoice_items.find((entry) => entry.invoice_id === invoice.id);
        const service = item?.service_id ? db.services.find((entry) => entry.id === item.service_id) : null;
        const product = db.packages.find((entry) => entry.id === (item?.packages_id || invoice.packagesId || invoice.packageId));
        return {
          id: invoice.id,
          payToken: invoice.payToken,
          amount: Number(invoice.amount),
          dueDate: invoice.dueDate,
          status: invoice.status,
          createdAt: invoice.createdAt,
          productName: product?.name || 'Produk',
          domainName: service?.domain_name || '',
        };
      })
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    const services = db.services
      .filter((service) => service.customer_id === customerId)
      .map((service) => ({
        id: service.id,
        domainName: service.domain_name || '',
        status: service.status,
        provisioningStatus: service.provisioning_status,
        packageName: db.packages.find((product) => product.id === service.packages_id)?.name || 'Produk',
        nextDueAt: service.next_due_at,
      }));
    return {
      account: {
        id: customer.id,
        name: customer.name,
        email: customer.email,
        phone: customer.phone || '',
        customerType: ['company', 'pt'].includes(String(customer.tipe || '').toLowerCase()) ? 'company' : 'personal',
        companyName: ['company', 'pt'].includes(String(customer.tipe || '').toLowerCase()) ? customer.name : '',
      },
      invoices,
      services,
    };
  }

  return {
    checkDomainAvailability,
    catalog: () => db.packages.map(toProduct),
    createOrder,
    getOrder,
    getAuthorizedOrder,
    markCreationFailed: async (orderId) => {
      const order = getOrder(orderId);
      order.payment_status = 'failed';
      await persist();
    },
    updatePayment,
    login,
    resendFulfillmentEmail,
    requestLegacyAccountActivation,
    activateLegacyAccount,
    requestPasswordReset,
    resetPassword,
    updateProfile,
    verifyCustomerToken,
    getAccount,
  };
}
