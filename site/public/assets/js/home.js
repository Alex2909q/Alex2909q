// Головна, сторінки категорій і підбірок. Сервер уже віддав товари в HTML;
// тут — кошик, фільтр за брендом, сортування і пошук на головній.
import { initPage, loadProducts, productCard, bindCartButtons, $, esc, toast, formatPhoneInput, submitLead, cart, embedded } from './common.js';
import { filterAndSort, readFilters, filtersQuery, isFiltering, panelFilterCount, filtersPanelHtml } from './shared.js';

initPage();
document.getElementById('year').textContent = new Date().getFullYear();

const page = embedded('page-data') || { kind: 'home', cat: '', products: null };
const params = new URLSearchParams(location.search);
const state = readFilters(params, { withQuery: page.kind === 'home' });
let products = []; // базовий список сторінки (категорія / підбірка / усе)

const grid = $('.js-grid');
const hits = $('.js-hits');
bindCartButtons(document, (id) => products.find((p) => p.id === id));
grid.addEventListener('click', (e) => { if (e.target.closest('.js-chat-open-inline')) document.querySelector('.chat-fab').click(); });

function syncUrl() {
  const p = filtersQuery(state);
  history.replaceState(null, '', `${location.pathname}${p ? `?${p}` : ''}${location.hash}`);
}

function renderToolbar() {
  const brands = [...new Set(products.map((p) => p.brand).filter(Boolean))].sort();
  const sel = $('.js-brand');
  sel.innerHTML = `<option value="">Усі бренди</option>${brands.map((b) => `<option ${b === state.brand ? 'selected' : ''}>${esc(b)}</option>`).join('')}`;
  sel.hidden = brands.length < 2;
  $('.js-sort').value = state.sort;
  const show = products.length >= 4;
  filtersBtn.hidden = !show;
  if (show && !filtersForm.children.length) filtersForm.innerHTML = filtersPanelHtml(products, state);
  setFiltersCount();
  $('.catalog-bar__sort').hidden = !products.length;
}

// ---------- Панель фільтрів ----------
const filtersBtn = $('.js-filters-toggle');
const filtersForm = $('.js-filters');
function setFiltersCount() {
  const n = panelFilterCount(state);
  const b = $('.js-filters-count');
  b.textContent = n || '';
  b.hidden = !n;
}
filtersBtn.addEventListener('click', () => {
  const open = filtersForm.hidden;
  filtersForm.hidden = !open;
  filtersBtn.setAttribute('aria-expanded', String(open));
});
function readForm() {
  const fd = new FormData(filtersForm);
  const num = (k) => { const n = parseInt(String(fd.get(k) || '').replace(/\D/g, ''), 10); return n > 0 ? n : 0; };
  Object.assign(state, { pmin: num('pmin'), pmax: num('pmax'), cap: fd.getAll('cap'), pow: fd.getAll('pow'), stock: fd.get('stock') === '1' });
  setFiltersCount();
  syncUrl();
  render();
}
let priceTimer;
filtersForm.addEventListener('change', readForm);
filtersForm.addEventListener('input', (e) => {
  if (e.target.name !== 'pmin' && e.target.name !== 'pmax') return;
  e.target.value = e.target.value.replace(/\D/g, '');
  clearTimeout(priceTimer);
  priceTimer = setTimeout(readForm, 500);
});
filtersForm.addEventListener('submit', (e) => { e.preventDefault(); readForm(); });
filtersForm.addEventListener('reset', (e) => {
  e.preventDefault();
  Object.assign(state, { pmin: 0, pmax: 0, cap: [], pow: [], stock: false, brand: '' });
  filtersForm.innerHTML = filtersPanelHtml(products, state);
  $('.js-brand').value = '';
  setFiltersCount();
  syncUrl();
  render();
});

// Перемальовуємо сітку лише коли покупець щось змінив (або є пошук) — інакше лишаємо HTML сервера
function render() {
  const filtering = isFiltering(state);
  if (state.q) {
    $('.js-home')?.setAttribute('hidden', '');
    $('#catalog-title').textContent = `Результати пошуку «${state.q}»`;
    document.title = `Пошук: ${state.q} — ВольтМаркет`;
  }
  const list = filterAndSort(products, state);
  const note = $('.js-note');
  note.hidden = !filtering;
  note.innerHTML = filtering ? `Знайдено товарів: <b>${list.length}</b> · <a href="${location.pathname}#catalog" class="js-reset" style="color:var(--brand-text);font-weight:600">скинути фільтри</a>` : '';
  grid.innerHTML = list.length ? list.map(productCard).join('') :
    `<div class="empty" style="grid-column:1/-1">${filtering ? 'Нічого не знайдено. Спробуйте інший запит або' : 'Зараз тут немає товарів.'} <button class="btn btn-ghost js-chat-open-inline" style="color:var(--brand)">${filtering ? "запитайте консультанта" : "Запитайте консультанта"}</button></div>`;
  cart.render();
}

$('.js-brand').addEventListener('change', (e) => { state.brand = e.target.value; syncUrl(); render(); });
$('.js-sort').addEventListener('change', (e) => { state.sort = e.target.value; syncUrl(); render(); });

function start(list) {
  products = list;
  if (state.brand && !products.some((p) => p.brand === state.brand)) state.brand = '';
  renderToolbar();
  // сервер уже відфільтрував і відсортував сітку — перемальовуємо лише якщо HTML без товарів
  if (!page.filtered && (isFiltering(state) || state.sort !== 'popular' || !grid.querySelector('.card'))) render();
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

// Вступ категорії на мобільному згорнутий до 3 рядків
const intro = $('.js-intro');
const more = $('.js-intro-more');
if (intro && more && intro.scrollHeight > intro.clientHeight + 4) {
  more.hidden = false;
  more.addEventListener('click', () => { intro.classList.add('is-open'); more.hidden = true; });
}
// Активний чіп підбірки — у зоні видимості (горизонтальна прокрутка на мобільному)
{
  const chip = $('.js-chips [aria-current="page"]');
  const row = chip && chip.parentElement;
  if (chip && row && row.scrollWidth > row.clientWidth) row.scrollLeft = chip.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2;
}

// Форма «Не знаєте, яку станцію обрати?»
const consult = $('.js-consult-form');
formatPhoneInput(consult.elements.phone);
consult.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (await submitLead(consult)) toast('Дякуємо! Консультант передзвонить протягом 15 хвилин.');
});
