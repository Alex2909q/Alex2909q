import { handler, json, bad, readJson, clientIp, rateLimit, makeAdminToken, adminCookie, timingSafeEqual } from '../../../lib/core.js';

// POST /api/admin/login {password}
export const onRequestPost = handler(async ({ request, env }) => {
  if (!env.ADMIN_PASSWORD) return bad('Адмінку вимкнено: задайте ADMIN_PASSWORD у налаштуваннях Cloudflare Pages', 503);
  await rateLimit(env, `login:${clientIp(request)}`, 10, 900);
  const { password } = await readJson(request, 2048);
  if (!timingSafeEqual(String(password || ''), String(env.ADMIN_PASSWORD))) return bad('Невірний пароль', 401);
  const ttl = 60 * 60 * 12;
  return json({ ok: true }, 200, { 'set-cookie': adminCookie(await makeAdminToken(env, ttl), request, ttl) });
});
