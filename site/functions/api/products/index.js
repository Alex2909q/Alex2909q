import { handler, json, rowToProduct } from '../../../lib/core.js';

// GET /api/products — усі видимі товари (каталог невеликий, фільтрація на клієнті)
export const onRequestGet = handler(async ({ env }) => {
  const { results } = await env.DB.prepare(
    'SELECT * FROM products WHERE visible = 1 ORDER BY in_stock DESC, sort ASC, id ASC'
  ).all();
  const products = results.map(rowToProduct).map(({ description, specs, visible, ...p }) => p);
  return json({ products }, 200, { 'cache-control': 'public, max-age=30' });
});
