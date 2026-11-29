import { handler } from '../../lib/core.js';

// GET /img/:id — картинки товарів, завантажені через адмінку (зберігаються в D1)
export const onRequestGet = handler(async ({ env, params }) => {
  const id = String(params.id).replace(/\.\w+$/, '');
  if (!/^[a-f0-9]{24}(_t)?$/.test(id)) return new Response('Not found', { status: 404 });
  let row = await env.DB.prepare('SELECT mime, data FROM images WHERE id = ?').bind(id).first();
  // для старих фото без мініатюри віддаємо оригінал
  if (!row && id.endsWith('_t')) row = await env.DB.prepare('SELECT mime, data FROM images WHERE id = ?').bind(id.slice(0, -2)).first();
  if (!row) return new Response('Not found', { status: 404 });
  return new Response(new Uint8Array(row.data), {
    headers: { 'content-type': row.mime, 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' },
  });
});
