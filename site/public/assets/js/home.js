// Головна, сторінки категорій і підбірок. Сервер уже віддав товари в HTML;
// тут — кошик, фільтр за брендом, сортування і пошук на головній.
import { initPage, loadProducts, productCard, bindCartButtons, $, esc, toast, formatPhoneInput, submitLead, cart, embedded } from './common.js';

initPage();
document.getElementById('year').textContent = new Date().getFullYear();

const page = embedded('page-data') || { kind: 'home', cat: '', products: null };
const params = new URLSearchParams(location.search);
const SORTS = ['popular', 'cheap', 'expensive', 'capacity'];
const state = {
  q: page.kind === 'home' ? (params.get('q') || '').trim().slice(0, 100) : '',
  brand: params.get('brand') || '',
  sort: SORTS.includes(params.get('sort')) ? params.get('sort') : 'popular',
};
let products = []; // базовий список сторінки (категорія / підбірка / усе)

const grid = $('.js-grid');
const hits = $('.js-hits');
bindCartButtons(document, (id) => products.find((p) => p.id === id));

function syncUrl() {
  const p = new URLSearchParams();
  if (state.q) p.set('q', state.q);
  if (state.brand) p.set('brand', state.brand);
  if (state.sort !== 'popular') p.set('sort', state.sort);
  history.replaceState(null, '', `${location.pathname}${p.toString() ? `?${p}` : ''}${location.hash}`);
}

function matches(p) {
  if (state.brand && p.brand !== state.brand) return false;
  if (state.q) {
    const hay = `${p.name} ${p.brand} ${p.short} ${p.capacity_wh || ''} ${p.power_w || ''} ${p.battery}`.toLowerCase();
    return state.q.toLowerCase().split(/\s+/).every((w) => hay.includes(w));
  }
  return true;
}

function sorted(list) {
  const l = [...list];
  if (state.sort === 'cheap') l.sort((a, b) => a.price - b.price);
  if (state.sort === 'expensive') l.sort((a, b) => b.price - a.price);
  if (state.sort === 'capacity') l.sort((a, b) => (b.capacity_wh || 0) - (a.capacity_wh || 0));
  if (state.sort !== 'popular') l.sort((a, b) => Number(b.in_stock) - Number(a.in_stock));
  return l;
}

function renderToolbar() {
  const brands = [...new Set(products.map((p) => p.brand).filter(Boolean))].sort();
  const sel = $('.js-brand');
  sel.innerHTML = `<option value="">Усі бренди</option>${brands.map((b) => `<option ${b === state.brand ? 'selected' : ''}>${esc(b)}</option>`).join('')}`;
  sel.hidden = brands.length < 2;
  $('.js-sort').value = state.sort;
}

// Перемальовуємо сітку лише коли покупець щось змінив (або є пошук) — інакше лишаємо HTML сервера
function render() {
  const filtering = Boolean(state.q || state.brand);
  if (state.q) {
    $('.js-home')?.setAttribute('hidden', '');
    $('#catalog-title').textContent = `Результати пошуку «${state.q}»`;
    document.title = `Пошук: ${state.q} — ВольтМаркет`;
  }
  const list = sorted(products.filter(matches));
  const note = $('.js-note');
  note.hidden = !filtering;
  note.innerHTML = filtering ? `Знайдено товарів: <b>${list.length}</b> · <a href="${location.pathname}#catalog" class="js-reset" style="color:var(--brand-text);font-weight:600">скинути фільтри</a>` : '';
  grid.innerHTML = list.length ? list.map(productCard).join('') :
    `<div class="empty" style="grid-column:1/-1">Нічого не знайдено. Спробуйте інший запит або <button class="btn btn-ghost js-chat-open-inline" style="color:var(--brand)">запитайте консультанта</button></div>`;
  const inlineChat = $('.js-chat-open-inline');
  if (inlineChat) inlineChat.onclick = () => document.querySelector('.chat-fab').click();
  cart.render();
}

$('.js-brand').addEventListener('change', (e) => { state.brand = e.target.value; syncUrl(); render(); });
$('.js-sort').addEventListener('change', (e) => { state.sort = e.target.value; syncUrl(); render(); });

function start(list) {
  products = list;
  if (state.brand && !products.some((p) => p.brand === state.brand)) state.brand = '';
  renderToolbar();
  if (state.q || state.brand || state.sort !== 'popular' || !grid.querySelector('.card')) render();
  if (hits && !hits.children.length) {
    hits.innerHTML = products.filter((p) => p.is_hit && p.in_stock).slice(0, 4).map(productCard).join('');
  }
  if (hits) hits.closest('section').hidden = !hits.children.length;
  cart.render();
  if (state.q) document.getElementById('catalog').scrollIntoView();
}

if (page.products) start(page.products);
else {
  // Сервер не вбудував дані (наприклад, тимчасово недоступна БД) — завантажуємо через API
  loadProducts().then(start).catch((e) => {
    if (!grid.querySelector('.card')) grid.innerHTML = `<div class="empty" style="grid-column:1/-1">${esc(e.message)}</div>`;
  });
}

// Форма «Не знаєте, яку станцію обрати?»
const consult = $('.js-consult-form');
formatPhoneInput(consult.elements.phone);
consult.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (await submitLead(consult)) toast('Дякуємо! Консультант передзвонить протягом 15 хвилин.');
});
