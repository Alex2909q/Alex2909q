import { initPage, loadProducts, productCard, bindCartButtons, CATEGORIES, icon, $, esc, toast, formatPhoneInput, submitLead, cart } from './common.js';

initPage();
document.getElementById('year').textContent = new Date().getFullYear();

const params = new URLSearchParams(location.search);
const SORTS = ['popular', 'cheap', 'expensive', 'capacity'];
const state = {
  cat: CATEGORIES.some((c) => c.id === params.get('cat')) ? params.get('cat') : '',
  q: (params.get('q') || '').trim().slice(0, 100),
  brand: params.get('brand') || '',
  sort: SORTS.includes(params.get('sort')) ? params.get('sort') : 'popular',
};
let products = [];

const grid = $('.js-grid');
const hits = $('.js-hits');
const skeleton = Array.from({ length: 4 }, () => '<div class="card"><div class="skeleton" style="aspect-ratio:1"></div><div class="skeleton" style="height:14px;margin-top:12px"></div><div class="skeleton" style="height:22px;width:50%;margin-top:12px"></div></div>').join('');
if (!grid.children.length) grid.innerHTML = skeleton; // інакше там уже товари з сервера
hits.innerHTML = skeleton;

bindCartButtons(document, (id) => products.find((p) => p.id === id));

function syncUrl() {
  const p = new URLSearchParams();
  if (state.cat) p.set('cat', state.cat);
  if (state.q) p.set('q', state.q);
  if (state.brand) p.set('brand', state.brand);
  if (state.sort !== 'popular') p.set('sort', state.sort);
  history.replaceState(null, '', `${location.pathname}${p.toString() ? '?' + p : ''}${location.hash}`);
}

function matches(p) {
  if (state.cat && p.category !== state.cat) return false;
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

function renderCats() {
  const count = (id) => products.filter((p) => p.category === id).length;
  $('.js-cats').innerHTML = CATEGORIES.map((c) => `
    <li><a class="cat-link" href="/?cat=${c.id}#catalog" data-cat="${c.id}" aria-current="${state.cat === c.id}">${icon(c.icon)}${c.name}<span class="count">${count(c.id) || ''}</span></a></li>`).join('');
  $('.js-chips').innerHTML = [{ id: '', name: 'Усі товари' }, ...CATEGORIES].filter((c) => !c.id || count(c.id))
    .map((c) => `<button class="chip" data-cat="${c.id}" aria-pressed="${state.cat === c.id}">${c.name}</button>`).join('');
  const brands = [...new Set(products.map((p) => p.brand).filter(Boolean))].sort();
  $('.js-brand').innerHTML = '<option value="">Усі бренди</option>' + brands.map((b) => `<option ${b === state.brand ? 'selected' : ''}>${esc(b)}</option>`).join('');
  $('.js-sort').value = state.sort;
}

function render() {
  const filtering = Boolean(state.cat || state.q || state.brand);
  $('.js-home').hidden = filtering;
  const cat = CATEGORIES.find((c) => c.id === state.cat);
  $('#catalog-title').textContent = state.q ? `Результати пошуку «${state.q}»` : cat ? cat.name : 'Каталог';
  document.title = `${cat ? cat.name : state.q ? `Пошук: ${state.q}` : 'Зарядні станції EcoFlow, BLUETTI, Anker з доставкою по Україні'} — ВольтМаркет`;

  const list = sorted(products.filter(matches));
  const note = $('.js-note');
  note.hidden = !filtering;
  note.innerHTML = filtering ? `Знайдено товарів: <b>${list.length}</b> · <a href="/#catalog" style="color:var(--brand-text);font-weight:600">скинути фільтри</a>` : '';
  grid.innerHTML = list.length ? list.map(productCard).join('') :
    `<div class="empty" style="grid-column:1/-1">Нічого не знайдено. Спробуйте інший запит або <button class="btn btn-ghost js-chat-open-inline" style="color:var(--brand)">запитайте консультанта</button></div>`;
  const inlineChat = $('.js-chat-open-inline');
  if (inlineChat) inlineChat.onclick = () => document.querySelector('.chat-fab').click();
  hits.innerHTML = products.filter((p) => p.is_hit && p.in_stock).slice(0, 4).map(productCard).join('');
  hits.closest('section').hidden = !hits.innerHTML;
  renderCats();
  cart.render();
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-cat]');
  if (!el) return;
  e.preventDefault();
  state.cat = el.dataset.cat;
  syncUrl();
  render();
  document.getElementById('catalog').scrollIntoView({ behavior: 'smooth', block: 'start' });
});
$('.js-brand').addEventListener('change', (e) => { state.brand = e.target.value; syncUrl(); render(); });
$('.js-sort').addEventListener('change', (e) => { state.sort = e.target.value; syncUrl(); render(); });

loadProducts().then((list) => {
  products = list;
  if (state.brand && !products.some((p) => p.brand === state.brand)) state.brand = '';
  render();
  if (location.hash === '#catalog' && (state.cat || state.q)) document.getElementById('catalog').scrollIntoView();
}).catch((e) => {
  grid.innerHTML = `<div class="empty" style="grid-column:1/-1">${esc(e.message)}</div>`;
  hits.innerHTML = '';
});

// Форма «Не знаєте, яку станцію обрати?»
const consult = $('.js-consult-form');
formatPhoneInput(consult.elements.phone);
consult.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (await submitLead(consult)) toast('Дякуємо! Консультант передзвонить протягом 15 хвилин.');
});
