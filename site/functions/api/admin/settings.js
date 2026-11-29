import { handler, json, readJson, str } from '../../../lib/core.js';
import { DEFAULT_SETTINGS, loadSettings } from '../settings.js';

export const onRequestGet = handler(async ({ env }) => json(await loadSettings(env)), { admin: true });

// PUT /api/admin/settings — оновити контакти магазину
export const onRequestPut = handler(async ({ request, env }) => {
  const input = await readJson(request, 8192);
  const out = {};
  for (const k of Object.keys(DEFAULT_SETTINGS)) if (k in input) out[k] = str(input[k], 120);
  if (out.telegram_username) out.telegram_username = out.telegram_username.replace(/^@/, '').replace(/[^\w]/g, '');
  if ('google_site_verification' in out) {
    // можна вставити весь тег <meta ... content="КОД"> — беремо лише код
    const m = /content=["']([^"']+)/.exec(out.google_site_verification);
    out.google_site_verification = (m ? m[1] : out.google_site_verification).replace(/[^\w-]/g, '').slice(0, 100);
  }
  const merged = { ...(await loadSettings(env)), ...out };
  await env.DB.prepare(`INSERT OR REPLACE INTO meta(key, value) VALUES('settings', ?)`).bind(JSON.stringify(merged)).run();
  return json(merged);
}, { admin: true });
