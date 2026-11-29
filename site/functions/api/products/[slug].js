import { handler, json, bad, rowToProduct } from '../../../lib/core.js';

// GET /api/products/:slug — картка товару
export const onRequestGet = handler(async ({ env, params }) => {
  const row = await env.DB.prepare('SELECT * FROM products WHERE slug = ? AND visible = 1').bind(String(params.slug)).first();
  if (!row) return bad('Товар не знайдено', 404);
  return json({ product: rowToProduct(row) }, 200, { 'cache-control': 'public, max-age=30' });
});
