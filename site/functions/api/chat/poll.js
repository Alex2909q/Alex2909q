import { handler, json, bad } from '../../../lib/core.js';

// GET /api/chat/poll?token=...&after=ID — нові повідомлення (зокрема відповіді з Telegram)
export const onRequestGet = handler(async ({ request, env }) => {
  const url = new URL(request.url);
  const token = url.searchParams.get('token') || '';
  const after = Math.max(0, Number(url.searchParams.get('after')) || 0);
  if (!/^[a-f0-9]{32}$/.test(token)) return bad('Невідома сесія', 404);
  const session = await env.DB.prepare('SELECT id FROM chat_sessions WHERE token = ?').bind(token).first();
  if (!session) return bad('Невідома сесія', 404);
  const { results } = await env.DB.prepare(
    'SELECT id, sender, text, created_at FROM chat_messages WHERE session_id = ? AND id > ? ORDER BY id LIMIT 100'
  ).bind(session.id, after).all();
  return json({ messages: results });
});
