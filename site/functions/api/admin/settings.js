import { handler, json, readJson, str, HttpError } from '../../../lib/core.js';
import { DEFAULT_SETTINGS, loadSettings } from '../settings.js';

export const onRequestGet = handler(async ({ env }) => json(await loadSettings(env)), { admin: true });

// PUT /api/admin/settings — оновити контакти магазину
export const onRequestPut = handler(async ({ request, env }) => {
  const input = await readJson(request, 8192);
  const out = {};
  for (const k of Object.keys(DEFAULT_SETTINGS)) if (k in input) out[k] = str(input[k], k === 'google_site_verification' ? 300 : 120);
  if (out.telegram_username) out.telegram_username = out.telegram_username.replace(/^@/, '').replace(/[^\w]/g, '');
  if ('google_site_verification' in out) {
    // приймаємо весь тег <meta … content="КОД">, DNS-запис «google-site-verification=КОД» або лише код
    const raw = String(input.google_site_verification || '').trim();
    const m = /content=["']([^"']+)/.exec(raw);
    const code = (m ? m[1] : raw).replace(/^google-site-verification[=:]\s*/i, '').trim();
    if (code && !/^[\w-]{10,100}$/.test(code)) throw new HttpError('Код Google виглядає некоректно. Вставте тег <meta name="google-site-verification" …> з Search Console або лише код з нього.');
    out.google_site_verification = code;
  }
  const merged = { ...(await loadSettings(env)), ...out };
  await env.DB.prepare(`INSERT OR REPLACE INTO meta(key, value) VALUES('settings', ?)`).bind(JSON.stringify(merged)).run();
  return json(merged);
}, { admin: true });
