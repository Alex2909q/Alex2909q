// Збирає SQL для бази D1 з карток товарів у site/catalog/*.json.
//
//   node catalog/build-sql.mjs            → catalog/import.sql  (повний каталог: усі поля, приховує товари, яких немає в каталозі)
//   node catalog/build-sql.mjs --prices   → catalog/prices.sql  (лише ціни для наявних товарів + нові товари повністю)
//
// Застосувати до бази на Cloudflare:
//   npx wrangler d1 execute voltmarket --remote --file catalog/prices.sql
// (для нових товарів спершу опублікуйте сайт — `npx wrangler pages deploy`, щоб зʼявились їхні фото)
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = dirname(fileURLToPath(import.meta.url));
const assets = join(dir, '..', 'public', 'assets', 'products');
const pricesOnly = process.argv.includes('--prices');

const q = (v) => (v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const b = (v, d) => ((v ?? d) ? 1 : 0);

function images(p) {
  const fromJson = (p.images || []).filter((u) => u.startsWith('/assets/'));
  if (fromJson.length) return fromJson;
  const folder = join(assets, p.slug);
  if (!existsSync(folder)) return [];
  return readdirSync(folder)
    .filter((f) => f.endsWith('.webp') && !f.endsWith('_t.webp'))
    .sort((a, c) => parseInt(a, 10) - parseInt(c, 10))
    .map((f) => `/assets/products/${p.slug}/${f}`);
}

const products = readdirSync(dir).filter((f) => f.endsWith('.json')).sort()
  .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')));

const COLS = ['slug', 'name', 'brand', 'category', 'price', 'old_price', 'capacity_wh', 'power_w', 'battery', 'weight_kg', 'short', 'description', 'specs', 'images', 'in_stock', 'is_hit', 'visible', 'sort'];
const values = (p) => [
  q(p.slug), q(p.name), q(p.brand), q(p.category), q(p.price), q(p.old_price ?? null), q(p.capacity_wh ?? null), q(p.power_w ?? null),
  q(p.battery || ''), q(p.weight_kg ?? null), q(p.short || ''), q(p.description || ''), q(JSON.stringify(p.specs || [])), q(JSON.stringify(images(p))),
  b(p.in_stock, true), b(p.is_hit, false), 1, p.sort ?? 100,
].join(', ');
const insert = (p) => `INSERT INTO products (${COLS.join(', ')}) VALUES (${values(p)})`;

let sql;
if (pricesOnly) {
  // Наявні товари: оновлюються тільки ціна й стара ціна. Нові: вставляються з усіма полями.
  sql = products.map((p) => `${insert(p)} ON CONFLICT(slug) DO UPDATE SET price = excluded.price, old_price = excluded.old_price, updated_at = datetime('now');`).join('\n');
} else {
  const keep = products.map((p) => q(p.slug)).join(', ');
  const update = COLS.filter((c) => c !== 'slug').map((c) => `${c} = excluded.${c}`).join(', ');
  sql = [
    `UPDATE products SET visible = 0, updated_at = datetime('now') WHERE slug NOT IN (${keep});`,
    ...products.map((p) => `${insert(p)} ON CONFLICT(slug) DO UPDATE SET ${update}, updated_at = datetime('now');`),
  ].join('\n');
}

const out = join(dir, pricesOnly ? 'prices.sql' : 'import.sql');
writeFileSync(out, `${sql}\n`);
console.log(`${out}: ${products.length} товарів`);
for (const p of products) console.log(`  ${p.slug.padEnd(28)} ${String(p.price).padStart(6)} ₴  фото: ${images(p).length}`);
