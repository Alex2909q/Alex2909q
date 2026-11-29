import { handler, json } from '../../../lib/core.js';

// GET /api/admin/inbox — останні заявки та чати
export const onRequestGet = handler(async ({ env }) => {
  const [leads, chats] = await env.DB.batch([
    env.DB.prepare('SELECT id, kind, name, phone, comment, items, total, page, tg_sent, created_at FROM leads ORDER BY id DESC LIMIT 200'),
    env.DB.prepare(`SELECT s.id, s.name, s.contact, s.created_at,
        (SELECT COUNT(*) FROM chat_messages m WHERE m.session_id = s.id) AS count,
        (SELECT text FROM chat_messages m WHERE m.session_id = s.id ORDER BY m.id DESC LIMIT 1) AS last_text,
        (SELECT sender FROM chat_messages m WHERE m.session_id = s.id ORDER BY m.id DESC LIMIT 1) AS last_sender,
        (SELECT created_at FROM chat_messages m WHERE m.session_id = s.id ORDER BY m.id DESC LIMIT 1) AS last_at
      FROM chat_sessions s ORDER BY last_at DESC LIMIT 100`),
  ]);
  return json({
    leads: leads.results.map((l) => ({ ...l, items: JSON.parse(l.items || '[]') })),
    chats: chats.results,
  });
}, { admin: true });
