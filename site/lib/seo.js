// SEO-рендер сторінок на сервері (Cloudflare Pages Functions + HTMLRewriter).
// Пошуковик отримує готовий HTML: товари, тексти, мета-теги й розмітку schema.org.
// Браузер потім «оживляє» сторінку тим самим кодом розмітки (public/assets/js/shared.js).
import { ensureSchema, rowToProduct } from './core.js';
import { loadSettings } from '../functions/api/settings.js';
import {
  CATEGORIES, categoryById, categoryPath, productCard, specRows, money, discount, onSale, saleBadge, plural, esc, icon,
  stars, categoryLinksHtml, keySpecLine, POPULAR_LINKS, filterAndSort, SORTS, readFilters, isFiltering, panelFilterCount, filtersPanelHtml, realPhone, realEmail, fitsHtml,
} from '../public/assets/js/shared.js';
import { CATEGORY_CONTENT, LANDINGS, MIN_INDEXABLE, HOME_CONTENT, isIndexableLanding } from './catalog-pages.js';
import { INFO_PAGES } from './info-pages.js';

export const SITE_NAME = 'ВольтМаркет';
export { plural };

// Ті самі заголовки безпеки, що й у public/_headers (на відповіді Functions _headers не діє)
export const SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  'content-security-policy': "default-src 'self'; img-src 'self' https: data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
};

// ---------- Домен ----------
// SITE_URL (змінна в Cloudflare) — основний домен, напр. https://voltmarket.com.ua.
export const siteBase = (env, url) => (env.SITE_URL ? String(env.SITE_URL).replace(/\/+$/, '') : url.origin);
// Попередні перегляди Cloudflare (<hash>.<project>.pages.dev) не повинні потрапляти в Google
const isPreviewHost = (host) => /\.pages\.dev$/.test(host) && host.split('.').length > 3;
export function canonicalHostRedirect(env, url) {
  if (!env.SITE_URL) return null;
  const target = new URL(env.SITE_URL);
  if (url.host === target.host || !url.host.endsWith('.pages.dev') || isPreviewHost(url.host)) return null;
  return Response.redirect(`${target.origin}${url.pathname}${url.search}`, 301);
}
// Куди вести редиректи: на SITE_URL, якщо відкрито з основної адреси *.pages.dev (один перехід замість двох)
export const canonicalOrigin = (env, url) => (env.SITE_URL && url.host.endsWith('.pages.dev') && !isPreviewHost(url.host) ? siteBase(env, url) : url.origin);
// Адреса зі слешем у кінці → без слеша
export const trailingSlashRedirect = (env, url) => (url.pathname.length > 1 && url.pathname.endsWith('/')
  ? Response.redirect(`${canonicalOrigin(env, url)}${url.pathname.replace(/\/+$/, '')}${url.search}`, 301) : null);
export function htmlHeaders(url, { noindex = false, cache = 'public, max-age=60' } = {}) {
  const h = { 'content-type': 'text/html; charset=utf-8', 'cache-control': cache, ...SECURITY_HEADERS };
  if (noindex || isPreviewHost(url.host)) h['x-robots-tag'] = 'noindex';
  return h;
}

// ---------- Дані ----------
const abs = (base, u) => (!u ? '' : /^https?:\/\//.test(u) ? u : base + u);
export const clip = (s, n) => {
  s = String(s || '').replace(/\s+/g, ' ').trim();
  return s.length > n ? `${s.slice(0, n - 1).replace(/[\s,.;:—-]+\S*$/, '')}…` : s;
};
const ldJson = (obj) => `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`;
const dataScript = (id, data) => `<script type="application/json" id="${id}">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
const isRaster = (u) => Boolean(u) && !/\.svg$/i.test(u);

export async function visibleProducts(env) {
  const list = await loadVisible(env);
  INDEXABLE_CACHE = LANDINGS.filter((l) => isIndexableLanding(l, list)).slice(0, 6);
  return list;
}
async function loadVisible(env) {
  const { results } = await env.DB.prepare(`
    SELECT p.*,
      (SELECT ROUND(AVG(rating), 1) FROM reviews r WHERE r.product_id = p.id AND r.approved = 1) AS rating,
      (SELECT COUNT(*) FROM reviews r WHERE r.product_id = p.id AND r.approved = 1) AS rating_count
    FROM products p WHERE p.visible = 1 ORDER BY p.in_stock DESC, p.sort ASC, p.id ASC`).all();
  return results.map((r) => ({ ...rowToProduct(r), rating: r.rating || 0, rating_count: r.rating_count || 0 }));
}
// Легка версія товару для вбудовування в сторінку (без довгих описів)
const light = ({ description, specs, visible, sort, sku, gtin, seo_title, seo_description, updated_at, ...p }) => p;

// Title до ~65 символів: спершу прибираємо назву магазину, потім «купити»
export function fitTitle(core, { maxLen = 65 } = {}) {
  const full = `${core} | ${SITE_NAME}`;
  if (full.length <= maxLen) return full;
  if (core.length <= maxLen) return core;
  const short = core.replace(/ — купити,?/, ' —').replace(/ — купити в Україні,?/, ' —');
  return short.length <= maxLen ? short : clip(short, maxLen);
}

// ---------- Мета-теги ----------
function headTags(base, s, { title, description, path, image, type = 'website', noindex = false, preload }) {
  const url = base + path;
  const img = (isRaster(image) && abs(base, image)) || `${base}/assets/img/og.jpg?v=2`;
  return [
    `<link rel="canonical" href="${esc(url)}">`,
    noindex ? '<meta name="robots" content="noindex, follow">' : '',
    preload ? `<link rel="preload" as="image" href="${esc(preload)}" fetchpriority="high">` : '',
    `<meta property="og:site_name" content="${SITE_NAME}">`,
    `<meta property="og:type" content="${type}">`,
    '<meta property="og:locale" content="uk_UA">',
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    `<meta property="og:url" content="${esc(url)}">`,
    `<meta property="og:image" content="${esc(img)}">`,
    '<meta name="twitter:card" content="summary_large_image">',
    s.google_site_verification ? `<meta name="google-site-verification" content="${esc(s.google_site_verification)}">` : '',
  ].filter(Boolean).join('\n  ');
}

// Контакти з адмінки підставляються прямо в HTML (не лише через JS)
let INDEXABLE_CACHE = null; // підбірки з ≥3 товарами — для футера
function withSettings(rw, s) {
  if (INDEXABLE_CACHE) {
    rw = rw.on('.js-popular', { element(e) { e.setInnerContent(INDEXABLE_CACHE.map((l) => `<li><a href="/zariadni-stantsii/${l.slug}">${esc(l.h1.replace('Зарядні станції', 'Станції'))}</a></li>`).join(''), { html: true }); } });
  }
  return rw
    .on('[data-setting]', {
      element(e) {
        const key = e.getAttribute('data-setting');
        const v = key === 'phone' ? realPhone(s) : key === 'email' ? realEmail(s) : s[key];
        if (s[key] !== undefined && !v) { e.setAttribute('hidden', ''); return; }
        if (!v) return;
        e.setInnerContent(v);
        if (key === 'phone' && e.tagName === 'a') e.setAttribute('href', `tel:${v.replace(/[^\d+]/g, '')}`);
        if (key === 'email' && e.tagName === 'a') e.setAttribute('href', `mailto:${v}`);
      },
    })
    .on('[data-hide-empty]', {
      element(e) {
        const key = e.getAttribute('data-hide-empty');
        const v = key === 'phone' ? realPhone(s) : key === 'email' ? realEmail(s) : s[key];
        if (s[key] !== undefined && !v) e.remove();
      },
    })
    .on('[data-tg-link]', {
      element(e) {
        if (!s.telegram_username) return;
        e.setAttribute('href', `https://t.me/${s.telegram_username}`);
        e.removeAttribute('hidden');
      },
    });
}

const orgId = (base) => `${base}/#org`;
function siteLd(base, s) {
  const sameAs = [s.telegram_username && `https://t.me/${s.telegram_username}`, s.instagram, s.facebook].filter((u) => u && /^https:\/\//.test(u));
  const phone = realPhone(s);
  return ldJson({
    '@context': 'https://schema.org',
    '@type': 'OnlineStore',
    '@id': orgId(base),
    name: SITE_NAME,
    alternateName: 'VoltMarket',
    url: `${base}/`,
    logo: `${base}/assets/img/logo-512.png`,
    image: `${base}/assets/img/og.jpg?v=2`,
    ...(s.legal_name ? { legalName: s.legal_name } : {}),
    ...(phone ? { telephone: phone } : {}),
    ...(realEmail(s) ? { email: realEmail(s) } : {}),
    ...(s.address ? { address: { '@type': 'PostalAddress', streetAddress: s.address, addressCountry: 'UA' } } : {}),
    ...(phone ? { contactPoint: { '@type': 'ContactPoint', telephone: phone, contactType: 'customer service', availableLanguage: ['uk'], areaServed: 'UA' } } : {}),
    ...(sameAs.length ? { sameAs } : {}),
    areaServed: 'UA',
  }) + ldJson({
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: SITE_NAME,
    url: `${base}/`,
    publisher: { '@id': orgId(base) },
    potentialAction: { '@type': 'SearchAction', target: `${base}/?q={search_term_string}`, 'query-input': 'required name=search_term_string' },
  });
}

const breadcrumbLd = (base, items) => ldJson({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: base + path })),
});
const crumbsHtml = (items) => `<nav class="crumbs" aria-label="Навігація">${items.map(([name, path], i) => (i < items.length - 1 ? `<a href="${path}">${esc(name)}</a>${icon('chevron')}` : `<span aria-current="page">${esc(name)}</span>`)).join('')}</nav>`;

function faqHtml(faq) {
  if (!faq || !faq.length) return '';
  return `<section class="panel seo-text faq"><h2>Часті питання</h2>${faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</section>`;
}

// ---------- Товар: schema.org ----------
function productLd(base, p, s, reviews) {
  const url = `${base}/p/${encodeURIComponent(p.slug)}`;
  const images = p.images.filter(isRaster).map((u) => abs(base, u));
  const d = onSale(p);
  const shippingValue = /^\d+$/.test(String(s.shipping_price ?? '')) ? Number(s.shipping_price) : null;
  const offer = {
    '@type': 'Offer',
    url,
    priceCurrency: 'UAH',
    price: p.price,
    availability: p.in_stock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
    itemCondition: 'https://schema.org/NewCondition',
    seller: { '@type': 'Organization', '@id': orgId(base), name: SITE_NAME, url: `${base}/` },
    ...(d ? { priceSpecification: { '@type': 'UnitPriceSpecification', priceType: 'https://schema.org/StrikethroughPrice', price: p.old_price, priceCurrency: 'UAH' } } : {}),
    ...(shippingValue !== null ? {
      shippingDetails: {
        '@type': 'OfferShippingDetails',
        shippingRate: { '@type': 'MonetaryAmount', value: shippingValue, currency: 'UAH' },
        shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'UA' },
        deliveryTime: {
          '@type': 'ShippingDeliveryTime',
          handlingTime: { '@type': 'QuantitativeValue', minValue: 0, maxValue: 1, unitCode: 'DAY' },
          transitTime: { '@type': 'QuantitativeValue', minValue: 1, maxValue: 3, unitCode: 'DAY' },
        },
      },
    } : {}),
    hasMerchantReturnPolicy: {
      '@type': 'MerchantReturnPolicy',
      applicableCountry: 'UA',
      returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
      merchantReturnDays: 14,
      returnMethod: 'https://schema.org/ReturnByMail',
      returnFees: 'https://schema.org/ReturnFeesCustomerResponsibility',
    },
  };
  const props = [
    p.capacity_wh && { '@type': 'PropertyValue', name: 'Ємність', value: p.capacity_wh, unitText: 'Вт·год' },
    p.power_w && { '@type': 'PropertyValue', name: 'Потужність', value: p.power_w, unitText: 'Вт' },
    p.battery && { '@type': 'PropertyValue', name: 'Тип батареї', value: p.battery },
  ].filter(Boolean);
  const product = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    '@id': `${url}#product`,
    name: p.name,
    sku: p.sku || `VM-${p.id}`,
    ...(p.gtin ? { gtin: p.gtin } : {}),
    url,
    ...(images.length ? { image: images } : {}),
    description: clip(p.description || p.short || p.name, 1000),
    category: categoryById(p.category)?.name,
    ...(p.brand ? { brand: { '@type': 'Brand', name: p.brand } } : {}),
    ...(p.weight_kg ? { weight: { '@type': 'QuantitativeValue', value: p.weight_kg, unitCode: 'KGM' } } : {}),
    ...(props.length ? { additionalProperty: props } : {}),
    offers: offer,
    ...(p.rating_count ? {
      aggregateRating: { '@type': 'AggregateRating', ratingValue: p.rating, reviewCount: p.rating_count, bestRating: 5, worstRating: 1 },
      review: reviews.slice(0, 5).map((r) => ({
        '@type': 'Review',
        author: { '@type': 'Person', name: r.author || 'Покупець' },
        datePublished: r.created_at.slice(0, 10),
        reviewBody: r.text,
        reviewRating: { '@type': 'Rating', ratingValue: r.rating, bestRating: 5, worstRating: 1 },
      })),
    } : {}),
  };
  const cat = categoryById(p.category);
  return ldJson(product) + breadcrumbLd(base, [['Головна', '/'], ...(cat ? [[cat.name, `/${cat.slug}`]] : []), [p.name, `/p/${encodeURIComponent(p.slug)}`]]);
}

// Шаблони title/description для товару (можна перевизначити в адмінці)
function typePrefix(p) {
  const cat = categoryById(p.category);
  if (!cat || !cat.singular) return '';
  const first = cat.singular.toLowerCase().split(' ')[0].slice(0, 6); // «зарядн», «сонячн», «додатк»
  return p.name.toLowerCase().startsWith(first) ? '' : `${cat.singular} `;
}
export function productTitle(p) {
  if (p.seo_title) return p.seo_title;
  const cap = p.capacity_wh && p.category === 'stations' && !p.name.includes(String(p.capacity_wh)) ? ` ${p.capacity_wh} Вт·год` : '';
  const base = `${typePrefix(p)}${p.name}`;
  const price = money(p.price);
  // якщо задовго для видачі Google — спершу прибираємо слово «ціна», потім ємність
  const variants = [`${base}${cap} — ціна ${price}`, `${base}${cap} — ${price}`, `${base} — ціна ${price}`, `${base} — ${price}`];
  const core = variants.find((v) => v.length <= 65) || variants[variants.length - 1];
  return core.length + SITE_NAME.length + 3 <= 65 ? `${core} | ${SITE_NAME}` : core;
}
export function productDescription(p) {
  if (p.seo_description) return p.seo_description;
  const specs = [p.capacity_wh && `${p.capacity_wh} Вт·год`, p.power_w && `${p.power_w} Вт`, p.battery].filter(Boolean).join(', ');
  const d = onSale(p);
  const tail = p.in_stock ? '✓ Доставка 1–2 дні ✓ Оплата при отриманні ✓ Підбір безкоштовно' : 'Очікується — повідомимо про надходження.';
  return clip(`${typePrefix(p)}${p.name}${specs ? `: ${specs}` : ''}. ${d ? `Знижка ${saleBadge(p)}, ціна` : 'Ціна'} ${money(p.price)}. ${tail}`, 165);
}

function reviewsHtml(p, reviews) {
  const list = reviews.length ? reviews.map((r) => `
      <article class="review"><div class="review__head">${stars(r.rating)}<b>${esc(r.author || 'Покупець')}</b><time datetime="${esc(r.created_at.slice(0, 10))}">${esc(r.created_at.slice(0, 10).split('-').reverse().join('.'))}</time></div><p>${esc(r.text)}</p></article>`).join('')
    : '<p class="muted js-no-reviews">Відгуків ще немає — станьте першим.</p>';
  return `<section class="panel reviews" id="reviews" aria-labelledby="reviews-title">
      <h2 id="reviews-title">Відгуки${p.rating_count ? ` <span class="reviews__sum">${stars(p.rating)} ${String(p.rating).replace('.', ',')} · ${p.rating_count} ${plural(p.rating_count, ['відгук', 'відгуки', 'відгуків'])}</span>` : ''}</h2>
      <div class="reviews__list">${list}</div>
      <div class="js-review-form"></div>
    </section>`;
}

export const DELIVERY_HTML = `
      <ul class="info-list">
        <li>${icon('truck')}<span>Доставка Новою поштою 1–2 дні, відправка в день замовлення · <a href="/dostavka-i-oplata">умови</a></span></li>
        <li>${icon('card')}<span>Оплата при отриманні або карткою</span></li>
      </ul>`;

export function productFits(p, all) {
  return LANDINGS.filter((l) => isIndexableLanding(l, all) && l.filter(p)).map((l) => [`/zariadni-stantsii/${l.slug}`, l.short]);
}

function productBodyHtml(p, related, reviews, fits = []) {
  const d = onSale(p);
  const cat = categoryById(p.category);
  const specs = specRows(p);
  const img = p.images[0] || '/assets/img/demo/station-dark.svg';
  return `
      ${crumbsHtml([['Головна', '/'], ...(cat ? [[cat.name, `/${cat.slug}`]] : []), [p.name, '']])}
      <div class="pdp">
        <div class="panel gallery"><div class="gallery__main"><img class="js-main-img" src="${esc(img)}" alt="${esc(p.name)} — фото 1" width="600" height="600" fetchpriority="high"></div></div>
        <div class="panel pdp__aside">
          <h1 class="pdp__title">${esc(p.name)}</h1>
          <div class="pdp__meta">${p.brand ? `<span>Бренд: <b>${esc(p.brand)}</b></span>` : ''}<span>Код: ${esc(p.sku || `VM-${p.id}`)}</span>${p.rating_count ? `<a class="rating-link" href="#reviews">${stars(p.rating)} ${String(p.rating).replace('.', ',')} · ${p.rating_count} ${plural(p.rating_count, ['відгук', 'відгуки', 'відгуків'])}</a>` : ''}</div>
          ${p.short ? `<p class="pdp__short">${esc(p.short)}</p>` : ''}
          ${fitsHtml(fits)}
          <div class="buy-box">
            <div class="buy-box__stock${p.in_stock ? '' : ' buy-box__stock--out'}">${p.in_stock ? '● Є в наявності · відправимо сьогодні' : 'Немає в наявності'}</div>
            <div>${d ? `<span class="price-old">${money(p.old_price)}</span>` : ''}<div class="buy-box__price"><span class="price${d ? ' price--sale' : ''}">${money(p.price)}</span>${d ? `<span class="tag tag--sale">${saleBadge(p)}</span>${discount(p) >= 1 ? `<span class="buy-box__save">Економія ${money(p.old_price - p.price)}</span>` : ''}` : ''}</div></div>
            ${p.in_stock ? `<div class="buy-box__actions"><button class="btn btn-primary btn-lg js-buy">${icon('cart')}<span>Купити</span></button><button class="btn btn-outline btn-lg js-quick">Купити в 1 клік</button></div>` : '<button class="btn btn-outline btn-lg js-notify">Повідомити про наявність</button>'}
          </div>
          ${DELIVERY_HTML}
        </div>
      </div>
      <div class="pdp__sections"><div style="display:grid;gap:20px">
        ${p.description ? `<section class="panel"><h2>Опис ${esc(p.name)}</h2><div class="desc">${esc(p.description)}</div></section>` : ''}
        ${specs.length ? `<section class="panel"><h2>Характеристики</h2><table class="specs"><tbody>${specs.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</tbody></table></section>` : ''}
        ${reviewsHtml(p, reviews)}
      </div></div>
      ${related.length ? `<section class="section" aria-labelledby="rel-title"><div class="section__head"><h2 class="section__title" id="rel-title">Схожі товари</h2></div><div class="grid grid--4">${related.map(productCard).join('')}</div></section>` : ''}`;
}

// ---------- Рендер сторінок ----------
async function notFound(env, url) {
  const nf = await env.ASSETS.fetch(new URL('/404', url));
  return new Response(nf.body, { status: 404, headers: htmlHeaders(url, { noindex: true, cache: 'no-store' }) });
}

export async function renderProduct({ request, env, params }) {
  const url = new URL(request.url);
  const moved = canonicalHostRedirect(env, url);
  if (moved) return moved;
  if (url.pathname.endsWith('/')) return Response.redirect(`${url.origin}${url.pathname.replace(/\/+$/, '')}${url.search}`, 301);
  await ensureSchema(env);
  const base = siteBase(env, url);
  const slug = String(params.slug);
  const row = await env.DB.prepare(`SELECT p.*,
      (SELECT ROUND(AVG(rating), 1) FROM reviews r WHERE r.product_id = p.id AND r.approved = 1) AS rating,
      (SELECT COUNT(*) FROM reviews r WHERE r.product_id = p.id AND r.approved = 1) AS rating_count
    FROM products p WHERE p.slug = ?`).bind(slug).first();
  if (!row || !row.visible) {
    if (row) return Response.redirect(`${siteBase(env, url)}${categoryPath(row.category)}`, 302); // прихований → категорія (тимчасово)
    const r = await env.DB.prepare('SELECT p.slug FROM slug_redirects r JOIN products p ON p.id = r.product_id WHERE r.old_slug = ? AND p.visible = 1').bind(slug).first();
    if (r) return Response.redirect(`${url.origin}/p/${encodeURIComponent(r.slug)}`, 301);
    return notFound(env, url);
  }
  const p = { ...rowToProduct(row), rating: row.rating || 0, rating_count: row.rating_count || 0 };
  const [s, { results: reviews }, all] = await Promise.all([
    loadSettings(env),
    env.DB.prepare('SELECT id, rating, author, text, created_at FROM reviews WHERE product_id = ? AND approved = 1 ORDER BY id DESC LIMIT 30').bind(p.id).all(),
    visibleProducts(env),
  ]);
  const related = all.filter((x) => x.category === p.category && x.id !== p.id).slice(0, 4);
  const fits = productFits(p, all);
  const title = productTitle(p);
  const description = productDescription(p);
  const path = `/p/${encodeURIComponent(p.slug)}`;
  const head = headTags(base, s, { title, description, path, image: p.images[0], type: 'product', preload: p.images[0] || undefined });
  const page = await env.ASSETS.fetch(new URL('/product', url));
  const out = withSettings(new HTMLRewriter(), s)
    .on('title', { element(e) { e.setInnerContent(title); } })
    .on('meta[name="description"]', { element(e) { e.setAttribute('content', description); } })
    .on('head', { element(e) { e.append(`${head}\n  ${productLd(base, p, s, reviews)}\n`, { html: true }); } })
    .on('.js-product', { element(e) { e.setInnerContent(productBodyHtml(p, related, reviews, fits), { html: true }); } })
    .on('body', { element(e) { e.append(dataScript('product-data', { product: p, related: related.map(light), reviews, fits }), { html: true }); } })
    .transform(page);
  return new Response(out.body, { headers: htmlHeaders(url) });
}

// Порожня сітка — та сама розмітка, що й у home.js
const emptyHtml = (filtering) => `<div class="empty" style="grid-column:1/-1">${filtering ? 'Нічого не знайдено. Спробуйте інший запит або' : 'Зараз тут немає товарів.'} <button class="btn btn-ghost js-chat-open-inline" style="color:var(--brand)">${filtering ? 'запитайте консультанта' : 'Запитайте консультанта'}</button></div>`;

// Головна, категорія, посадкова сторінка
export async function renderListing({ request, env }, { kind, cat, landing }) {
  const url = new URL(request.url);
  const moved = trailingSlashRedirect(env, url) || canonicalHostRedirect(env, url);
  if (moved) return moved;
  const page = await env.ASSETS.fetch(new URL('/', url));
  let s;
  let all;
  try {
    await ensureSchema(env);
    [s, all] = await Promise.all([loadSettings(env), visibleProducts(env)]);
  } catch (e) {
    console.log('ssr listing failed', String(e));
    return new Response(page.body, { headers: htmlHeaders(url, { cache: 'no-store' }) });
  }
  const base = siteBase(env, url);
  const isSearch = kind === 'home' && Boolean((url.searchParams.get('q') || '').trim());
  const category = cat ? categoryById(cat) : null;
  const content = cat ? CATEGORY_CONTENT[cat] : null;
  const baseList = landing ? all.filter(landing.filter) : cat ? all.filter((p) => p.category === cat) : all;
  // ті самі фільтри, що й у браузері, — щоб сітка не «стрибала» після завантаження JS
  const f = readFilters(url.searchParams, { withQuery: kind === 'home' });
  if (!baseList.some((p) => p.brand === f.brand)) f.brand = '';
  const { q, brand } = f;
  const filtered = isFiltering(f) || f.sort !== 'popular';
  const list = filtered ? filterAndSort(baseList, f) : baseList;
  const showFilters = baseList.length >= 4;
  const nPanel = panelFilterCount(f);
  const minPrice = baseList.length ? Math.min(...baseList.map((p) => p.price)) : 0;
  const counts = Object.fromEntries(CATEGORIES.map((c) => [c.id, all.filter((p) => p.category === c.id).length]));
  const n = baseList.length;
  const nWord = plural(n, ['модель', 'моделі', 'моделей']);
  const brandList = [...new Set(baseList.map((p) => p.brand).filter(Boolean))].sort();
  const brands = brandList.filter((b) => b !== 'Універсальний').slice(0, 4).join(', ');


  let h1 = '';
  let title;
  let description;
  let path;
  let intro = '';
  let bodyHtml = '';
  let faq = [];
  let crumbs = [];
  if (landing) {
    h1 = landing.h1;
    path = `/zariadni-stantsii/${landing.slug}`;
    title = fitTitle(`${landing.h1.replace(/^Зарядні станції/, 'Зарядна станція')} — купити${minPrice ? `, ціна від ${money(minPrice)}` : ''}`);
    description = clip(`${landing.h1}: ${n} ${nWord}${minPrice ? ` від ${money(minPrice)}` : ''}. ${landing.intro}`, 165);
    intro = landing.intro;
    bodyHtml = landing.body;
    faq = landing.faq;
    crumbs = [['Головна', '/'], ['Зарядні станції', '/zariadni-stantsii'], [landing.h1, path]];
  } else if (category) {
    h1 = content.h1;
    path = `/${category.slug}`;
    title = fitTitle(`${content.h1} — купити${minPrice ? `, ціна від ${money(minPrice)}` : ''}`);
    description = n === 0 ? clip(`${category.name} — зараз немає в наявності. Напишіть у чат — підберемо альтернативу, доставка 1–2 дні.`, 165) : clip(`${category.name}${brands ? ` ${brands}` : ''}: ${n} ${nWord}${minPrice ? ` від ${money(minPrice)}` : ''}. Підбір під ваші прилади, доставка 1–2 дні.`, 165);
    intro = content.intro;
    bodyHtml = content.body;
    faq = content.faq;
    crumbs = [['Головна', '/'], [category.name, path]];
  } else {
    path = '/';
    title = `${SITE_NAME} — зарядні станції й акумулятори для дому`;
    description = 'Портативні зарядні станції та акумулятори для дому під час відключень світла. Підбір під ваші прилади, доставка 1–2 дні, оплата при отриманні.';
  }
  if (isSearch) title = `Пошук: ${q} — ${SITE_NAME}`;
  const noindex = isSearch || n === 0 || Boolean(landing && !isIndexableLanding(landing, all));
  const indexable = LANDINGS.filter((l) => isIndexableLanding(l, all));
  const head = headTags(base, s, { title, description, path, noindex });
  const ld = kind === 'home' ? siteLd(base, s) : breadcrumbLd(base, crumbs);

  // Чіпи-посилання: категорії, а на станціях — ще й підбірки
  const chipLinks = (cat === 'stations' || landing)
    ? [['/zariadni-stantsii', 'Усі станції', !landing], ...LANDINGS.filter((l) => indexable.includes(l) || l === landing).map((l) => [`/zariadni-stantsii/${l.slug}`, l.short, l === landing])]
    : [['/', 'Усі товари', !cat], ...CATEGORIES.filter((c) => counts[c.id]).map((c) => [`/${c.slug}`, c.name, cat === c.id])];
  const chipsHtml = chipLinks.map(([href, name, on]) => `<a class="chip" href="${href}"${on ? ' aria-current="page"' : ''}>${esc(name)}</a>`).join('');
  const hits = all.filter((p) => p.is_hit && p.in_stock).slice(0, 4);

  let rw = withSettings(new HTMLRewriter(), s)
    .on('.js-filters-toggle', { element(e) {
      if (!showFilters) return;
      e.removeAttribute('hidden');
      if (nPanel) e.setAttribute('aria-expanded', 'true');
    } })
    .on('.js-filters-count', { element(e) { if (nPanel) { e.removeAttribute('hidden'); e.setInnerContent(String(nPanel)); } } })
    .on('.js-filters', { element(e) {
      if (!showFilters) return;
      e.setInnerContent(filtersPanelHtml(baseList, f), { html: true });
      if (nPanel) e.removeAttribute('hidden');
    } })
    .on('.catalog-bar__sort', { element(e) { if (!baseList.length) e.setAttribute('hidden', ''); } })
    .on('.js-sort option', { element(e) { if (e.getAttribute('value') === f.sort) e.setAttribute('selected', ''); } })
    .on('.js-brand', { element(e) {
      if (brandList.length < 2) e.setAttribute('hidden', '');
      e.setInnerContent(`<option value="">Усі бренди</option>${brandList.map((b) => `<option${b === brand ? ' selected' : ''}>${esc(b)}</option>`).join('')}`, { html: true });
    } })
    .on('title', { element(e) { e.setInnerContent(title); } })
    .on('meta[name="description"]', { element(e) { e.setAttribute('content', description); } })
    .on('head', { element(e) { e.append(`${head}\n  ${ld}\n`, { html: true }); } })
    .on('.js-cats', { element(e) { e.setInnerContent(categoryLinksHtml(landing ? 'stations' : cat, counts), { html: true }); } })
    .on('.js-chips', { element(e) { e.setInnerContent(chipsHtml, { html: true }); } })
    .on('.js-grid', { element(e) { e.setInnerContent(list.length ? list.map((p, i) => productCard(p, kind === 'home' ? 99 : i)).join('') : emptyHtml(filtered), { html: true }); } })
    .on('.js-popular', { element(e) { e.setInnerContent(indexable.slice(0, 6).map((l) => `<li><a href="/zariadni-stantsii/${l.slug}">${esc(l.h1.replace('Зарядні станції', 'Станції'))}</a></li>`).join(''), { html: true }); } })
    .on('.js-note', {
      element(e) {
        if (!filtered) return;
        e.removeAttribute('hidden');
        e.setInnerContent(`Знайдено товарів: <b>${list.length}</b> · <a href="${path === '/' ? '/' : path}#catalog" style="color:var(--brand-text);font-weight:600">скинути фільтри</a>`, { html: true });
      },
    })
    .on('.js-hits', { element(e) { e.setInnerContent(hits.map(productCard).join(''), { html: true }); } })
    .on('body', { element(e) { e.append(dataScript('page-data', { kind, cat: cat || '', landing: landing?.slug || '', filtered, products: (kind === 'home' ? all : baseList).map(light) }), { html: true }); } });
  if (kind !== 'home' || isSearch) {
    rw = rw.on('.js-home', { element(e) { e.remove(); } });
  }
  if (kind === 'home' && !isSearch) {
    rw = rw.on('#consult', { element(e) { e.after(`<section class="panel seo-text">${HOME_CONTENT}</section>`, { html: true }); } });
  }
  if (isSearch) {
    rw = rw.on('#catalog-title', { element(e) { e.tagName = 'h1'; e.setInnerContent(`Результати пошуку «${q}»`); } });
  }
  if (kind !== 'home') {
    rw = rw
      .on('#catalog-title', { element(e) { e.tagName = 'h1'; e.setInnerContent(h1); } })
      .on('#catalog', {
        element(e) {
          e.prepend(crumbsHtml(crumbs), { html: true });
          e.after(`${bodyHtml ? `<section class="panel seo-text">${bodyHtml}</section>` : ''}${faqHtml(faq)}`, { html: true });
        },
      })
      .on('#catalog .section__head', { element(e) { if (intro) e.after(`<div class="seo-intro"><p class="js-intro">${esc(intro)}</p><button type="button" class="link-btn js-intro-more" hidden>Детальніше</button></div>`, { html: true }); } });
  }
  return new Response(rw.transform(page).body, { headers: htmlHeaders(url, { noindex }) });
}

// Картка «Потрібна допомога?» поруч з інфосторінками
function helpCard(s) {
  const phone = realPhone(s);
  return `<aside class="panel help-card" aria-label="Звʼязатися з нами">
      <h2>Потрібна допомога?</h2>
      <p>Підберемо станцію, підкажемо з доставкою й оплатою.</p>
      ${phone ? `<a class="btn btn-outline btn-block" href="tel:${esc(phone.replace(/[^\d+]/g, ''))}">${icon('phone')}${esc(phone)}</a>` : ''}
      <button class="btn btn-primary btn-block js-chat-open">${icon('chat')}Написати в чат</button>
      ${s.hours ? `<p class="muted">${esc(s.hours)}</p>` : ''}
    </aside>`;
}

export async function renderInfo({ request, env }, key) {
  const url = new URL(request.url);
  const moved = trailingSlashRedirect(env, url) || canonicalHostRedirect(env, url);
  if (moved) return moved;
  let s;
  try { await ensureSchema(env); s = await loadSettings(env); } catch { s = {}; }
  const pageDef = INFO_PAGES[key](s);
  const base = siteBase(env, url);
  const path = `/${key}`;
  const fullTitle = `${pageDef.title} | ${SITE_NAME}`;
  const head = headTags(base, s, { title: fullTitle, description: pageDef.description, path });
  const shell = await env.ASSETS.fetch(new URL('/page', url));
  const out = withSettings(new HTMLRewriter(), s)
    .on('title', { element(e) { e.setInnerContent(fullTitle); } })
    .on('meta[name="description"]', { element(e) { e.setAttribute('content', pageDef.description); } })
    .on('head', { element(e) { e.append(`${head}\n  ${breadcrumbLd(base, [['Головна', '/'], [pageDef.h1, path]])}\n`, { html: true }); } })
    .on('.js-page', { element(e) { e.setInnerContent(`${crumbsHtml([['Головна', '/'], [pageDef.h1, path]])}<div class="info-layout"><article class="panel seo-text info-page"><h1>${esc(pageDef.h1)}</h1>${pageDef.html}</article>${helpCard(s)}</div>`, { html: true }); } })
    .transform(shell);
  return new Response(out.body, { headers: htmlHeaders(url) });
}

export { POPULAR_LINKS, keySpecLine, CATEGORIES, LANDINGS };
