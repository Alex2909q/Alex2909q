import { handler, json, bad, tgCall, tgSendToOwner, webhookSecret } from '../../../lib/core.js';

// POST /api/telegram/setup — (адмін) прив'язати вебхук бота до цього сайту та надіслати тестове повідомлення
export const onRequestPost = handler(async ({ request, env }) => {
  if (!env.TELEGRAM_BOT_TOKEN) return bad('Не задано TELEGRAM_BOT_TOKEN у налаштуваннях Cloudflare Pages');
  const me = await tgCall(env, 'getMe', {});
  if (!me) return bad('Telegram не прийняв токен бота. Перевірте TELEGRAM_BOT_TOKEN.');
  const origin = new URL(request.url).origin;
  const hook = await tgCall(env, 'setWebhook', {
    url: `${origin}/api/telegram/webhook`,
    secret_token: await webhookSecret(env),
    allowed_updates: ['message'],
    drop_pending_updates: true,
  });
  if (!hook) return bad('Не вдалося встановити вебхук. Сайт має бути доступний з інтернету за HTTPS.');
  let test = null;
  if (env.TELEGRAM_CHAT_ID) {
    test = await tgSendToOwner(env, `✅ Бот <b>@${me.username}</b> підключено до сайту ${origin}.\nСюди надходитимуть заявки та повідомлення з чату.`);
  }
  return json({
    ok: true, bot: me.username, webhook: `${origin}/api/telegram/webhook`,
    chat_ok: Boolean(test),
    hint: env.TELEGRAM_CHAT_ID ? (test ? null : 'Бот не може написати в TELEGRAM_CHAT_ID. Напишіть боту /start і перевірте ID.') :
      'Напишіть боту /start — він надішле ID чату. Вкажіть його в TELEGRAM_CHAT_ID і повторіть.',
  });
}, { admin: true });
