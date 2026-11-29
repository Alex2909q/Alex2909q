import { handler, json, isAdmin, tgConfigured } from '../../../lib/core.js';

// GET /api/admin/me — чи залогінений адмін і що налаштовано
export const onRequestGet = handler(async ({ request, env }) => {
  const admin = await isAdmin(request, env);
  return json({
    admin,
    password_set: Boolean(env.ADMIN_PASSWORD),
    telegram: admin ? { token: Boolean(env.TELEGRAM_BOT_TOKEN), chat: Boolean(env.TELEGRAM_CHAT_ID), ready: tgConfigured(env) } : undefined,
  });
});
