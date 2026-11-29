// SEO: серверний рендер вмісту для пошуковиків і прев'ю в месенджерах (Telegram, Viber, Facebook).
// Сторінки віддаються як звичайний HTML з товарами, мета-тегами та розміткою schema.org,
// а вже в браузері JS «оживляє» їх (кошик, чат, фільтри).
import { escHtml, rowToProduct } from './core.js';
import { loadSettings } from '../functions/api/settings.js';

export const SITE_NAME = 'ВольтМаркет';

// Ті самі заголовки безпеки, що й у public/_headers (на відповіді Functions _headers не діє)
export const SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  'content-security-policy': "default-src 'self'; img-src 'self' https: data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
};
export const htmlHeaders = (extra = {}) => ({ 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=60', ...SECURITY_HEADERS, ...extra });

// Правильне узгодження числівника: 1 товар, 2 товари, 5 товарів
export function plural(n, [one, few, many]) {
  const a = Math.abs(n) % 100, b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b === 1) return one;
  if (b >= 2 && b <= 4) return few;
  return many;
}
export const CATEGORY_NAMES = {
  stations: 'Зарядні станції', solar: 'Сонячні панелі', batteries: 'Додаткові батареї', accessories: 'Аксесуари',
};

const abs = (origin, u) => (!u ? '' : /^https?:\/\//.test(u) ? u : origin + u);
const money = (n) => `${Number(n || 0).toLocaleString('uk-UA').replace(/[\u00a0\u202f]/g, ' ')}\u00a0₴`;
// JSON всередині <script>: екрануємо «<», щоб не можна було закрити тег
const ldJson = (obj) => `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`;
const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s; };

export async function visibleProducts(env) {
  const { results } = await env.DB.prepare('SELECT * FROM products WHERE visible = 1 ORDER BY in_stock DESC, sort ASC, id ASC').all();
  return results.map(rowToProduct);
}

// Спільні мета-теги для <head>
export async function headTags(env, origin, { title, description, path, image, type = 'website', noindex = false }) {
  const s = await loadSettings(env);
  const url = origin + path;
  // SVG не підтримують прев'ю соцмереж — тоді беремо загальний банер
  const img = (image && !/\.svg$/i.test(image) && abs(origin, image)) || `${origin}/assets/img/og.jpg`;
  return [
    `<link rel="canonical" href="${escHtml(url)}">`,
    noindex ? '<meta name="robots" content="noindex">' : '',
    `<meta property="og:site_name" content="${SITE_NAME}">`,
    `<meta property="og:type" content="${type}">`,
    `<meta property="og:locale" content="uk_UA">`,
    `<meta property="og:title" content="${escHtml(title)}">`,
    `<meta property="og:description" content="${escHtml(description)}">`,
    `<meta property="og:url" content="${escHtml(url)}">`,
    `<meta property="og:image" content="${escHtml(img)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    s.google_site_verification ? `<meta name="google-site-verification" content="${escHtml(s.google_site_verification)}">` : '',
  ].filter(Boolean).join('\n  ');
}

// Статична картка товару (та сама розмітка, що й у JS — без «стрибка» після завантаження)
export function cardHtml(p) {
  const d = p.old_price && p.old_price > p.price ? Math.round((1 - p.price / p.old_price) * 100) : 0;
  const specs = [p.capacity_wh && `${p.capacity_wh} Вт·год`, p.power_w && `${p.power_w} Вт`, p.battery].filter(Boolean).join(' · ');
  const url = `/p/${encodeURIComponent(p.slug)}`;
  return `<article class="card${p.in_stock ? '' : ' card--out'}">
      <a class="card__media" href="${url}" tabindex="-1" aria-hidden="true"><span class="card__badges">${d ? `<span class="tag tag--sale">−${d}%</span>` : ''}${p.is_hit ? '<span class="tag tag--hit">Хіт</span>' : ''}</span><img src="${escHtml(p.images[0] || '/assets/img/demo/station-dark.svg')}" alt="${escHtml(p.name)}" loading="lazy" width="220" height="220"></a>
      <a class="card__title" href="${url}">${escHtml(p.name)}</a>
      <div class="card__specs">${escHtml(specs)}</div>
      <div class="card__bottom"><div><span class="price-old">${d ? money(p.old_price) : ''}</span><span class="price${d ? ' price--sale' : ''}">${money(p.price)}</span></div></div>
      <div class="stock${p.in_stock ? '' : ' stock--out'}">${p.in_stock ? 'Є в наявності' : 'Немає в наявності'}</div>
    </article>`;
}

export function productLd(origin, p) {
  const url = `${origin}/p/${encodeURIComponent(p.slug)}`;
  const props = [
    p.capacity_wh && { '@type': 'PropertyValue', name: 'Ємність', value: p.capacity_wh, unitText: 'Вт·год' },
    p.power_w && { '@type': 'PropertyValue', name: 'Потужність', value: p.power_w, unitText: 'Вт' },
    p.battery && { '@type': 'PropertyValue', name: 'Тип батареї', value: p.battery },
  ].filter(Boolean);
  const product = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: p.name,
    sku: String(p.id),
    url,
    image: (p.images.length ? p.images : ['/assets/img/og.jpg']).map((u) => abs(origin, u)),
    description: clip(p.short || p.description || p.name, 500),
    ...(p.brand ? { brand: { '@type': 'Brand', name: p.brand } } : {}),
    ...(p.weight_kg ? { weight: { '@type': 'QuantitativeValue', value: p.weight_kg, unitCode: 'KGM' } } : {}),
    ...(props.length ? { additionalProperty: props } : {}),
    offers: {
      '@type': 'Offer',
      url,
      priceCurrency: 'UAH',
      price: p.price,
      availability: p.in_stock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      itemCondition: 'https://schema.org/NewCondition',
      seller: { '@type': 'Organization', name: SITE_NAME },
    },
  };
  const crumbs = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Головна', item: `${origin}/` },
      { '@type': 'ListItem', position: 2, name: CATEGORY_NAMES[p.category] || 'Каталог', item: `${origin}/?cat=${p.category}` },
      { '@type': 'ListItem', position: 3, name: p.name, item: url },
    ],
  };
  return ldJson(product) + ldJson(crumbs);
}

export async function siteLd(env, origin) {
  const s = await loadSettings(env);
  return ldJson({
    '@context': 'https://schema.org',
    '@type': 'OnlineStore',
    name: SITE_NAME,
    url: `${origin}/`,
    logo: `${origin}/assets/img/og.jpg`,
    ...(s.phone && !/0{6}/.test(s.phone) ? { telephone: s.phone } : {}),
    ...(s.email && !s.email.endsWith('example.com') ? { email: s.email } : {}),
    areaServed: 'UA',
  }) + ldJson({
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: SITE_NAME,
    url: `${origin}/`,
    potentialAction: { '@type': 'SearchAction', target: `${origin}/?q={search_term_string}`, 'query-input': 'required name=search_term_string' },
  });
}

// Текстова версія сторінки товару (видно пошуковику й поки вантажиться JS)
export function productBodyHtml(p) {
  const d = p.old_price && p.old_price > p.price ? Math.round((1 - p.price / p.old_price) * 100) : 0;
  const specs = [
    p.capacity_wh && ['Ємність', `${p.capacity_wh} Вт·год`],
    p.power_w && ['Потужність', `${p.power_w} Вт`],
    p.battery && ['Тип батареї', p.battery],
    p.weight_kg && ['Вага', `${String(p.weight_kg).replace('.', ',')} кг`],
    ...p.specs,
  ].filter(Boolean);
  const cat = CATEGORY_NAMES[p.category];
  return `
      <nav class="crumbs" aria-label="Навігація"><a href="/">Головна</a> › ${cat ? `<a href="/?cat=${p.category}#catalog">${cat}</a> › ` : ''}<span>${escHtml(p.name)}</span></nav>
      <div class="pdp">
        <div class="panel gallery"><div class="gallery__main"><img src="${escHtml(p.images[0] || '/assets/img/demo/station-dark.svg')}" alt="${escHtml(p.name)}" width="600" height="600"></div></div>
        <div class="panel pdp__aside">
          <h1 class="pdp__title">${escHtml(p.name)}</h1>
          ${p.short ? `<p class="pdp__short">${escHtml(p.short)}</p>` : ''}
          <div class="buy-box">
            <div class="buy-box__stock${p.in_stock ? '' : ' buy-box__stock--out'}">${p.in_stock ? '● Є в наявності' : 'Немає в наявності'}</div>
            <div>${d ? `<span class="price-old">${money(p.old_price)}</span>` : ''}<div class="buy-box__price"><span class="price${d ? ' price--sale' : ''}">${money(p.price)}</span></div></div>
          </div>
        </div>
      </div>
      <div class="pdp__sections"><div style="display:grid;gap:20px">
        ${p.description ? `<section class="panel"><h2>Опис</h2><div class="desc">${escHtml(p.description)}</div></section>` : ''}
        ${specs.length ? `<section class="panel"><h2>Характеристики</h2><table class="specs"><tbody>${specs.map(([k, v]) => `<tr><th scope="row">${escHtml(k)}</th><td>${escHtml(v)}</td></tr>`).join('')}</tbody></table></section>` : ''}
      </div></div>`;
}

export { clip, money as formatPrice };
