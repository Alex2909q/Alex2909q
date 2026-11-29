// Спільний код для браузера і сервера (Cloudflare Functions імпортують цей файл).
// Тут — категорії, форматування і розмітка картки товару, щоб HTML з сервера й з JS збігався.

export const CATEGORIES = [
  { id: 'stations', slug: 'zariadni-stantsii', name: 'Зарядні станції', singular: 'Зарядна станція', icon: 'station' },
  { id: 'solar', slug: 'soniachni-paneli', name: 'Сонячні панелі', singular: 'Сонячна панель', icon: 'solar' },
  { id: 'batteries', slug: 'dodatkovi-batarei', name: 'Додаткові батареї', singular: 'Додаткова батарея', icon: 'battery' },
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
  ['/zariadni-stantsii/bluetti', 'BLUETTI'],
];

export const ICONS = '/assets/img/icons.svg';
export const icon = (name, cls = 'icon') => `<svg class="${cls}" aria-hidden="true"><use href="${ICONS}#${name}"/></svg>`;
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const money = (n) => `${Number(n || 0).toLocaleString('uk-UA').replace(/[  ]/g, ' ')} ₴`;
export const discount = (p) => (p.old_price && p.old_price > p.price ? Math.round((1 - p.price / p.old_price) * 100) : 0);
export const productUrl = (p) => `/p/${encodeURIComponent(p.slug)}`;
export const fallbackImg = '/assets/img/demo/station-dark.svg';

// Мініатюра 480 px для карток (для фото, завантажених через адмінку)
export const thumbUrl = (u) => {
  const m = /^\/img\/([a-f0-9]{24})\.\w+$/.exec(u || '');
  return m ? `/img/${m[1]}_t.webp` : u;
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
  const d = discount(p);
  const img = thumbUrl(p.images?.[0]) || fallbackImg;
  return `
  <article class="card${p.in_stock ? '' : ' card--out'}">
    <a class="card__media" href="${productUrl(p)}" tabindex="-1" aria-hidden="true">
      <span class="card__badges">${d ? `<span class="tag tag--sale">−${d}%</span>` : ''}${p.is_hit ? '<span class="tag tag--hit">Хіт</span>' : ''}</span>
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

export const SORTS = ['popular', 'cheap', 'expensive', 'capacity'];
export function filterAndSort(list, { q = '', brand = '', sort = 'popular' } = {}) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const out = list.filter((p) => {
    if (brand && p.brand !== brand) return false;
    if (!words.length) return true;
    const hay = `${p.name} ${p.brand} ${p.short} ${p.capacity_wh || ''} ${p.power_w || ''} ${p.battery}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
  if (sort === 'cheap') out.sort((a, b) => a.price - b.price);
  if (sort === 'expensive') out.sort((a, b) => b.price - a.price);
  if (sort === 'capacity') out.sort((a, b) => (b.capacity_wh || 0) - (a.capacity_wh || 0));
  if (sort !== 'popular') out.sort((a, b) => Number(b.in_stock) - Number(a.in_stock));
  return out;
}

// Справжній телефон (не заглушка з шаблону)
export const realPhone = (s) => (s && s.phone && !/0{6}/.test(s.phone.replace(/\D/g, '')) ? s.phone : '');
export const realEmail = (s) => (s && s.email && !/@example\.(com|org)$/i.test(s.email) ? s.email : '');

// Підбірки, у які потрапляє товар («Підходить для …»)
export const fitsHtml = (fits) => (fits && fits.length ? `<div class="fits"><span>Підходить:</span>${fits.map(([href, label]) => `<a class="chip" href="${esc(href)}">${esc(label)}</a>`).join('')}</div>` : '');

export const categoryLinksHtml = (current, counts = {}) => CATEGORIES.map((c) => `
    <li><a class="cat-link" href="/${c.slug}" aria-current="${current === c.id}">${icon(c.icon)}${c.name}<span class="count">${counts[c.id] || ''}</span></a></li>`).join('');
