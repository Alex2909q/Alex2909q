import { handler, json, bad, readJson, rowToProduct, cleanProduct, updateProductStmt, deleteOrphanImages, assertUniqueSku, HttpError } from '../../../../lib/core.js';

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
    // стара адреса вестиме на нову (301), щоб не втратити позиції в Google
    await env.DB.prepare('INSERT OR REPLACE INTO slug_redirects(old_slug, product_id) VALUES (?, ?)').bind(existing.slug, id).run();
    await env.DB.prepare('DELETE FROM slug_redirects WHERE old_slug = ?').bind(data.slug).run();
  }
  if (!('slug' in input)) delete data.slug;
  if (data.sku) await assertUniqueSku(env, data.sku, id);
  // стара ціна має сенс лише якщо вона більша за поточну
  const finalPrice = data.price ?? existing.price;
  const finalOld = 'old_price' in data ? data.old_price : existing.old_price;
  if (finalOld !== null && finalOld <= finalPrice) data.old_price = null;
  if (Object.keys(data).length) await updateProductStmt(env, id, data).run();
  if ('images' in data) {
    const before = JSON.parse(existing.images || '[]');
    const after = JSON.parse(data.images);
    await deleteOrphanImages(env, before.filter((u) => !after.includes(u)));
  }
  const row = await env.DB.prepare('SELECT * FROM products WHERE id = ?').bind(id).first();
  return json({ product: rowToProduct(row) });
}, { admin: true });

// DELETE /api/admin/products/:id
export const onRequestDelete = handler(async ({ env, params }) => {
  const row = await env.DB.prepare('SELECT images FROM products WHERE id = ?').bind(Number(params.id)).first();
  await env.DB.prepare('DELETE FROM products WHERE id = ?').bind(Number(params.id)).run();
  if (row) await deleteOrphanImages(env, JSON.parse(row.images || '[]'));
  return json({ ok: true });
}, { admin: true });
