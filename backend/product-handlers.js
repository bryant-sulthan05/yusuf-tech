const TYPES = new Set(['hosting', 'domain']);
const DURATIONS = new Set(['1 Bulan', '12 Bulan']);

function apiError(status, message, errors) {
  return Object.assign(new Error(message), { status, errors });
}

function parseProduct(body) {
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const type = body?.type;
  const priceStart = Number(body?.priceStart ?? body?.price_start ?? body?.price);
  const durationValue = body?.duration ?? (type === 'domain' ? '12 Bulan' : '1 Bulan');
  const duration = typeof durationValue === 'string' ? durationValue.trim() : '';
  const priceNextValue = body?.priceNext ?? body?.price_next;
  const priceNext = priceNextValue === '' || priceNextValue == null ? null : Number(priceNextValue);
  const description = typeof body?.description === 'string' ? body.description.trim() : '';
  const errors = {};

  if (!name) errors.name = 'Nama produk wajib diisi.';
  else if (name.length > 120) errors.name = 'Nama produk maksimal 120 karakter.';
  if (!TYPES.has(type)) errors.type = 'Pilih jenis hosting atau domain.';
  if (!Number.isSafeInteger(priceStart) || priceStart <= 0) errors.priceStart = 'Harga awal harus berupa bilangan bulat lebih dari 0.';
  if (duration && !DURATIONS.has(duration)) errors.duration = 'Pilih durasi 1 Bulan atau 12 Bulan.';
  if (priceNext !== null && (!Number.isSafeInteger(priceNext) || priceNext <= 0)) errors.priceNext = 'Harga perpanjangan harus bilangan bulat lebih dari 0.';
  if (description.length > 1000) errors.description = 'Deskripsi maksimal 1000 karakter.';
  if (Object.keys(errors).length) throw apiError(422, 'Data produk belum benar.', errors);

  return {
    name,
    type,
    price: priceStart,
    price_start: priceStart,
    duration: duration || null,
    price_next: priceNext,
    description,
  };
}

function productType(product) {
  return product.type || 'hosting';
}

function toProduct(product) {
  const priceStart = Number(product.price_start ?? product.price ?? product.priceStart ?? 0);
  const priceNext = product.price_next ?? product.priceNext ?? null;
  return {
    id: product.id,
    name: product.name,
    type: productType(product),
    price: priceStart,
    priceStart,
    duration: product.duration || '',
    priceNext: priceNext == null ? '' : Number(priceNext),
    description: product.description || '',
  };
}

function isReferenced(db, id) {
  return (db.customers || []).some((customer) => customer.packageId === id)
    || (db.invoices || []).some((invoice) => [invoice.packageId, invoice.packagesId, invoice.packages_id].includes(id));
}

export function createProductHandlers({
  db,
  save,
  newId,
  hasReferences = async () => false,
  deleteProduct = async () => {},
}) {
  return {
    list() {
      return db.packages.map(toProduct);
    },
    create({ body }) {
      const product = { id: newId('PRD'), ...parseProduct(body) };
      db.packages.push(product);
      save();
      return toProduct(product);
    },
    async update({ params, body }) {
      const product = db.packages.find((item) => item.id === params.id);
      if (!product) throw apiError(404, 'Produk tidak ditemukan.');
      const updated = parseProduct(body);
      if ((isReferenced(db, product.id) || await hasReferences(product.id)) && updated.type !== productType(product)) {
        throw apiError(409, 'Jenis produk tidak dapat diubah karena sudah dipakai pelanggan atau invoice.');
      }
      Object.assign(product, updated);
      save();
      return toProduct(product);
    },
    async remove({ params }) {
      const index = db.packages.findIndex((item) => item.id === params.id);
      if (index < 0) throw apiError(404, 'Produk tidak ditemukan.');
      if (isReferenced(db, params.id) || await hasReferences(params.id)) {
        throw apiError(409, 'Produk tidak dapat dihapus karena sudah dipakai pelanggan atau invoice.');
      }
      const [product] = db.packages.splice(index, 1);
      try {
        await deleteProduct(product.id);
        save();
      } catch (error) {
        db.packages.splice(index, 0, product);
        throw error;
      }
      return { id: product.id };
    },
  };
}
