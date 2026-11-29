import { handler, json, readJson, str, clientIp, rateLimit, tgSendToOwner, escHtml, randomHex, HttpError } from '../../../lib/core.js';
import { aiEnabled, aiReply } from '../../../lib/ai.js';
import { siteBase } from '../../../lib/seo.js';

// POST /api/chat/send — повідомлення відвідувача з чату на сайті → Telegram власника (+ відповідь AI-консультанта)
export const onRequestPost = handler(async ({ request, env, waitUntil }) => {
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
    session = { id: meta.last_row_id, token: newToken, name, contact, mode: 'bot' };
  } else if ((name && name !== session.name) || (contact && contact !== session.contact)) {
    await env.DB.prepare('UPDATE chat_sessions SET name = COALESCE(NULLIF(?, \'\'), name), contact = COALESCE(NULLIF(?, \'\'), contact) WHERE id = ?')
      .bind(name, contact, session.id).run();
    session.name = name || session.name;
    session.contact = contact || session.contact;
  }

  const { meta } = await env.DB.prepare('INSERT INTO chat_messages(session_id, sender, text) VALUES (?,?,?)')
    .bind(session.id, 'visitor', text).run();

  const botOn = aiEnabled(env) && session.mode !== 'human';
  const page = str(body.page, 300);
  const who = [session.name, session.contact].filter(Boolean).map(escHtml).join(' · ') || 'Відвідувач';
  const html = `💬 <b>Чат #${session.id}</b> — ${who}\n\n${escHtml(text)}` +
    (page ? `\n\n<i>${escHtml(page)}</i>` : '') +
    (botOn
      ? `\n\n🤖 <i>Відповідає бот. Reply — перехопити чат (бот замовкне), /bot ${session.id} — повернути бота</i>`
      : `\n\n↩️ <i>Щоб відповісти — зробіть Reply на це повідомлення</i>`);
  // Коли відповідає бот, повідомлення відвідувача приходять без звуку — сповіщення буде, якщо бот покличе менеджера
  const sent = await tgSendToOwner(env, html, botOn ? { disable_notification: true } : {});
  if (sent && sent.message_id) {
    await env.DB.prepare('INSERT OR REPLACE INTO tg_map(message_id, session_id) VALUES (?, ?)').bind(sent.message_id, session.id).run();
  }

  // Відповідь бота генерується у фоні; сайт підтягне її через /api/chat/poll
  if (botOn) waitUntil(aiReply(env, session.id, siteBase(env, new URL(request.url))).catch((e) => console.log('ai bg', String(e))));

  return json({ ok: true, token: session.token, bot: botOn, message: { id: meta.last_row_id, sender: 'visitor', text } });
});
