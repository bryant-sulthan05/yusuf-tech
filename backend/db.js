import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

// DATABASE_URL kosong = simpan ke data.json (sementara)
const url = process.env.DATABASE_URL;
function createPool(connectionString) {
  let parsed;
  try {
    parsed = new URL(connectionString);
    if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) throw new Error();
  } catch {
    throw new Error('DATABASE_URL harus berupa URL PostgreSQL yang valid.');
  }
  const caPath = process.env.PGSSLROOTCERT
    ? path.resolve(process.env.PGSSLROOTCERT)
    : fileURLToPath(new URL('./prod-ca-2021.crt', import.meta.url));
  if (!fs.existsSync(caPath)) throw new Error('Sertifikat CA database tidak ditemukan; atur PGSSLROOTCERT.');
  let user;
  let password;
  let database;
  try {
    user = decodeURIComponent(parsed.username);
    password = decodeURIComponent(parsed.password);
    database = decodeURIComponent(parsed.pathname.slice(1));
  } catch {
    throw new Error('Username dan password DATABASE_URL harus di-percent-encode dengan benar.');
  }
  return new pg.Pool({
    host: parsed.hostname,
    port: Number(parsed.port || 5432),
    database,
    user,
    password,
    ssl: {
      ca: fs.readFileSync(caPath, 'utf8'),
      rejectUnauthorized: true,
      servername: parsed.hostname,
    },
  });
}
const pool = url ? createPool(url) : null;
pool?.on('error', (e) => console.error('Database:', e.message));
const TABLES = [
  'packages',
  'customers',
  'services',
  'invoices',
  'invoice_items',
  'reminders',
  'logs',
  'chat',
  'customer_auth',
  'customer_orders',
  'customer_activations',
  'customer_password_resets',
];
const PACKAGE_REFERENCES = {
  customers: ['packageId', 'package_id'],
  invoices: ['packageId', 'packagesId', 'packages_id', 'package_id'],
  services: ['packages_id', 'packageId', 'package_id'],
  invoice_items: ['packages_id', 'package_id'],
};
const columns = {};
let state;
let last = Promise.resolve();

export async function loadData(defaults) {
  if (!pool) {
    const stored = fs.existsSync('data.json') ? JSON.parse(fs.readFileSync('data.json', 'utf8')) : {};
    state = { ...defaults, ...stored };
    return state;
  }
  await pool.query(fs.readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
  state = { ...defaults };
  for (const t of TABLES) {
    const { rows, fields } = await pool.query(`SELECT * FROM ${t}`);
    columns[t] = fields.map((f) => f.name);
    if (rows.length) state[t] = rows;
  }
  state.logs.sort((a, b) => b.at.localeCompare(a.at));
  state.invoices.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const s = await pool.query('SELECT data FROM settings WHERE id = 1');
  if (s.rows[0]) state.settings = s.rows[0].data;
  save();
  await flush();
  return state;
}

async function write() {
  if (!pool) return fs.writeFileSync('data.json', JSON.stringify(state, null, 2));
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // pengingat yang invoice-nya sudah lunas dihapus
    await client.query('DELETE FROM reminders WHERE NOT ("id" = ANY($1))', [state.reminders.map((r) => r.id)]);
    await client.query('DELETE FROM customer_activations WHERE NOT ("id" = ANY($1))', [state.customer_activations.map((item) => item.id)]);
    for (const t of TABLES) {
      const cols = columns[t].map((c) => `"${c}"`);
      const sql = `INSERT INTO ${t} (${cols}) VALUES (${cols.map((_, i) => `$${i + 1}`)})
        ON CONFLICT ("id") DO UPDATE SET ${cols.map((c) => `${c} = EXCLUDED.${c}`)}`;
      for (const row of state[t]) await client.query(sql, columns[t].map((c) => row[c] ?? null));
    }
    await client.query('INSERT INTO settings VALUES (1, $1) ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data', [state.settings]);
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

export function save() {
  last = last.catch(() => {}).then(write);
  last.catch((e) => console.error('Gagal menyimpan:', e.message));
}
export const flush = () => last;

export function deletePackageById(id) {
  const operation = last.catch(() => {}).then(async () => {
    if (pool) await pool.query('DELETE FROM packages WHERE "id" = $1', [id]);
  });
  last = operation;
  last.catch((e) => console.error('Gagal menghapus produk:', e.message));
  return operation;
}

export async function hasPackageReferences(id) {
  if (!pool) return false;
  const { rows: refs } = await pool.query(
    `SELECT table_name, column_name FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = ANY($1::text[]) AND column_name = ANY($2::text[])`,
    [Object.keys(PACKAGE_REFERENCES), [...new Set(Object.values(PACKAGE_REFERENCES).flat())]],
  );
  const allowed = new Set(Object.entries(PACKAGE_REFERENCES).flatMap(([table, names]) => names.map((name) => `${table}.${name}`)));
  const checks = refs.filter((ref) => allowed.has(`${ref.table_name}.${ref.column_name}`));
  if (!checks.length) return false;
  const expressions = checks.map((ref, index) =>
    `EXISTS (SELECT 1 FROM public."${ref.table_name}" WHERE "${ref.column_name}"::text = $1::text) AS "ref${index}"`,
  );
  const { rows } = await pool.query(`SELECT ${expressions.join(', ')}`, [id]);
  return Object.values(rows[0]).some(Boolean);
}
