import { handler, json, readJson, str, clientIp, rateLimit, tgSendToOwner, escHtml, randomHex, HttpError } from '../../../lib/core.js';

// POST /api/chat/send — повідомлення відвідувача з чату на сайті → Telegram власника
export const onRequestPost = handler(async ({ request, env }) => {
  const body = await readJson(request, 8 * 1024);
  const text = str(body.text, 2000);
  if (!text) throw new HttpError('Порожнє повідомлення');
  const ip = clientIp(request);
  await rateLimit(env, `chat:${ip}`, 30, 300);

  let session = null;
  const token = str(body.token, 64);
  if (/^[a-f0-9]{32}$/.test(token)) {
    session = await env.DB.prepare('SELECT * FROM chat_sessions WHERE token = ?').bind(token).first();
  }
  const name = str(body.name, 60);
  const contact = str(body.contact, 60);
  if (!session) {
    const newToken = randomHex(16);
    const { meta } = await env.DB.prepare('INSERT INTO chat_sessions(token, name, contact, ip) VALUES (?,?,?,?)')
      .bind(newToken, name, contact, ip).run();
    session = { id: meta.last_row_id, token: newToken, name, contact };
  } else if ((name && name !== session.name) || (contact && contact !== session.contact)) {
    await env.DB.prepare('UPDATE chat_sessions SET name = COALESCE(NULLIF(?, \'\'), name), contact = COALESCE(NULLIF(?, \'\'), contact) WHERE id = ?')
      .bind(name, contact, session.id).run();
    session.name = name || session.name;
    session.contact = contact || session.contact;
  }

  const { meta } = await env.DB.prepare('INSERT INTO chat_messages(session_id, sender, text) VALUES (?,?,?)')
    .bind(session.id, 'visitor', text).run();

  const page = str(body.page, 300);
  const who = [session.name, session.contact].filter(Boolean).map(escHtml).join(' · ') || 'Відвідувач';
  const html = `💬 <b>Чат #${session.id}</b> — ${who}\n\n${escHtml(text)}` +
    (page ? `\n\n<i>${escHtml(page)}</i>` : '') +
    `\n\n↩️ <i>Щоб відповісти — зробіть Reply на це повідомлення</i>`;
  const sent = await tgSendToOwner(env, html);
  if (sent && sent.message_id) {
    await env.DB.prepare('INSERT OR REPLACE INTO tg_map(message_id, session_id) VALUES (?, ?)').bind(sent.message_id, session.id).run();
  }

  return json({ ok: true, token: session.token, message: { id: meta.last_row_id, sender: 'visitor', text } });
});
