// Спільний код для браузера і сервера (Cloudflare Functions імпортують цей файл).
// Тут — категорії, форматування і розмітка картки товару, щоб HTML з сервера й з JS збігався.

export const CATEGORIES = [
  { id: 'stations', slug: 'zariadni-stantsii', name: 'Зарядні станції', singular: 'Зарядна станція', icon: 'station' },
  { id: 'solar', slug: 'soniachni-paneli', name: 'Сонячні панелі', singular: 'Сонячна панель', icon: 'solar' },
  { id: 'batteries', slug: 'dodatkovi-batarei', name: 'Акумулятори', singular: 'Акумулятор', icon: 'battery' },
  { id: 'accessories', slug: 'aksesuary', name: 'Аксесуари', singular: '', icon: 'plug' },
];
export const categoryById = (id) => CATEGORIES.find((c) => c.id === id);
export const categoryPath = (id) => { const c = categoryById(id); return c ? `/${c.slug}` : '/'; };

// Популярні посадкові сторінки (для меню й футера)
export const POPULAR_LINKS = [
  ['/zariadni-stantsii/dlia-kotla', 'Станції для котла'],
  ['/zariadni-stantsii/dlia-kvartyry', 'Станції для квартири'],
  ['/zariadni-stantsii/dlia-budynku', 'Станції для будинку'],
  ['/zariadni-stantsii/lifepo4', 'Станції LiFePO4'],
  ['/zariadni-stantsii/ecoflow', 'EcoFlow'],
  ['/zariadni-stantsii/oukitel', 'Oukitel'],
];

export const ICONS = '/assets/img/icons.svg';
export const icon = (name, cls = 'icon') => `<svg class="${cls}" aria-hidden="true"><use href="${ICONS}#${name}"/></svg>`;
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const money = (n) => `${Number(n || 0).toLocaleString('uk-UA').replace(/[  ]/g, ' ')} ₴`;
export const discount = (p) => (p.old_price && p.old_price > p.price ? Math.round((1 - p.price / p.old_price) * 100) : 0);
// Є знижка (стара ціна більша за поточну) — показуємо закреслену ціну навіть якщо знижка менша за 1%
export const onSale = (p) => Boolean(p.old_price && p.old_price > p.price);
// Значок знижки: «−7%», а для знижки менше 1% — сума («−100 ₴»)
export const saleBadge = (p) => { const d = discount(p); return d >= 1 ? `−${d}%` : `−${money(p.old_price - p.price)}`; };
export const productUrl = (p) => `/p/${encodeURIComponent(p.slug)}`;
export const fallbackImg = '/assets/img/demo/station-dark.svg';

// Мініатюра 480 px для карток: для фото з адмінки (/img/<id>_t.webp)
// і для фото, викладених статикою (/assets/products/<slug>/<n>_t.webp)
export const thumbUrl = (u) => {
  const m = /^\/img\/([a-f0-9]{24})\.\w+$/.exec(u || '');
  if (m) return `/img/${m[1]}_t.webp`;
  const s = /^(\/assets\/products\/[\w-]+\/\d+(?:-[a-f0-9]{8})?)\.webp$/.exec(u || '');
  return s ? `${s[1]}_t.webp` : u;
};

// 1 товар, 2 товари, 5 товарів
export function plural(n, [one, few, many]) {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b === 1) return one;
  if (b >= 2 && b <= 4) return few;
  return many;
}

// Характеристики без дублів: «Потужність» не показуємо, якщо є «Вихідна потужність» тощо
export function specRows(p) {
  const base = [
    p.capacity_wh && ['Ємність', `${Number(p.capacity_wh).toLocaleString('uk-UA').replace(/[  ]/g, ' ')} Вт·год`],
    p.power_w && ['Потужність', `${Number(p.power_w).toLocaleString('uk-UA').replace(/[  ]/g, ' ')} Вт`],
    p.battery && ['Тип батареї', p.battery],
    p.weight_kg && ['Вага', `${String(p.weight_kg).replace('.', ',')} кг`],
  ].filter(Boolean);
  const custom = p.specs || [];
  const names = custom.map(([k]) => k.toLowerCase());
  return [...base.filter(([k]) => !names.some((n) => n.includes(k.toLowerCase()))), ...custom];
}

export const keySpecLine = (p) => [p.capacity_wh && `${p.capacity_wh} Вт·год`, p.power_w && `${p.power_w} Вт`, p.battery].filter(Boolean).join(' · ');

export function stars(rating) {
  const r = Math.round(rating * 2) / 2;
  return `<span class="stars" role="img" aria-label="Рейтинг ${String(r).replace('.', ',')} з 5">${'★★★★★'.split('').map((s, i) => `<i class="${i < Math.floor(r) ? 'on' : i < r ? 'half' : ''}">★</i>`).join('')}</span>`;
}

// i — позиція в сітці: перші 2 фото вантажимо одразу (вони на першому екрані)
export function productCard(p, i = 99) {
  const d = onSale(p);
  const img = thumbUrl(p.images?.[0]) || fallbackImg;
  return `
  <article class="card${p.in_stock ? '' : ' card--out'}">
    <a class="card__media" href="${productUrl(p)}" tabindex="-1" aria-hidden="true">
      <span class="card__badges">${d ? `<span class="tag tag--sale">${saleBadge(p)}</span>` : ''}${p.is_hit ? '<span class="tag tag--hit">Хіт</span>' : ''}</span>
      <img src="${esc(img)}" alt="${esc(p.name)}" ${i < 2 ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" width="220" height="220">
    </a>
    <a class="card__title" href="${productUrl(p)}">${esc(p.name)}</a>
    <div class="card__specs">${esc(keySpecLine(p))}</div>
    ${p.rating_count ? `<div class="card__rating">${stars(p.rating)}<span>${p.rating_count}</span></div>` : ''}
    <div class="card__bottom">
      <div>
        <span class="price-old">${d ? money(p.old_price) : ''}</span>
        <span class="price${d ? ' price--sale' : ''}">${money(p.price)}</span>
      </div>
      ${p.in_stock ? `<button class="cart-btn" data-id="${p.id}" aria-label="Додати в кошик">${icon('cart')}</button>` : ''}
    </div>
    <div class="stock${p.in_stock ? '' : ' stock--out'}">${p.in_stock ? 'Є в наявності' : 'Немає в наявності'}</div>
  </article>`;
}

export const SORTS = ['popular', 'cheap', 'expensive', 'capacity', 'power'];
// Діапазони для фільтрів: [id, підпис, від, до]
export const CAP_RANGES = [['c1', 'до 600 Вт·год', 0, 599], ['c2', '600–1200 Вт·год', 600, 1200], ['c3', '1200–2000 Вт·год', 1201, 2000], ['c4', 'від 2000 Вт·год', 2001, 1e9]];
export const POW_RANGES = [['w1', 'до 1000 Вт', 0, 999], ['w2', '1000–2000 Вт', 1000, 1999], ['w3', 'від 2000 Вт', 2000, 1e9]];
const inRanges = (v, ids, ranges) => !ids.length || ranges.some(([id, , a, b]) => ids.includes(id) && v >= a && v <= b);
// Ціна з адреси: від'ємні й нечислові значення ігноруємо (не «−5» → 5)
const intParam = (v) => { const s = String(v || '').trim(); if (s.startsWith('-')) return 0; const n = parseInt(s.replace(/\D/g, ''), 10); return Number.isFinite(n) && n > 0 ? n : 0; };

// Фільтри з адреси сторінки (однаково на сервері й у браузері)
export function readFilters(params, { withQuery = true } = {}) {
  const list = (k, ranges) => (params.get(k) || '').split(',').filter((x) => ranges.some(([id]) => id === x));
  let pmin = intParam(params.get('pmin'));
  let pmax = intParam(params.get('pmax'));
  if (pmin && pmax && pmin > pmax) [pmin, pmax] = [pmax, pmin]; // «від» більше за «до» — міняємо місцями
  return {
    q: withQuery ? (params.get('q') || '').trim().slice(0, 100) : '',
    brand: params.get('brand') || '',
    sort: SORTS.includes(params.get('sort')) ? params.get('sort') : 'popular',
    pmin,
    pmax,
    cap: list('cap', CAP_RANGES),
    pow: list('pow', POW_RANGES),
    stock: params.get('stock') === '1',
  };
}
export function filtersQuery(f) {
  const p = new URLSearchParams();
  if (f.q) p.set('q', f.q);
  if (f.brand) p.set('brand', f.brand);
  if (f.pmin) p.set('pmin', f.pmin);
  if (f.pmax) p.set('pmax', f.pmax);
  if (f.cap.length) p.set('cap', f.cap.join(','));
  if (f.pow.length) p.set('pow', f.pow.join(','));
  if (f.stock) p.set('stock', '1');
  if (f.sort !== 'popular') p.set('sort', f.sort);
  return p.toString();
}
// скільки фільтрів панелі увімкнено (без пошуку, бренду й сортування)
export const panelFilterCount = (f) => (f.pmin || f.pmax ? 1 : 0) + f.cap.length + f.pow.length + (f.stock ? 1 : 0);
export const isFiltering = (f) => Boolean(f.q || f.brand || panelFilterCount(f));

// Панель фільтрів: показуємо лише ті діапазони, у які потрапляє хоч один товар сторінки
export function filtersPanelHtml(list, f) {
  const group = (title, name, ranges, field) => {
    const rows = ranges.map(([id, label, a, b]) => [id, label, list.filter((p) => (p[field] || 0) >= a && (p[field] || 0) <= b && p[field]).length]).filter(([, , n]) => n);
    if (rows.length < 2) return '';
    return `<fieldset class="filters__group"><legend>${title}</legend><div class="filters__chips">${rows.map(([id, label, n]) => `
      <label class="fchip"><input type="checkbox" name="${name}" value="${id}"${f[name].includes(id) ? ' checked' : ''}><span>${label} <i>${n}</i></span></label>`).join('')}</div></fieldset>`;
  };
  const prices = list.map((p) => p.price);
  const lo = prices.length ? Math.min(...prices) : 0;
  const hi = prices.length ? Math.max(...prices) : 0;
  const out = list.filter((p) => !p.in_stock).length;
  return `
    <fieldset class="filters__group"><legend>Ціна, ₴</legend><div class="filters__price">
      <input class="input" name="pmin" type="text" inputmode="numeric" maxlength="7" placeholder="від ${lo}" value="${f.pmin || ''}" aria-label="Ціна від">
      <span aria-hidden="true">—</span>
      <input class="input" name="pmax" type="text" inputmode="numeric" maxlength="7" placeholder="до ${hi}" value="${f.pmax || ''}" aria-label="Ціна до">
    </div></fieldset>
    ${group('Ємність', 'cap', CAP_RANGES, 'capacity_wh')}
    ${group('Потужність', 'pow', POW_RANGES, 'power_w')}
    ${out ? `<label class="filters__check"><input type="checkbox" name="stock" value="1"${f.stock ? ' checked' : ''}> Лише в наявності</label>` : ''}
    <div class="filters__actions"><button type="reset" class="btn btn-ghost js-filters-reset">Скинути фільтри</button></div>`;
}

// Слова, за якими шукають, але яких немає в назвах товарів
const SEARCH_WORDS = {
  stations: 'зарядна станція зарядні станції електростанція портативна портативні павербанк дбж ups безперебійник котел котла холодильник холодильника роутер роутера квартира квартири будинок будинку дім дому',
  batteries: 'акумулятор акумулятори аккумулятор аккумулятори батарея батареї акб накопичувач',
  solar: 'сонячна панель сонячні панелі',
  accessories: 'аксесуар аксесуари чохол',
};
const BRAND_UA = { ecoflow: 'екофлоу екофлов', oukitel: 'оукітел укітел', tallpower: 'толпавер талпауер', oscal: 'оскал', necespow: 'несеспоу', gaiaray: 'гайарей', solarplay: 'соларплей', datouboss: 'датоубос датубос', iee: 'іее' };
// моделі кирилицею: «дельта», «стрім», «ейр»
const MODEL_UA = { delta: 'дельта делта', stream: 'стрім стрим', air: 'ейр еир', ultra: 'ультра', classic: 'класік класик', pro: 'про', plus: 'плюс', powermax: 'павермакс' };
const SEARCH_STOP = new Set(['для', 'на', 'до', 'від', 'з', 'із', 'і', 'й', 'та', 'в', 'у', 'купити', 'ціна']);

export function filterAndSort(list, { q = '', brand = '', sort = 'popular', pmin = 0, pmax = 0, cap = [], pow = [], stock = false } = {}) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const out = list.filter((p) => {
    if (brand && p.brand !== brand) return false;
    if (pmin && p.price < pmin) return false;
    if (pmax && p.price > pmax) return false;
    if (stock && !p.in_stock) return false;
    if (!inRanges(p.capacity_wh || 0, cap, CAP_RANGES) || (cap.length && !p.capacity_wh)) return false;
    if (!inRanges(p.power_w || 0, pow, POW_RANGES) || (pow.length && !p.power_w)) return false;
    if (!words.length) return true;
    const base = `${p.name} ${p.brand} ${p.short} ${p.capacity_wh || ''} ${p.power_w || ''} ${p.battery}`.toLowerCase();
    const extra = base.split(/[^a-z0-9]+/).map((t) => MODEL_UA[t] || '').join(' ');
    const hay = `${base} ${extra} ${SEARCH_WORDS[p.category] || ''} ${BRAND_UA[String(p.brand).toLowerCase()] || ''}`.toLowerCase();
    // слово збігається з початком слова в описі; кирилиця — ще й без закінчення («котла» → «котл…»)
    const tokens = hay.split(/[^a-zа-яіїєґ0-9'ʼ]+/i).filter(Boolean);
    const hit = (w) => tokens.some((t) => t.startsWith(w)) || (/[а-яіїєґ]/.test(w) && w.length > 5 && tokens.some((t) => t.startsWith(w.slice(0, -2))));
    return words.every((w) => SEARCH_STOP.has(w) || hit(w));
  });
  if (sort === 'cheap') out.sort((a, b) => a.price - b.price);
  if (sort === 'expensive') out.sort((a, b) => b.price - a.price);
  if (sort === 'capacity') out.sort((a, b) => (b.capacity_wh || 0) - (a.capacity_wh || 0));
  if (sort === 'power') out.sort((a, b) => (b.power_w || 0) - (a.power_w || 0));
  if (sort !== 'popular') out.sort((a, b) => Number(b.in_stock) - Number(a.in_stock));
  return out;
}

// Справжній телефон (не заглушка з шаблону)
export const realPhone = (s) => (s && s.phone && !/0{6}/.test(s.phone.replace(/\D/g, '')) ? s.phone : '');
export const realEmail = (s) => (s && s.email && !/@example\.(com|org)$/i.test(s.email) ? s.email : '');

// Підбірки, у які потрапляє товар («Підходить для …»)
export const fitsHtml = (fits) => (fits && fits.length ? `<div class="fits"><span>Підходить:</span>${fits.map(([href, label]) => `<a class="chip" href="${esc(href)}">${esc(label)}</a>`).join('')}</div>` : '');

export const categoryLinksHtml = (current, counts = {}) => CATEGORIES.filter((c) => counts[c.id] || !Object.keys(counts).length).map((c) => `
    <li><a class="cat-link" href="/${c.slug}" aria-current="${current === c.id}">${icon(c.icon)}${c.name}<span class="count">${counts[c.id] || ''}</span></a></li>`).join('');
