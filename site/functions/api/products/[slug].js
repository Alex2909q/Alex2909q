import { handler, json, bad, rowToProduct } from '../../../lib/core.js';

// GET /api/products/:slug — картка товару
export const onRequestGet = handler(async ({ env, params }) => {
  const row = await env.DB.prepare('SELECT * FROM products WHERE slug = ? AND visible = 1').bind(String(params.slug)).first();
  if (!row) return bad('Товар не знайдено', 404);
  const { results: reviews } = await env.DB.prepare('SELECT id, rating, author, text, created_at FROM reviews WHERE product_id = ? AND approved = 1 ORDER BY id DESC LIMIT 30').bind(row.id).all();
  const rating = reviews.length ? Math.round((reviews.reduce((a, r) => a + r.rating, 0) / reviews.length) * 10) / 10 : 0;
  return json({ product: { ...rowToProduct(row), rating, rating_count: reviews.length, reviews } }, 200, { 'cache-control': 'public, max-age=30' });
});
