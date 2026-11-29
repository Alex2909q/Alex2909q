import { handler, json, adminCookie, isAdmin, revokeAdminSessions } from '../../../lib/core.js';

// POST /api/admin/logout — вихід; відкликає всі активні сесії адмінки
export const onRequestPost = handler(async ({ request, env }) => {
  if (await isAdmin(request, env)) await revokeAdminSessions(env);
  return json({ ok: true }, 200, { 'set-cookie': adminCookie('', request, 0) });
});
