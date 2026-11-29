import { handler, json, bad } from '../../../../lib/core.js';

// POST /api/admin/reviews/:id — опублікувати відгук
export const onRequestPost = handler(async ({ env, params }) => {
  const r = await env.DB.prepare('UPDATE reviews SET approved = 1 WHERE id = ?').bind(Number(params.id)).run();
  if (!r.meta.changes) return bad('Відгук не знайдено', 404);
  return json({ ok: true });
}, { admin: true });

// DELETE /api/admin/reviews/:id
export const onRequestDelete = handler(async ({ env, params }) => {
  const r = await env.DB.prepare('DELETE FROM reviews WHERE id = ?').bind(Number(params.id)).run();
  if (!r.meta.changes) return bad('Відгук не знайдено', 404);
  return json({ ok: true });
}, { admin: true });
