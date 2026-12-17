import assert from 'node:assert/strict';
import test from 'node:test';
import { createProductHandlers } from './product-handlers.js';

function createFixture() {
  const db = { packages: [], customers: [], invoices: [] };
  let saves = 0;
  let sequence = 0;
  const handlers = createProductHandlers({
    db,
    save: () => { saves += 1; },
    newId: (prefix) => `${prefix}-${++sequence}`,
  });
  return { db, handlers, get saves() { return saves; } };
}

test('creates, lists, and updates hosting and domain products', async () => {
  const fixture = createFixture();
  const hosting = fixture.handlers.create({
    body: { name: 'Cloud Basic', type: 'hosting', priceStart: 35000, duration: '1 Bulan', priceNext: 40000, description: 'Paket awal' },
  });
  const domain = fixture.handlers.create({ body: { name: 'Domain .com', type: 'domain', priceStart: 160000, duration: '12 Bulan' } });

  assert.equal(hosting.type, 'hosting');
  assert.equal(hosting.priceStart, 35000);
  assert.equal(fixture.db.packages[0].price_start, 35000);
  assert.equal(fixture.db.packages[0].price_next, 40000);
  assert.equal(fixture.db.packages[0].description, 'Paket awal');
  assert.equal(domain.type, 'domain');
  assert.equal(domain.duration, '12 Bulan');
  assert.deepEqual(fixture.handlers.list(), [hosting, domain]);

  const updated = await fixture.handlers.update({
    params: { id: hosting.id },
    body: { name: 'Cloud Pro', type: 'hosting', priceStart: 75000, duration: '1 Bulan' },
  });
  assert.equal(updated.name, 'Cloud Pro');
  assert.equal(updated.price, 75000);
  assert.equal(fixture.db.packages[0].price_start, 75000);
  assert.equal(fixture.saves, 3);
});

test('rejects invalid products and protects products referenced by customers or invoices', async () => {
  const fixture = createFixture();
  assert.throws(
    () => fixture.handlers.create({ body: { name: ' ', type: 'other', priceStart: 0 } }),
    (error) => Boolean(error.status === 422 && error.errors.name && error.errors.type && error.errors.priceStart),
  );

  const product = fixture.handlers.create({ body: { name: 'Cloud Basic', type: 'hosting', priceStart: 35000 } });
  fixture.db.customers.push({ id: 'CUST-1', packageId: product.id });
  await assert.rejects(
    () => fixture.handlers.remove({ params: { id: product.id } }),
    (error) => error.status === 409,
  );
  await assert.rejects(
    () => fixture.handlers.update({
      params: { id: product.id },
      body: { name: 'Cloud Basic', type: 'domain', priceStart: 35000 },
    }),
    (error) => error.status === 409,
  );
  assert.equal(fixture.db.packages.length, 1);
});

test('removes an unreferenced product and returns not found for missing IDs', async () => {
  const fixture = createFixture();
  const product = fixture.handlers.create({ body: { name: 'Domain .id', type: 'domain', priceStart: 25000 } });

  assert.deepEqual(await fixture.handlers.remove({ params: { id: product.id } }), { id: product.id });
  assert.deepEqual(fixture.handlers.list(), []);
  await assert.rejects(
    () => fixture.handlers.remove({ params: { id: product.id } }),
    (error) => error.status === 404,
  );
});

test('uses database reference checks before deleting products', async () => {
  const db = { packages: [], customers: [], invoices: [] };
  const handlers = createProductHandlers({
    db,
    save: () => {},
    newId: () => 'PRD-1',
    hasReferences: async () => true,
  });
  const product = handlers.create({ body: { name: 'Hosting', type: 'hosting', priceStart: 35000 } });

  await assert.rejects(
    () => handlers.remove({ params: { id: product.id } }),
    (error) => error.status === 409,
  );
});

test('deletes only the requested product and restores state when persistence fails', async () => {
  const db = { packages: [], customers: [], invoices: [] };
  let deletedId;
  const handlers = createProductHandlers({
    db,
    save: () => {},
    newId: (prefix) => `${prefix}-1`,
    deleteProduct: async (id) => { deletedId = id; },
  });
  const product = handlers.create({ body: { name: 'Hosting', type: 'hosting', priceStart: 35000 } });

  await handlers.remove({ params: { id: product.id } });
  assert.equal(deletedId, product.id);
  assert.deepEqual(db.packages, []);

  const failingProduct = handlers.create({ body: { name: 'Domain', type: 'domain', priceStart: 25000 } });
  const failingHandlers = createProductHandlers({
    db,
    save: () => {},
    newId: () => 'PRD-FAIL',
    deleteProduct: async () => { throw new Error('database delete failed'); },
  });
  await assert.rejects(
    () => failingHandlers.remove({ params: { id: failingProduct.id } }),
    /database delete failed/,
  );
  assert.equal(db.packages.length, 1);
  assert.equal(db.packages[0].id, failingProduct.id);
});
