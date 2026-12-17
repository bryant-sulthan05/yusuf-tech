import assert from 'node:assert/strict';
import test from 'node:test';
import { createCustomerOrderFlow } from './customer-orders.js';

function createFixture({ sendAccountActivationEmail } = {}) {
  const db = {
    packages: [
      { id: 'PKG-HOST', name: 'Hosting Basic', type: 'hosting', price_start: 35000, duration: '1 Bulan', price_next: 40000 },
      { id: 'PKG-DOM', name: 'Domain .com', type: 'domain', price_start: 160000, duration: '12 Bulan', price_next: 170000 },
    ],
    customers: [],
    services: [],
    invoices: [],
    invoice_items: [],
    reminders: [],
    customer_auth: [],
    customer_orders: [],
    customer_activations: [],
  };
  let id = 0;
  let emailCount = 0;
  const flow = createCustomerOrderFlow({
    db,
    save: () => {},
    flush: async () => {},
    newId: (prefix) => `${prefix}-${++id}`,
    authSecret: 'test-secret-with-enough-entropy',
    sendFulfillmentEmail: async () => { emailCount += 1; },
    sendAccountActivationEmail,
  });
  return { db, flow, get emailCount() { return emailCount; } };
}

const signup = {
  name: 'Customer Test',
  email: 'customer@example.com',
  phone: '08123456789',
  password: 'secure-password',
  accountMode: 'new',
  packageId: 'PKG-HOST',
  domainName: 'customer.example',
};

test('creates a pending order using database price and stores only a password hash', async () => {
  const { db, flow } = createFixture();
  const result = await flow.createOrder({ ...signup, amount: 1 }, 'YT-1234567890123-ab12cd34');

  assert.equal(result.order.amount, 35000);
  assert.equal(result.product.id, 'PKG-HOST');
  assert.equal(result.order.payment_status, 'pending');
  assert.equal(result.order.email, 'customer@example.com');
  assert.equal(result.order.password_hash.length, 128);
  assert.equal(result.order.password_hash.includes(signup.password), false);
  assert.equal(db.customer_orders.length, 1);
  assert.equal(flow.getAuthorizedOrder(result.order.id, result.checkoutSecret), result.order);
  assert.throws(() => flow.getAuthorizedOrder(result.order.id, 'wrong-secret'), (error) => error.status === 403);
  await assert.rejects(
    () => flow.createOrder(signup, 'YT-1234567890124-ab12cd34'),
    (error) => error.status === 409,
  );
});

test('allows hosting checkout without a domain and reuses an existing customer account', async () => {
  const { db, flow } = createFixture();
  const signupOrder = await flow.createOrder(signup, 'YT-1234567890123-ab12cd34');
  await flow.updatePayment(signupOrder.order.id, {
    gross_amount: '35000.00',
    transaction_status: 'settlement',
  });

  const existingOrder = await flow.createOrder({
    accountMode: 'existing',
    email: signup.email,
    password: signup.password,
    packageId: 'PKG-HOST',
    domainName: '',
  }, 'YT-1234567890124-ab12cd34');

  assert.equal(existingOrder.order.customer_id, db.customers[0].id);
  assert.equal(existingOrder.order.domain_name, '');
  assert.equal(existingOrder.order.password_hash, null);
});

test('activates a legacy customer only with the one-time code sent to their email', async () => {
  let deliveredCode;
  const { db, flow } = createFixture({
    sendAccountActivationEmail: async ({ customer, code }) => {
      assert.equal(customer.email, 'legacy@example.com');
      deliveredCode = code;
    },
  });
  db.customers.push({
    id: 'CUST-LEGACY',
    name: 'Legacy Customer',
    email: 'legacy@example.com',
  });

  const request = await flow.requestLegacyAccountActivation(' LEGACY@example.com ');
  assert.match(request.message, /kode aktivasi akan dikirim/);
  assert.match(deliveredCode, /^\d{6}$/);
  assert.notEqual(db.customer_activations[0].code_hash, deliveredCode);
  assert.equal(db.customer_auth.length, 0);

  await assert.rejects(
    () => flow.activateLegacyAccount('legacy@example.com', '000000', 'new-secure-password'),
    (error) => error.status === 422,
  );
  assert.equal(db.customer_activations[0].attempts, 1);

  const activated = await flow.activateLegacyAccount('legacy@example.com', deliveredCode, 'new-secure-password');
  assert.equal(activated.account.id, 'CUST-LEGACY');
  assert.equal(db.customer_auth.length, 1);
  assert.notEqual(db.customer_auth[0].password_hash, 'new-secure-password');
  assert.equal(db.customer_activations.length, 0);
  assert.equal((await flow.login('legacy@example.com', 'new-secure-password')).account.email, 'legacy@example.com');
  await assert.rejects(
    () => flow.activateLegacyAccount('legacy@example.com', deliveredCode, 'another-password'),
    (error) => error.status === 422,
  );
});

test('verified payment creates a customer, service, paid and renewal invoices idempotently', async () => {
  const fixture = createFixture();
  const { db, flow } = fixture;
  const result = await flow.createOrder(signup, 'YT-1234567890123-ab12cd34');
  const transaction = { gross_amount: '35000.00', transaction_status: 'settlement' };

  const first = await flow.updatePayment(result.order.id, transaction);
  const second = await flow.updatePayment(result.order.id, transaction);
  assert.equal(first.paymentStatus, 'paid');
  assert.ok(first.customerToken);
  assert.equal(second.invoiceId, first.invoiceId);
  assert.equal(db.customers.length, 1);
  assert.equal(db.customer_auth.length, 1);
  assert.equal(db.services.length, 1);
  assert.equal(db.services[0].status, 'unsuspend');
  assert.equal(db.services[0].provisioning_status, 'simulated');
  assert.equal(db.invoices.length, 2);
  assert.equal(db.invoices[0].status, 'paid');
  assert.equal(db.invoices[1].amount, 40000);
  assert.equal(db.invoices[1].status, 'pending');
  assert.equal(db.invoice_items.length, 2);
  assert.equal(db.reminders.length, 1);
  assert.equal(fixture.emailCount, 1);

  const login = await flow.login(signup.email, signup.password);
  const tokenData = flow.verifyCustomerToken(login.token);
  assert.equal(tokenData.customerId, db.customers[0].id);
  await assert.rejects(() => flow.login(signup.email, 'wrong-password'), (error) => error.status === 401);
  const account = flow.getAccount(tokenData.customerId);
  assert.equal(account.invoices.length, 2);
  assert.equal(account.services[0].domainName, 'customer.example');
});

test('records domain fulfillment as manual and rejects mismatched paid amount', async () => {
  const { db, flow } = createFixture();
  const result = await flow.createOrder({
    ...signup,
    packageId: 'PKG-DOM',
    domainName: 'customer.com',
  }, 'YT-1234567890124-ab12cd34');

  await assert.rejects(
    () => flow.updatePayment(result.order.id, { gross_amount: '1.00', transaction_status: 'settlement' }),
    (error) => error.status === 422,
  );
  const paid = await flow.updatePayment(result.order.id, { gross_amount: '160000.00', transaction_status: 'settlement' });
  assert.equal(paid.paymentStatus, 'paid');
  assert.equal(db.services[0].status, 'pending');
  assert.equal(db.services[0].provisioning_status, 'manual_registration');
  assert.equal(db.services[0].hosting_account, null);
});
