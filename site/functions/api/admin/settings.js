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
  for (const k of ['instagram', 'facebook']) {
    if (out[k] && !/^https:\/\/[^\s"'<>]+$/.test(out[k])) throw new HttpError(`${k === 'instagram' ? 'Instagram' : 'Facebook'}: вкажіть повне посилання, що починається з https://`);
  }
  if (out.shipping_price) {
    out.shipping_price = out.shipping_price.replace(/\s/g, '');
    if (!/^\d{1,6}$/.test(out.shipping_price)) throw new HttpError('Вартість доставки — ціле число гривень (0 — безкоштовно) або порожньо');
  }
  if (out.edrpou) {
    out.edrpou = out.edrpou.replace(/\s/g, '');
    if (!/^(\d{8}|\d{10})$/.test(out.edrpou)) throw new HttpError('ЄДРПОУ — 8 цифр, ІПН ФОП — 10 цифр');
  }
  if (out.email && !/^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i.test(out.email)) throw new HttpError('Некоректний email');
  if (out.phone && (out.phone.replace(/\D/g, '').length < 9 || /[<>"]/.test(out.phone))) throw new HttpError('Некоректний телефон, приклад: +380 67 123 45 67');
  const merged = { ...(await loadSettings(env)), ...out };
  await env.DB.prepare(`INSERT OR REPLACE INTO meta(key, value) VALUES('settings', ?)`).bind(JSON.stringify(merged)).run();
  return json(merged);
}, { admin: true });
