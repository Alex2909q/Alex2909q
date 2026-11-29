import { handler, json, readJson, cleanProduct, insertProductStmt, updateProductStmt, slugify, HttpError } from '../../../lib/core.js';

// POST /api/admin/import {rows:[{slug|name, price, old_price, in_stock, ...}]}
// Масове оновлення цін/наявності з CSV. Товар шукається за slug (або назвою); якщо не знайдено — створюється.
export const onRequestPost = handler(async ({ request, env }) => {
  const { rows } = await readJson(request, 1024 * 1024);
  if (!Array.isArray(rows) || !rows.length) throw new HttpError('Файл порожній');
  if (rows.length > 2000) throw new HttpError('Не більше 2000 рядків за раз');
  let created = 0, updated = 0;
  const errors = [];
  const stmts = [];
  const { results: all } = await env.DB.prepare('SELECT id, slug, price FROM products').all();
  const bySlug = new Map(all.map((p) => [p.slug, p]));
  rows.forEach((raw, i) => {
    try {
      const row = Object.fromEntries(Object.entries(raw).filter(([, v]) => v !== '' && v !== null && v !== undefined));
      const slug = slugify(row.slug || row.name);
      if (!slug) throw new HttpError('немає slug або назви');
      const found = bySlug.get(slug);
      if (found) {
        const data = cleanProduct({ price: found.price, ...row }, { partial: true });
        delete data.slug;
        if ('name' in data && !row.name) delete data.name;
        if (Object.keys(data).length) { stmts.push(updateProductStmt(env, found.id, data)); updated++; }
      } else {
        const data = cleanProduct({ ...row, slug });
        stmts.push(insertProductStmt(env, data));
        bySlug.set(slug, { id: -1, slug, price: data.price });
        created++;
      }
    } catch (e) {
      errors.push(`Рядок ${i + 2}: ${e.message}`);
    }
  });
  for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
  return json({ ok: true, created, updated, errors: errors.slice(0, 50) });
}, { admin: true });
