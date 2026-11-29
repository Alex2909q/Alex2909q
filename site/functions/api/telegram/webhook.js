import { ensureSchema, json, tgCall, webhookSecret, timingSafeEqual } from '../../../lib/core.js';
import { aiEnabled } from '../../../lib/ai.js';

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

  // /bot 12 — повернути AI-консультанта в чат, /human 12 — вимкнути бота без відповіді
  const modeCmd = text.match(/^\/(bot|human)(?:@\w+)?\s*#?(\d+)\b/i);
  if (modeCmd) {
    const id = Number(modeCmd[2]);
    const mode = modeCmd[1].toLowerCase() === 'bot' ? 'bot' : 'human';
    const { meta } = await env.DB.prepare('UPDATE chat_sessions SET mode = ? WHERE id = ?').bind(mode, id).run();
    if (!meta.changes) await reply(`Чат #${id} не знайдено.`);
    else await reply(mode === 'bot'
      ? `🤖 Бот знову відповідає в чаті #${id}.${aiEnabled(env) ? '' : '\n\n⚠️ Але ключ AI (GEMINI_API_KEY або ANTHROPIC_API_KEY) не налаштовано — бот вимкнений для всього сайту.'}`
      : `🙋 Чат #${id} ваш: бот мовчить. Повернути бота — /bot ${id}`);
    return ok();
  }

  const HELP = 'Формат команд:\n<code>/r 12 текст</code> — відповісти в чат №12\n<code>/bot 12</code> — повернути бота в чат\n<code>/human 12</code> — вимкнути бота в чаті\n\nАбо просто зробіть <b>Reply</b> на повідомлення з чату.';
  let sessionId = null;
  let answer = text;
  const cmd = text.match(/^\/r(?:@\w+)?\s*#?(\d+)\s+([\s\S]+)/i);
  // будь-яка інша команда (/reply, /help, /r без тексту…) — підказка, а не відповідь відвідувачу
  if (!cmd && text.startsWith('/')) {
    await reply(HELP);
    return ok();
  }
  if (cmd) {
    sessionId = Number(cmd[1]);
    answer = cmd[2].trim();
  } else if (msg.reply_to_message) {
    const row = await env.DB.prepare('SELECT session_id FROM tg_map WHERE message_id = ?').bind(msg.reply_to_message.message_id).first();
    sessionId = row && row.session_id;
  }

  if (!sessionId) {
    if (text) {
      await reply('Щоб відповісти відвідувачу, зробіть <b>Reply</b> на його повідомлення з чату, або напишіть <code>/r НОМЕР_ЧАТУ текст</code>.');
    }
    return ok();
  }
  if (!answer) {
    await reply('Поки що на сайт можна надсилати лише текст.');
    return ok();
  }
  const exists = await env.DB.prepare('SELECT id, mode FROM chat_sessions WHERE id = ?').bind(sessionId).first();
  if (!exists) {
    await reply(`Чат #${sessionId} не знайдено.`);
    return ok();
  }
  // Менеджер відповів сам — бот у цьому чаті замовкає
  await env.DB.batch([
    env.DB.prepare('INSERT INTO chat_messages(session_id, sender, text) VALUES (?,?,?)').bind(sessionId, 'operator', answer.slice(0, 2000)),
    env.DB.prepare(`UPDATE chat_sessions SET mode = 'human' WHERE id = ?`).bind(sessionId),
  ]);
  if (exists.mode !== 'human' && aiEnabled(env)) {
    await tgCall(env, 'sendMessage', { chat_id: chatId, text: `🙋 Чат #${sessionId} тепер ваш — бот замовк. Повернути бота: /bot ${sessionId}`, disable_notification: true });
  }
  // наступні Reply на нашу відповідь теж ведуть у той самий чат
  await env.DB.prepare('INSERT OR REPLACE INTO tg_map(message_id, session_id) VALUES (?, ?)').bind(msg.message_id, sessionId).run();
  await tgCall(env, 'setMessageReaction', { chat_id: chatId, message_id: msg.message_id, reaction: [{ type: 'emoji', emoji: '👍' }] });
  return ok();
}
