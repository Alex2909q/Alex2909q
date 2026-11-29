import { SCHEMA, PRODUCT_COLUMNS_V2, CHAT_COLUMNS_V2 } from './schema.js';
import { DEMO_PRODUCTS } from './seed.js';

export const CATEGORIES = ['stations', 'solar', 'batteries', 'accessories'];

// ---------- HTTP helpers ----------
export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex', ...headers },
  });
}
export const bad = (message, status = 400) => json({ error: message }, status);

export async function readJson(request, maxBytes = 64 * 1024) {
  const len = Number(request.headers.get('content-length') || 0);
  if (len > maxBytes) throw new HttpError('Запит завеликий', 413);
  const text = await request.text();
  if (text.length > maxBytes) throw new HttpError('Запит завеликий', 413);
  let data;
  try { data = JSON.parse(text || '{}'); } catch { throw new HttpError('Некоректний JSON', 400); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new HttpError('Некоректний запит', 400);
  return data;
}

export class HttpError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

export const clientIp = (request) => request.headers.get('cf-connecting-ip') || '0.0.0.0';

// Прибираємо керівні символи (крім табуляції й переносів) — вони ламають XML-фід і JSON
export const str = (v, max = 500) => String(v ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max);

export function normalizePhone(raw) {
  // Український мобільний/міський: +380 XX XXX XX XX, де XX не починається з 0
  const digits = String(raw || '').replace(/\D/g, '');
  let nine = null;
  if (digits.length === 12 && digits.startsWith('380')) nine = digits.slice(3);
  else if (digits.length === 10 && digits.startsWith('0')) nine = digits.slice(1);
  else if (digits.length === 9) nine = digits;
  if (!nine || nine[0] === '0' || /^(\d)\1{8}$/.test(nine)) return null;
  return '+380' + nine;
}

// ---------- DB bootstrap ----------
let schemaReady = false;
export async function ensureSchema(env) {
  if (schemaReady) return;
  if (!env.DB) throw new HttpError('База даних не підключена (binding DB)', 500);
  await env.DB.batch(SCHEMA.map((s) => env.DB.prepare(s)));
  for (const [table, columns] of [['products', PRODUCT_COLUMNS_V2], ['chat_sessions', CHAT_COLUMNS_V2]]) {
    const { results: cols } = await env.DB.prepare(`PRAGMA table_info(${table})`).all();
    const have = new Set(cols.map((c) => c.name));
    for (const [name, def] of Object.entries(columns)) {
      if (have.has(name)) continue;
      try {
        await env.DB.prepare(`ALTER TABLE ${table} ADD COLUMN ${name} ${def}`).run();
      } catch (e) {
        // паралельний запит міг уже додати колонку — це не помилка
        if (!/duplicate column/i.test(String(e && e.message))) throw e;
      }
    }
  }
  const seeded = await env.DB.prepare(`SELECT value FROM meta WHERE key='seeded'`).first();
  if (!seeded) {
    const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM products').first();
    if (!count.n) {
      await env.DB.batch(DEMO_PRODUCTS.map((p) => insertProductStmt(env, p)));
    }
    await env.DB.prepare(`INSERT OR REPLACE INTO meta(key, value) VALUES('seeded', '1')`).run();
  }
  schemaReady = true;
}

// Простий rate-limit на D1: не більше `limit` подій за `windowSec` секунд.
export async function checkLimit(env, key, limit, windowSec) {
  const now = Math.floor(Date.now() / 1000);
  const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM hits WHERE key = ? AND ts > ?')
    .bind(key, now - windowSec).first();
  if (row.n >= limit) throw new HttpError('Забагато запитів. Спробуйте за кілька хвилин.', 429);
}
export async function recordHit(env, key) {
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare('INSERT INTO hits(key, ts) VALUES(?, ?)').bind(key, now).run();
  return now;
}
export async function rateLimit(env, key, limit, windowSec) {
  await checkLimit(env, key, limit, windowSec);
  const now = await recordHit(env, key);
  // прибирання старих записів (дешево, рідко)
  if (Math.random() < 0.02) {
    await env.DB.prepare('DELETE FROM hits WHERE ts < ?').bind(now - 86400).run();
  }
}

// ---------- Products ----------
export function rowToProduct(r) {
  if (!r) return null;
  return {
    id: r.id, slug: r.slug, name: r.name, brand: r.brand, category: r.category,
    price: r.price, old_price: r.old_price, capacity_wh: r.capacity_wh, power_w: r.power_w,
    battery: r.battery, weight_kg: r.weight_kg, short: r.short, description: r.description,
    specs: safeParse(r.specs, []), images: safeParse(r.images, []),
    in_stock: !!r.in_stock, is_hit: !!r.is_hit, visible: !!r.visible, sort: r.sort,
    sku: r.sku || '', gtin: r.gtin || '', seo_title: r.seo_title || '', seo_description: r.seo_description || '',
    updated_at: r.updated_at,
  };
}
const safeParse = (s, fallback) => { try { return JSON.parse(s); } catch { return fallback; } };

// Розбір чисел з адмінки/CSV. Порожньо → null; сміття → помилка (а не тихе затирання).
function parseNum(v, label, { integer = true } = {}) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') { if (Number.isFinite(v) && v >= 0) return integer ? Math.round(v) : v; throw new HttpError(`${label}: некоректне число`); }
  let s = String(v).replace(/[\s\u00a0\u202f]/g, '').replace(/(₴|грн\.?|uah)$/i, '');
  if (s === '') return null;
  if (/^\d{1,3}([.,]\d{3})+$/.test(s) && integer) s = s.replace(/[.,]/g, ''); // 37,999 / 1.299.000 — розділювач тисяч
  else s = s.replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(s)) throw new HttpError(`${label}: «${String(v).slice(0, 30)}» — некоректне число`);
  const n = Number(s);
  return integer ? Math.round(n) : Math.round(n * 100) / 100;
}
const intOrNull = (v, label) => parseNum(v, label);
const numOrNull = (v, label) => parseNum(v, label, { integer: false });
const TRUE_WORDS = ['1', 'true', 'так', 'yes', 'y', '+', 'є', 'да', 'on'];
const FALSE_WORDS = ['0', 'false', 'ні', 'no', 'n', '-', 'немає', 'нет', 'off'];
function bool(v, d, label = 'Значення') {
  if (v === undefined || v === null || v === '') return d;
  if (typeof v === 'boolean') return v;
  const s = String(v).trim().toLowerCase();
  if (TRUE_WORDS.includes(s)) return true;
  if (FALSE_WORDS.includes(s)) return false;
  throw new HttpError(`${label}: «${String(v).slice(0, 20)}» — вкажіть так/ні або 1/0`);
}
const CATEGORY_ALIASES = {
  stations: ['stations', 'зарядні станції', 'зарядна станція', 'станції'],
  solar: ['solar', 'сонячні панелі', 'сонячна панель', 'панелі'],
  batteries: ['batteries', 'додаткові батареї', 'батареї', 'акумулятори'],
  accessories: ['accessories', 'аксесуари', 'аксесуар'],
};
function parseCategory(v) {
  const s = String(v ?? '').trim().toLowerCase();
  for (const [id, names] of Object.entries(CATEGORY_ALIASES)) if (names.includes(s)) return id;
  throw new HttpError(`Невідома категорія «${String(v).slice(0, 30)}». Можна: stations, solar, batteries, accessories`);
}

export function slugify(s) {
  const map = { а:'a',б:'b',в:'v',г:'h',ґ:'g',д:'d',е:'e',є:'ie',ж:'zh',з:'z',и:'y',і:'i',ї:'i',й:'i',к:'k',л:'l',м:'m',н:'n',о:'o',п:'p',р:'r',с:'s',т:'t',у:'u',ф:'f',х:'kh',ц:'ts',ч:'ch',ш:'sh',щ:'shch',ь:'',ю:'iu',я:'ia',ы:'y',э:'e',ё:'e',ъ:'' };
  return String(s || '').toLowerCase().split('').map((c) => map[c] ?? c).join('')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
}

// Перевірка контрольної цифри EAN/GTIN
export function validGtin(code) {
  if (!/^(\d{8}|\d{12,14})$/.test(code)) return false;
  const digits = code.split('').map(Number);
  const check = digits.pop();
  const sum = digits.reverse().reduce((s, d, i) => s + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

// Артикул має бути унікальним і не збігатися з автоматичним «VM-<id>» іншого товару
export async function assertUniqueSku(env, sku, id = 0) {
  if (!sku) return;
  const auto = /^VM-(\d+)$/i.exec(sku);
  if (auto && Number(auto[1]) !== id) throw new HttpError(`Артикул «${sku}» зарезервований для товару з кодом ${auto[1]} — оберіть інший`);
  const dup = await env.DB.prepare('SELECT id FROM products WHERE sku = ? AND id != ?').bind(sku, id).first();
  if (dup) throw new HttpError(`Артикул «${sku}» вже є в іншого товару`);
}

// Валідує та нормалізує дані товару з адмінки. partial=true — для часткового оновлення (CSV).
export function cleanProduct(input, { partial = false } = {}) {
  const out = {};
  const has = (k) => Object.prototype.hasOwnProperty.call(input, k);
  if (!partial || has('name')) {
    out.name = str(input.name, 200);
    if (!out.name) throw new HttpError('Вкажіть назву товару');
  }
  if (!partial || has('slug') || has('name')) {
    out.slug = slugify(input.slug || input.name);
    if (!out.slug) throw new HttpError('Некоректний slug (адреса сторінки)');
  }
  if (!partial || has('brand')) out.brand = str(input.brand, 80);
  if (!partial || has('category')) {
    out.category = input.category === undefined || input.category === '' ? 'stations' : parseCategory(input.category);
  }
  if (!partial || has('price')) {
    out.price = intOrNull(input.price, 'Ціна');
    if (!out.price) throw new HttpError('Вкажіть ціну — ціле число більше 0, грн');
    if (out.price > 10_000_000) throw new HttpError('Ціна завелика — перевірте число');
  }
  if (!partial || has('old_price')) {
    out.old_price = intOrNull(input.old_price, 'Стара ціна');
    if (out.old_price !== null && out.price != null && out.old_price <= out.price) out.old_price = null;
  }
  if (!partial || has('capacity_wh')) out.capacity_wh = intOrNull(input.capacity_wh, 'Ємність');
  if (!partial || has('power_w')) out.power_w = intOrNull(input.power_w, 'Потужність');
  if (!partial || has('battery')) out.battery = str(input.battery, 40);
  if (!partial || has('weight_kg')) out.weight_kg = numOrNull(input.weight_kg, 'Вага');
  if (!partial || has('short')) out.short = str(input.short, 300);
  if (!partial || has('description')) out.description = str(input.description, 8000);
  if (!partial || has('specs')) {
    const specs = Array.isArray(input.specs) ? input.specs : [];
    out.specs = JSON.stringify(specs
      .filter((p) => Array.isArray(p) && str(p[0]) && str(p[1]))
      .slice(0, 40).map(([k, v]) => [str(k, 80), str(v, 200)]));
  }
  if (!partial || has('images')) {
    const imgs = Array.isArray(input.images) ? input.images : [];
    out.images = JSON.stringify(imgs.map((u) => str(u, 300))
      .filter((u) => (/^\/(img|assets)\/[\w./-]+$/.test(u) && !u.includes('..')) || /^https:\/\/[^\s"'<>]+$/.test(u)).slice(0, 12));
  }
  if (!partial || has('in_stock')) out.in_stock = bool(input.in_stock, true, 'Наявність') ? 1 : 0;
  if (!partial || has('is_hit')) out.is_hit = bool(input.is_hit, false, 'Хіт') ? 1 : 0;
  if (!partial || has('visible')) out.visible = bool(input.visible, true, 'На сайті') ? 1 : 0;
  if (!partial || has('sort')) out.sort = intOrNull(input.sort, 'Порядок') ?? 100;
  if (!partial || has('sku')) out.sku = str(input.sku, 60);
  if (!partial || has('gtin')) {
    out.gtin = str(input.gtin, 20).replace(/\s/g, '');
    if (out.gtin && !validGtin(out.gtin)) throw new HttpError('Штрихкод (EAN/GTIN) некоректний — перевірте цифри (8, 12, 13 або 14 цифр з контрольною)');
  }
  if (!partial || has('seo_title')) out.seo_title = str(input.seo_title, 120);
  if (!partial || has('seo_description')) out.seo_description = str(input.seo_description, 300);
  return out;
}

export function insertProductStmt(env, p) {
  const c = typeof p.specs === 'string' ? p : { ...p, specs: JSON.stringify(p.specs || []), images: JSON.stringify(p.images || []) };
  return env.DB.prepare(`INSERT INTO products (slug,name,brand,category,price,old_price,capacity_wh,power_w,battery,weight_kg,short,description,specs,images,in_stock,is_hit,visible,sort,sku,gtin,seo_title,seo_description)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(
    c.slug, c.name, c.brand ?? '', c.category ?? 'stations', c.price ?? 0, c.old_price ?? null, c.capacity_wh ?? null,
    c.power_w ?? null, c.battery ?? '', c.weight_kg ?? null, c.short ?? '', c.description ?? '', c.specs, c.images,
    c.in_stock ?? 1, c.is_hit ?? 0, c.visible ?? 1, c.sort ?? 100, c.sku ?? '', c.gtin ?? '', c.seo_title ?? '', c.seo_description ?? '');
}

// Видалити з D1 фото, на які більше не посилається жоден товар
export async function deleteOrphanImages(env, urls) {
  for (const u of urls || []) {
    const m = /^\/img\/([a-f0-9]{24})\.\w+$/.exec(u);
    if (!m) continue;
    const used = await env.DB.prepare('SELECT id FROM products WHERE images LIKE ? LIMIT 1').bind(`%/img/${m[1]}.%`).first();
    if (!used) await env.DB.prepare('DELETE FROM images WHERE id IN (?, ?)').bind(m[1], `${m[1]}_t`).run();
  }
}

export function updateProductStmt(env, id, fields) {
  const keys = Object.keys(fields);
  const sets = keys.map((k) => `${k} = ?`).join(', ');
  return env.DB.prepare(`UPDATE products SET ${sets}, updated_at = datetime('now') WHERE id = ?`)
    .bind(...keys.map((k) => fields[k]), id);
}

// ---------- Telegram ----------
export function tgConfigured(env) {
  return Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID);
}

export async function tgCall(env, method, payload) {
  if (!env.TELEGRAM_BOT_TOKEN) return null;
  const base = env.TELEGRAM_API_BASE || 'https://api.telegram.org';
  try {
    const res = await fetch(`${base}/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => null);
    if (!data || !data.ok) {
      console.log('telegram error', method, res.status, data && data.description);
      return null;
    }
    return data.result;
  } catch (e) {
    console.log('telegram fetch failed', method, String(e));
    return null;
  }
}

export const escHtml = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function tgSendToOwner(env, html, extra = {}) {
  if (!tgConfigured(env)) return Promise.resolve(null);
  return tgCall(env, 'sendMessage', {
    chat_id: env.TELEGRAM_CHAT_ID, text: html, parse_mode: 'HTML', disable_web_page_preview: true, ...extra,
  });
}

export const formatUah = (n) => `${Number(n || 0).toLocaleString('uk-UA').replace(/ /g, ' ')} ₴`;

// ---------- Admin auth (HMAC-токен у HttpOnly cookie) ----------
const enc = new TextEncoder();
async function hmac(secret, data) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(data));
  return btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
const authSecret = (env) => `${env.ADMIN_PASSWORD}::${env.SESSION_SECRET || 'voltmarket'}`;

// «Епоха» сесій: при виході збільшується, і всі видані раніше токени стають недійсними.
async function sessionEpoch(env) {
  const row = await env.DB.prepare(`SELECT value FROM meta WHERE key='session_epoch'`).first();
  return row ? row.value : '0';
}
export async function revokeAdminSessions(env) {
  await env.DB.prepare(`INSERT OR REPLACE INTO meta(key, value) VALUES('session_epoch', ?)`).bind(String(Date.now())).run();
}
export async function makeAdminToken(env, ttlSec = 60 * 60 * 12) {
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  return `${exp}.${await hmac(authSecret(env), `admin.${exp}.${await sessionEpoch(env)}`)}`;
}

export function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export async function isAdmin(request, env) {
  if (!env.ADMIN_PASSWORD) return false;
  const cookie = request.headers.get('cookie') || '';
  const m = cookie.match(/(?:^|;\s*)vm_admin=([^;]+)/);
  if (!m) return false;
  const [exp, sig] = decodeURIComponent(m[1]).split('.');
  if (!exp || !sig || Number(exp) < Date.now() / 1000) return false;
  return timingSafeEqual(sig, await hmac(authSecret(env), `admin.${exp}.${await sessionEpoch(env)}`));
}

export function adminCookie(token, request, maxAge) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `vm_admin=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
}

// Обгортка для обробників: схема БД, помилки, перевірка адміна.
export function handler(fn, { admin = false } = {}) {
  return async (ctx) => {
    try {
      await ensureSchema(ctx.env);
      if (admin) {
        if (!(await isAdmin(ctx.request, ctx.env))) return bad('Потрібен вхід в адмінку', 401);
        // CSRF: змінюючі запити адмінки — лише з нашого JS
        if (ctx.request.method !== 'GET' && ctx.request.headers.get('x-requested-with') !== 'voltmarket') {
          return bad('Заборонено', 403);
        }
      }
      return await fn(ctx);
    } catch (e) {
      if (e instanceof HttpError) return bad(e.message, e.status);
      console.log('unhandled', e && e.stack || String(e));
      return bad('Внутрішня помилка сервера', 500);
    }
  };
}

// Секрет вебхука Telegram: з env або похідний від токена бота (щоб не налаштовувати окремо)
export async function webhookSecret(env) {
  if (env.TELEGRAM_WEBHOOK_SECRET) return env.TELEGRAM_WEBHOOK_SECRET;
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(`webhook:${env.TELEGRAM_BOT_TOKEN || ''}`));
  return btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/[^A-Za-z0-9]/g, '').slice(0, 40);
}

export function randomHex(bytes = 12) {
  const a = crypto.getRandomValues(new Uint8Array(bytes));
  return [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
}
