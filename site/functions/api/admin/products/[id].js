import { handler, json, bad, readJson, rowToProduct, cleanProduct, updateProductStmt, HttpError } from '../../../../lib/core.js';

// PUT /api/admin/products/:id — оновити товар (можна передати лише частину полів)
export const onRequestPut = handler(async ({ request, env, params }) => {
  const id = Number(params.id);
  const existing = await env.DB.prepare('SELECT * FROM products WHERE id = ?').bind(id).first();
  if (!existing) return bad('Товар не знайдено', 404);
  const input = await readJson(request);
  const data = cleanProduct({ price: existing.price, ...input }, { partial: true });
  if (data.slug && data.slug !== existing.slug) {
    const dup = await env.DB.prepare('SELECT id FROM products WHERE slug = ? AND id != ?').bind(data.slug, id).first();
    if (dup) throw new HttpError(`Адреса «${data.slug}» вже зайнята іншим товаром`);
  }
  if (!('slug' in input)) delete data.slug;
  if (Object.keys(data).length) await updateProductStmt(env, id, data).run();
  const row = await env.DB.prepare('SELECT * FROM products WHERE id = ?').bind(id).first();
  return json({ product: rowToProduct(row) });
}, { admin: true });

// DELETE /api/admin/products/:id
export const onRequestDelete = handler(async ({ env, params }) => {
  await env.DB.prepare('DELETE FROM products WHERE id = ?').bind(Number(params.id)).run();
  return json({ ok: true });
}, { admin: true });
