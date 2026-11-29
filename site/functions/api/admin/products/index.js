import { handler, json, readJson, rowToProduct, cleanProduct, insertProductStmt, assertUniqueSku, HttpError } from '../../../../lib/core.js';

// GET /api/admin/products — усі товари, включно з прихованими
export const onRequestGet = handler(async ({ env }) => {
  const { results } = await env.DB.prepare('SELECT * FROM products ORDER BY sort ASC, id ASC').all();
  return json({ products: results.map(rowToProduct) });
}, { admin: true });

// POST /api/admin/products — створити товар
export const onRequestPost = handler(async ({ request, env }) => {
  const data = cleanProduct(await readJson(request));
  const dup = await env.DB.prepare('SELECT id FROM products WHERE slug = ?').bind(data.slug).first();
  if (dup) throw new HttpError(`Адреса «${data.slug}» вже зайнята іншим товаром — змініть slug`);
  await assertUniqueSku(env, data.sku);
  const { meta } = await insertProductStmt(env, data).run();
  const row = await env.DB.prepare('SELECT * FROM products WHERE id = ?').bind(meta.last_row_id).first();
  return json({ product: rowToProduct(row) }, 201);
}, { admin: true });
