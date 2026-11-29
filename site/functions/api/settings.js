import { handler, json } from '../../lib/core.js';

export const DEFAULT_SETTINGS = {
  phone: '+380 00 000 00 00',
  email: 'info@example.com',
  hours: 'Пн–Нд 9:00–20:00',
  city: 'Київ',
  telegram_username: '',
  google_site_verification: '',
  legal_name: '',
  edrpou: '',
  address: '',
  shipping_price: '',
  instagram: '',
  facebook: '',
};

export async function loadSettings(env) {
  const row = await env.DB.prepare(`SELECT value FROM meta WHERE key='settings'`).first();
  let saved = {};
  try { saved = row ? JSON.parse(row.value) : {}; } catch {}
  return { ...DEFAULT_SETTINGS, ...saved };
}

// GET /api/settings — контакти магазину для шапки/футера
export const onRequestGet = handler(async ({ env }) => json(await loadSettings(env), 200, { 'cache-control': 'public, max-age=60' }));
