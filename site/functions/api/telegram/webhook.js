import { ensureSchema, json, tgCall, webhookSecret, timingSafeEqual } from '../../../lib/core.js';

const ok = () => json({ ok: true });

// POST /api/telegram/webhook — апдейти від Telegram.
// Відповідь (Reply) власника на повідомлення чату пересилається відвідувачу на сайт.
export async function onRequestPost({ request, env }) {
  const expected = await webhookSecret(env);
  const got = request.headers.get('x-telegram-bot-api-secret-token') || '';
  if (!env.TELEGRAM_BOT_TOKEN || !timingSafeEqual(got, expected)) return new Response('Forbidden', { status: 403 });

  await ensureSchema(env);
  const update = await request.json().catch(() => ({}));
  const msg = update.message;
  if (!msg || !msg.chat) return ok();

  const chatId = String(msg.chat.id);
  const text = (msg.text || '').trim();
  const reply = (t) => tgCall(env, 'sendMessage', { chat_id: chatId, text: t, parse_mode: 'HTML', reply_to_message_id: msg.message_id });

  if (/^\/(start|id)\b/.test(text)) {
    await reply(`ID цього чату: <code>${chatId}</code>\n\nВкажіть його у змінній <b>TELEGRAM_CHAT_ID</b> в налаштуваннях Cloudflare Pages, щоб отримувати заявки та повідомлення з сайту.`);
    return ok();
  }
  if (chatId !== String(env.TELEGRAM_CHAT_ID)) return ok(); // чужі чати ігноруємо

  let sessionId = null;
  let answer = text;
  const cmd = text.match(/^\/r\s+#?(\d+)\s+([\s\S]+)/);
  if (cmd) {
    sessionId = Number(cmd[1]);
    answer = cmd[2].trim();
  } else if (msg.reply_to_message) {
    const row = await env.DB.prepare('SELECT session_id FROM tg_map WHERE message_id = ?').bind(msg.reply_to_message.message_id).first();
    sessionId = row && row.session_id;
  }

  if (!sessionId) {
    if (text && !text.startsWith('/')) {
      await reply('Щоб відповісти відвідувачу, зробіть <b>Reply</b> на його повідомлення з чату, або напишіть <code>/r НОМЕР_ЧАТУ текст</code>.');
    }
    return ok();
  }
  if (!answer) {
    await reply('Поки що на сайт можна надсилати лише текст.');
    return ok();
  }
  const exists = await env.DB.prepare('SELECT id FROM chat_sessions WHERE id = ?').bind(sessionId).first();
  if (!exists) {
    await reply(`Чат #${sessionId} не знайдено.`);
    return ok();
  }
  await env.DB.prepare('INSERT INTO chat_messages(session_id, sender, text) VALUES (?,?,?)')
    .bind(sessionId, 'operator', answer.slice(0, 2000)).run();
  // наступні Reply на нашу відповідь теж ведуть у той самий чат
  await env.DB.prepare('INSERT OR REPLACE INTO tg_map(message_id, session_id) VALUES (?, ?)').bind(msg.message_id, sessionId).run();
  await tgCall(env, 'setMessageReaction', { chat_id: chatId, message_id: msg.message_id, reaction: [{ type: 'emoji', emoji: '👍' }] });
  return ok();
}
