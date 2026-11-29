import { handler, json, bad, randomHex } from '../../../lib/core.js';

const TYPES = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/avif': 'avif' };
const MAX = 1.8 * 1024 * 1024; // ліміт рядка D1 — 2 МБ; браузер стискає фото перед завантаженням

// POST /api/admin/upload — тіло запиту: файл зображення
export const onRequestPost = handler(async ({ request, env }) => {
  const mime = (request.headers.get('content-type') || '').split(';')[0].trim();
  if (!TYPES[mime]) return bad('Підтримуються лише WEBP, JPG, PNG, AVIF');
  const buf = await request.arrayBuffer();
  if (!buf.byteLength) return bad('Порожній файл');
  if (buf.byteLength > MAX) return bad('Файл завеликий (макс. 1,8 МБ після стиснення)', 413);
  const id = randomHex(12);
  await env.DB.prepare('INSERT INTO images(id, mime, data) VALUES (?,?,?)').bind(id, mime, buf).run();
  return json({ ok: true, url: `/img/${id}.${TYPES[mime]}` }, 201);
}, { admin: true });
