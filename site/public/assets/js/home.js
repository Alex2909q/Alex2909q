// Головна, сторінки категорій і підбірок. Сервер уже віддав товари в HTML;
// тут — кошик, фільтр за брендом, сортування і пошук на головній.
import { initPage, loadProducts, productCard, bindCartButtons, $, esc, toast, formatPhoneInput, submitLead, cart, embedded } from './common.js';
import { filterAndSort, SORTS } from './shared.js';

initPage();
document.getElementById('year').textContent = new Date().getFullYear();

const page = embedded('page-data') || { kind: 'home', cat: '', products: null };
const params = new URLSearchParams(location.search);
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
  const list = filterAndSort(products, state);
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
  // сервер уже відфільтрував і відсортував сітку — перемальовуємо лише якщо HTML без товарів
  if (!page.filtered && (state.q || state.brand || state.sort !== 'popular' || !grid.querySelector('.card'))) render();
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
$('.js-chips [aria-current="page"]')?.scrollIntoView({ inline: 'center', block: 'nearest' });

// Форма «Не знаєте, яку станцію обрати?»
const consult = $('.js-consult-form');
formatPhoneInput(consult.elements.phone);
consult.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (await submitLead(consult)) toast('Дякуємо! Консультант передзвонить протягом 15 хвилин.');
});
