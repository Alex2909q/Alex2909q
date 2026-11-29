// Спільна логіка вітрини: API, кошик, форми заявок, чат з Telegram, тости.
import { CATEGORIES, ICONS, icon, esc, money, productUrl, discount, fallbackImg, productCard, thumbUrl, categoryPath, POPULAR_LINKS, realPhone, realEmail } from './shared.js';

export { CATEGORIES, ICONS, icon, esc, money, productUrl, discount, fallbackImg, productCard, thumbUrl, categoryPath };

export const $ = (s, root = document) => root.querySelector(s);
export const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const storage = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* приватний режим */ } },
};

export async function api(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(path, {
      method,
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Немає звʼязку з інтернетом. Перевірте мережу й спробуйте ще раз.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || 'Не вдалося зʼєднатися із сервером. Спробуйте ще раз.');
    err.status = res.status;
    throw err;
  }
  return data;
}

// ---------- Toast ----------
export function toast(text, type = 'ok') {
  let box = $('.toasts');
  if (!box) { box = document.createElement('div'); box.className = 'toasts'; box.setAttribute('role', 'status'); document.body.append(box); }
  const el = document.createElement('div');
  el.className = `toast${type === 'error' ? ' toast--error' : ''}`;
  el.innerHTML = `${icon(type === 'error' ? 'close' : 'check')}<span>${esc(text)}</span>`;
  box.append(el);
  setTimeout(() => { el.classList.add('is-leaving'); setTimeout(() => el.remove(), 220); }, 3800);
}

// ---------- Products cache ----------
let productsPromise;
// Дані, які сервер вбудував у сторінку (<script type="application/json">) — без зайвого запиту до API
export function embedded(id) {
  const el = document.getElementById(id);
  if (!el) return null;
  try { return JSON.parse(el.textContent); } catch { return null; }
}
export function loadProducts() {
  const page = embedded('page-data');
  if (page && page.kind === 'home' && !productsPromise) productsPromise = Promise.resolve(page.products);
  productsPromise ||= api('/api/products').then((d) => d.products).catch((e) => { productsPromise = null; throw e; });
  return productsPromise;
}

// ---------- Settings (контакти з адмінки) ----------
export async function applySettings() {
  try {
    const s = await api('/api/settings');
    const clean = { ...s, phone: realPhone(s), email: realEmail(s) }; // заглушки з дефолтів не показуємо
    $$('[data-setting]').forEach((el) => {
      const key = el.dataset.setting;
      const v = clean[key];
      if (!v) { const box = el.closest('li') || (el.parentElement && el.parentElement.tagName === 'STRONG' ? el.parentElement : el); box.hidden = true; return; }
      el.textContent = v;
      if (key === 'phone' && el.tagName === 'A') el.href = `tel:${v.replace(/[^\d+]/g, '')}`;
      if (key === 'email' && el.tagName === 'A') el.href = `mailto:${v}`;
    });
    if (s.telegram_username) $$('[data-tg-link]').forEach((a) => { a.href = `https://t.me/${s.telegram_username}`; a.hidden = false; });
  } catch { /* лишаємо значення з HTML */ }
}

// ---------- Cart ----------
const CART_KEY = 'vm_cart';
export const cart = {
  items: storage.get(CART_KEY, []),
  save() { storage.set(CART_KEY, this.items); this.render(); },
  count() { return this.items.reduce((s, i) => s + i.qty, 0); },
  has(id) { return this.items.some((i) => i.id === id); },
  add(p, qty = 1) {
    const ex = this.items.find((i) => i.id === p.id);
    if (ex) ex.qty = Math.min(99, ex.qty + qty);
    else this.items.push({ id: p.id, slug: p.slug, name: p.name, price: p.price, image: p.images?.[0] || '', qty });
    this.save();
  },
  setQty(id, qty) {
    const ex = this.items.find((i) => i.id === id);
    if (!ex) return;
    if (qty <= 0) this.items = this.items.filter((i) => i.id !== id);
    else ex.qty = Math.min(99, qty);
    this.save();
  },
  clear() { this.items = []; this.save(); },
  total() { return this.items.reduce((s, i) => s + i.price * i.qty, 0); },
  render() {
    const n = this.count();
    $$('.js-cart-count').forEach((b) => { b.textContent = n; b.hidden = !n; });
    $$('.cart-btn[data-id]').forEach((b) => {
      const inCart = this.has(Number(b.dataset.id));
      b.classList.toggle('is-in', inCart);
      b.title = inCart ? 'У кошику' : 'Додати в кошик';
      b.querySelector('use').setAttribute('href', `${ICONS}#${inCart ? 'check' : 'cart'}`);
      b.setAttribute('aria-label', inCart ? 'Вже в кошику — відкрити кошик' : 'Додати в кошик');
    });
    renderCartDrawer();
    document.dispatchEvent(new CustomEvent('cart:change'));
  },
  // Підтягнути актуальні ціни (адмін міг змінити)
  async sync() {
    if (!this.items.length) return;
    try {
      const list = await loadProducts();
      let changed = false;
      this.items = this.items.filter((i) => {
        const p = list.find((x) => x.id === i.id);
        if (!p) { changed = true; return false; }
        if (p.price !== i.price || p.name !== i.name) { i.price = p.price; i.name = p.name; changed = true; }
        return true;
      });
      if (changed) this.save();
    } catch { /* офлайн */ }
  },
};

window.addEventListener('storage', (e) => { if (e.key === CART_KEY) { cart.items = storage.get(CART_KEY, []); cart.render(); } });

// ---------- Dialog helpers ----------
export function openDialog(dlg) {
  clearTimeout(dlg._closeTimer); // діалог відкрили знову, поки йшла анімація закриття
  dlg.classList.remove('is-closing');
  if (!dlg.open) dlg.showModal();
}
// Закриття з короткою анімацією (вихід швидший за вхід)
export function closeDialog(dlg) {
  if (!dlg.open || dlg.classList.contains('is-closing')) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { dlg.close(); return; }
  dlg.classList.add('is-closing');
  dlg._closeTimer = setTimeout(() => { dlg.classList.remove('is-closing'); dlg.close(); }, 190);
}
function wireDialog(dlg) {
  dlg.addEventListener('click', (e) => { if (e.target === dlg) closeDialog(dlg); }); // клік по фону
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); closeDialog(dlg); }); // Escape
  if (dlg.classList.contains('modal')) dlg.addEventListener('close', () => { const f = $('form', dlg); if (f) { f.reset(); $('.form-error', f).textContent = ''; } });
  $$('[data-close]', dlg).forEach((b) => b.addEventListener('click', () => closeDialog(dlg)));
}

// ---------- Phone input ----------
export function formatPhoneInput(input) {
  input.addEventListener('input', () => { input.removeAttribute('aria-invalid'); });
  input.addEventListener('blur', () => {
    const d = input.value.replace(/\D/g, '');
    const local = d.startsWith('380') ? d.slice(2) : d.startsWith('0') ? d : d.length === 9 ? '0' + d : d;
    if (local.length === 10) input.value = `${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6, 8)} ${local.slice(8)}`;
  });
}
export const validPhone = (v) => {
  const d = v.replace(/\D/g, '');
  const nine = d.length === 12 && d.startsWith('380') ? d.slice(3) : d.length === 10 && d.startsWith('0') ? d.slice(1) : d.length === 9 ? d : '';
  return Boolean(nine) && nine[0] !== '0' && !/^(\d)\1{8}$/.test(nine);
};

// Універсальна відправка форми заявки → /api/lead
export async function submitLead(form, extra = {}) {
  const fd = new FormData(form);
  const phoneInput = form.elements.phone;
  const err = $('.form-error', form);
  if (!validPhone(phoneInput.value)) {
    phoneInput.setAttribute('aria-invalid', 'true');
    err.textContent = 'Вкажіть номер телефону, наприклад 067 123 45 67';
    phoneInput.focus();
    return false;
  }
  err.textContent = '';
  const btn = form.querySelector('[type=submit]');
  const label = btn.textContent;
  btn.disabled = true; btn.textContent = 'Надсилаємо…';
  try {
    await api('/api/lead', {
      method: 'POST',
      body: {
        kind: form.dataset.kind || 'callback',
        name: fd.get('name'), phone: fd.get('phone'), comment: fd.get('comment') || '', website: fd.get('website') || '',
        page: location.pathname + location.search, ...extra,
      },
    });
    form.reset();
    return true;
  } catch (e) {
    err.textContent = e.message;
    return false;
  } finally {
    btn.disabled = false; btn.textContent = label;
  }
}

const leadFields = (submitText, withComment = true) => `
  <div class="field"><label for="__id-phone">Телефон *</label><input class="input" id="__id-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel" required maxlength="20" placeholder="+380" autofocus aria-describedby="__id-phone-hint"><span class="form-note" id="__id-phone-hint">Наприклад: 067 123 45 67</span></div>
  <div class="field"><label for="__id-name">Імʼя <span style="opacity:.7">(необовʼязково)</span></label><input class="input" id="__id-name" name="name" autocomplete="name" maxlength="80"></div>
  ${withComment ? `<div class="field"><label for="__id-comment">Коментар</label><textarea class="textarea" id="__id-comment" name="comment" maxlength="1000" placeholder="Що плануєте живити від станції?"></textarea></div>` : ''}
  <input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
  <div class="form-error" role="alert"></div>
  <button class="btn btn-primary btn-lg btn-block" type="submit">${submitText}</button>
  <p class="form-note">Натискаючи кнопку, ви погоджуєтеся на обробку контактних даних для звʼязку з вами.</p>`;
const withIds = (html, prefix) => html.replaceAll('__id', prefix);

// ---------- Shared dialogs (вставляються в кожну сторінку) ----------
function injectDialogs() {
  document.body.insertAdjacentHTML('beforeend', `
  <dialog class="modal" id="callback-dialog" aria-labelledby="cb-title">
    <div class="modal__box">
      <button class="modal__close" data-close aria-label="Закрити">${icon('close')}</button>
      <h2 id="cb-title">Передзвонимо протягом 15 хвилин</h2>
      <p>Залиште номер — консультант допоможе обрати станцію під ваші прилади.</p>
      <form data-kind="callback" novalidate>${withIds(leadFields('Чекаю дзвінка'), 'cb')}</form>
    </div>
  </dialog>
  <dialog class="modal" id="quick-dialog" aria-labelledby="qb-title">
    <div class="modal__box">
      <button class="modal__close" data-close aria-label="Закрити">${icon('close')}</button>
      <h2 id="qb-title">Купити в 1 клік</h2>
      <p>Менеджер передзвонить, щоб уточнити доставку та оплату.</p>
      <div class="mini-product js-quick-product"></div>
      <form data-kind="quick" novalidate>${withIds(leadFields('Оформити замовлення', false), 'qb')}</form>
    </div>
  </dialog>
  <dialog class="drawer" id="cart-dialog" aria-labelledby="cart-title">
    <div class="drawer__box">
      <div class="drawer__head"><h2 id="cart-title">Кошик</h2><button class="icon-btn" data-close aria-label="Закрити">${icon('close')}</button></div>
      <div class="drawer__body js-cart-body"></div>
      <div class="drawer__foot js-cart-foot"></div>
    </div>
  </dialog>
  <dialog class="drawer drawer--left" id="menu-dialog" aria-labelledby="menu-title">
    <div class="drawer__box">
      <div class="drawer__head"><h2 id="menu-title">Каталог</h2><button class="icon-btn" data-close aria-label="Закрити">${icon('close')}</button></div>
      <div class="drawer__body">
        <ul class="cat-list">${CATEGORIES.map((c) => `<li><a class="cat-link" href="${categoryPath(c.id)}">${icon(c.icon)}${c.name}</a></li>`).join('')}</ul>
        <p class="menu-h">Популярне</p>
        <ul class="cat-list cat-list--plain">${[...document.querySelectorAll('.js-popular a')].map((a) => `<li><a class="cat-link" href="${esc(a.getAttribute('href'))}">${esc(a.textContent)}</a></li>`).join('')}</ul>
        <p class="menu-h">Покупцям</p>
        <ul class="cat-list cat-list--plain">${[['/dostavka-i-oplata', 'Доставка й оплата'], ['/harantiia-i-povernennia', 'Повернення й обмін'], ['/kontakty', 'Контакти'], ['/pro-nas', 'Про нас']].map(([h, t]) => `<li><a class="cat-link" href="${h}">${t}</a></li>`).join('')}</ul>
        <div class="sidebar__info">Консультація та замовлення<strong><a data-setting="phone" href="${esc((document.querySelector('a[data-setting="phone"]') || {}).getAttribute?.('href') || 'tel:')}">${esc(((document.querySelector('a[data-setting="phone"]') || {}).textContent || '').trim())}</a></strong><span data-setting="hours">Пн–Нд 9:00–20:00</span></div>
      </div>
    </div>
  </dialog>`);
  $$('dialog').forEach(wireDialog);

  for (const form of $$('#callback-dialog form, #quick-dialog form')) {
    formatPhoneInput(form.elements.phone);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const dlg = form.closest('dialog');
      const extra = dlg.id === 'quick-dialog' && dlg.dataset.productId ? { items: [{ id: Number(dlg.dataset.productId), qty: 1 }] } : {};
      if (await submitLead(form, extra)) {
        closeDialog(dlg);
        toast(dlg.id === 'quick-dialog' ? 'Замовлення прийнято! Скоро передзвонимо.' : 'Дякуємо! Передзвонимо найближчим часом.');
      }
    });
  }
}

export function openQuickBuy(p) {
  const dlg = $('#quick-dialog');
  dlg.dataset.productId = p.id;
  $('.js-quick-product', dlg).innerHTML = `<img src="${esc(thumbUrl(p.images?.[0]) || fallbackImg)}" alt=""><div><b>${esc(p.name)}</b>${money(p.price)}</div>`;
  openDialog(dlg);
  setTimeout(() => dlg.querySelector('input[name=phone]').focus(), 50);
}

function renderCartDrawer() {
  const body = $('.js-cart-body');
  const foot = $('.js-cart-foot');
  if (!body) return;
  if (!cart.items.length) {
    body.innerHTML = `<div class="cart-empty">${icon('cart')}<p><b>Кошик порожній</b></p><p>Додайте станцію з каталогу — оформлення займе хвилину.</p></div>`;
    foot.innerHTML = `<button class="btn btn-outline btn-block" data-close-cart>Перейти до каталогу</button>`;
    $('[data-close-cart]', foot).onclick = () => { closeDialog($('#cart-dialog')); if (location.pathname !== '/') location.href = '/#catalog'; };
    return;
  }
  body.innerHTML = cart.items.map((i) => `
    <div class="cart-item">
      <a href="${productUrl(i)}"><img src="${esc(thumbUrl(i.image) || fallbackImg)}" alt=""></a>
      <div>
        <a class="cart-item__name" href="${productUrl(i)}">${esc(i.name)}</a>
        <div class="cart-item__price">${money(i.price * i.qty)}</div>
        <div class="qty" role="group" aria-label="Кількість">
          <button data-dec="${i.id}" aria-label="Менше">${icon('minus', 'icon icon-sm')}</button><span>${i.qty}</span><button data-inc="${i.id}" aria-label="Більше">${icon('plus', 'icon icon-sm')}</button>
        </div>
      </div>
      <button class="icon-btn" style="color:var(--muted)" data-del="${i.id}" aria-label="Видалити ${esc(i.name)}">${icon('trash')}</button>
    </div>`).join('');
  const summary = `<span>Разом (${cart.count()} шт.)</span><b>${money(cart.total())}</b>`;
  if ($('.js-order-form', foot)) { $('.cart-total', foot).innerHTML = summary; return; } // форму не перемальовуємо — введене зберігається
  foot.innerHTML = `
    <div class="cart-total">${summary}</div>
    <form data-kind="order" novalidate class="js-order-form" style="display:grid;gap:10px">
      <input class="input" name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="Телефон, напр. 067 123 45 67" maxlength="20" required aria-label="Телефон">
      <input class="input" name="name" autocomplete="name" placeholder="Імʼя (необовʼязково)" maxlength="80" aria-label="Імʼя">
      <input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
      <div class="form-error" role="alert"></div>
      <button class="btn btn-primary btn-lg btn-block" type="submit">Оформити замовлення</button>
      <p class="form-note" style="margin:0;text-align:center">Доставка Новою поштою 1–2 дні · оплата при отриманні</p>
    </form>`;
  body.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const id = Number(b.dataset.inc || b.dataset.dec || b.dataset.del);
    const item = cart.items.find((x) => x.id === id);
    if (!item) return;
    if (b.dataset.inc) cart.setQty(id, item.qty + 1);
    if (b.dataset.dec) cart.setQty(id, item.qty - 1);
    if (b.dataset.del) cart.setQty(id, 0);
  };
  const form = $('.js-order-form', foot);
  formatPhoneInput(form.elements.phone);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const items = cart.items.map((i) => ({ id: i.id, qty: i.qty }));
    if (await submitLead(form, { items })) {
      cart.clear();
      closeDialog($('#cart-dialog'));
      toast('Замовлення прийнято! Менеджер звʼяжеться з вами.');
    }
  };
}

export function openCart() { renderCartDrawer(); openDialog($('#cart-dialog')); }

export function bindCartButtons(root, getProduct) {
  root.addEventListener('click', (e) => {
    const b = e.target.closest('.cart-btn[data-id]');
    if (!b) return;
    const p = getProduct(Number(b.dataset.id));
    if (!p) return;
    if (cart.has(p.id)) { openCart(); return; }
    cart.add(p);
    toast(`«${p.name}» додано в кошик`);
  });
}

// ---------- Chat widget (сайт ↔ Telegram) ----------
const CHAT_KEY = 'vm_chat';
function initChat() {
  const state = storage.get(CHAT_KEY, { token: '', lastId: 0, messages: [], name: '', unread: 0 });
  // інша вкладка почала чат або отримала відповіді — беремо її стан, щоб не створювати другий чат
  const syncFromStorage = () => {
    const fresh = storage.get(CHAT_KEY, null);
    if (!fresh || !fresh.token) return false;
    if (fresh.token === state.token && (fresh.lastId || 0) <= state.lastId && fresh.messages.length <= state.messages.length) return false;
    const pending = state.messages.filter((m) => m.pending);
    Object.assign(state, fresh, { messages: [...fresh.messages.filter((m) => !m.pending), ...pending] });
    return true;
  };
  window.addEventListener('storage', (e) => { if (e.key === CHAT_KEY && syncFromStorage() && typeof render === 'function') { render(); setBadge(); } });
  document.body.insertAdjacentHTML('beforeend', `
  <button class="chat-fab js-chat-open" aria-label="Відкрити чат з консультантом" aria-controls="chat">${icon('chat')}<span>Чат з консультантом</span><b class="badge js-chat-badge" hidden></b></button>
  <section class="chat" id="chat" role="dialog" aria-label="Чат з консультантом" aria-hidden="true">
    <div class="chat__head">
      <div class="chat__avatar">${icon('bolt')}</div>
      <div class="chat__who"><b>Консультант ВольтМаркет</b><span>Онлайн · відповідаємо за ~5 хв</span></div>
      <button class="icon-btn js-chat-close" aria-label="Згорнути чат">${icon('close')}</button>
    </div>
    <div class="chat__body js-chat-body" aria-live="polite"></div>
    <form class="chat__form js-chat-form">
      <textarea name="text" rows="1" maxlength="2000" placeholder="Напишіть повідомлення…" aria-label="Повідомлення"></textarea>
      <button class="chat__send" type="submit" aria-label="Надіслати">${icon('send')}</button>
    </form>
  </section>`);
  const panel = $('#chat');
  const fab = $('.chat-fab');
  const body = $('.js-chat-body');
  const form = $('.js-chat-form');
  const ta = form.elements.text;
  const badge = $('.js-chat-badge');
  let open = false;
  let timer = null;
  let polling = false;
  let typingUntil = Number(state.typingUntil) || 0; // поки бот готує відповідь — показуємо «друкує…» і опитуємо частіше
  const isTyping = () => Date.now() < typingUntil;
  const syncTyping = () => {
    const el = $('.js-typing', body);
    if (isTyping() && !el) { body.insertAdjacentHTML('beforeend', '<div class="msg msg--bot msg--typing js-typing" aria-label="Консультант друкує">Консультант друкує<span>…</span></div>'); body.scrollTop = body.scrollHeight; }
    if (!isTyping() && el) el.remove();
  };

  const save = () => storage.set(CHAT_KEY, { ...state, typingUntil, messages: state.messages.slice(-100) });
  const time = (iso) => {
    const d = iso ? new Date(iso.replace(' ', 'T') + 'Z') : new Date();
    return d.toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' });
  };
  // посилання шукаємо в сирому тексті (до екранування), без лапок і дужок навколо
  const URL_RE = /https?:\/\/[^\s<>"'«»`]*[^\s<>"'«»`.,;:!?)\]]/g;
  const linkify = (text) => {
    let out = ''; let last = 0;
    for (const m of text.matchAll(URL_RE)) {
      out += esc(text.slice(last, m.index)) + `<a href="${esc(m[0])}" target="_blank" rel="noopener">${esc(m[0].replace(/^https?:\/\//, ''))}</a>`;
      last = m.index + m[0].length;
    }
    return out + esc(text.slice(last));
  };
  const msgHtml = (m, isNew) => `<div class="msg msg--${m.sender}${m.pending ? ' msg--pending' : ''}${m.failed ? ' msg--failed' : ''}${isNew ? ' msg-new' : ''}">${m.sender === 'visitor' ? esc(m.text) : linkify(m.text)}<time>${m.failed ? `Не надіслано · <button type="button" class="msg__retry" data-retry="${esc(String(m.id))}">повторити</button>` : time(m.created_at)}</time></div>`;

  function render() {
    const intro = `<div class="msg msg--operator">Вітаємо! 👋 Допоможемо підібрати зарядну станцію під ваші прилади. Напишіть, що плануєте живити — відповімо тут.</div>`;
    const ask = !state.token ? `
      <div class="chat__intro">
        <span>Як до вас звертатися? <i>(необовʼязково)</i></span>
        <input class="input js-chat-name" maxlength="60" placeholder="Імʼя або телефон" value="${esc(state.name)}" aria-label="Імʼя або телефон">
        <div class="chat__quick">${['Яку станцію обрати для квартири?', 'Чи є доставка?', 'Потрібна станція для котла'].map((q) => `<button type="button">${q}</button>`).join('')}</div>
      </div>` : '';
    body.innerHTML = intro + ask + state.messages.map((m) => msgHtml(m)).join('');
    body.scrollTop = body.scrollHeight;
    const nameInput = $('.js-chat-name', body);
    if (nameInput) nameInput.oninput = () => { state.name = nameInput.value; save(); };
    $$('.chat__quick button', body).forEach((b) => (b.onclick = () => send(b.textContent)));
    syncTyping();
  }
  function append(m) {
    const typing = $('.js-typing', body);
    if (typing) typing.insertAdjacentHTML('beforebegin', msgHtml(m, true));
    else body.insertAdjacentHTML('beforeend', msgHtml(m, true));
    body.scrollTop = body.scrollHeight;
  }
  function setBadge() {
    badge.textContent = state.unread;
    badge.hidden = !state.unread || open;
  }

  async function poll() {
    if (!state.token || polling) return;
    polling = true;
    try {
      const { messages } = await api(`/api/chat/poll?token=${state.token}&after=${state.lastId}`);
      let added = false;
      for (const m of messages) {
        state.lastId = Math.max(state.lastId, m.id);
        if (state.messages.some((x) => x.id === m.id)) continue;
        // власне повідомлення, яке ще надсилається: id зʼявиться з відповіді сервера
        if (m.sender === 'visitor') { const mine = state.messages.find((x) => x.pending && x.text === m.text); if (mine) { mine.id = m.id; continue; } }
        state.messages.push(m);
        added = true;
        if (m.sender === 'operator' || m.sender === 'bot') {
          typingUntil = 0;
          if (open) append(m); else state.unread++;
        } else if (open) append(m); // повідомлення відвідувача з іншої вкладки
      }
      if (added) { save(); setBadge(); }
      if (open) syncTyping();
    } catch (e) {
      if (/сесія/i.test(e.message)) { Object.assign(state, { token: '', lastId: 0, messages: [] }); save(); render(); }
    } finally { polling = false; }
  }
  function schedule() {
    clearTimeout(timer);
    if (!state.token || document.hidden) return;
    timer = setTimeout(async () => { await poll(); schedule(); }, isTyping() ? 1500 : open ? 3000 : 10000);
  }

  // повідомлення одразу зʼявляється в стрічці як «надсилається»; на сервер ідуть по черзі
  let sendChain = Promise.resolve();
  function send(text) {
    text = text.trim();
    if (!text) return;
    if (!state.token && syncFromStorage()) render();
    const pending = { id: 'p' + Date.now() + Math.random().toString(36).slice(2, 6), sender: 'visitor', text, pending: true };
    const hadIntro = !state.token && !state.messages.length;
    state.messages.push(pending);
    if (hadIntro) render(); else append(pending);
    sendChain = sendChain.then(() => sendNow(pending)).catch(() => {});
  }
  async function sendNow(pending) {
    const { text } = pending;
    try {
      const nameVal = state.name.trim();
      const looksPhone = /\d{6,}/.test(nameVal.replace(/\D/g, ''));
      const res = await api('/api/chat/send', {
        method: 'POST',
        body: { token: state.token, text, name: looksPhone ? '' : nameVal, contact: looksPhone ? nameVal : '', page: location.pathname + location.search },
      });
      state.token = res.token;
      Object.assign(pending, res.message, { pending: false });
      // lastId рухає лише poll(): інакше відповідь, що прийшла між опитуваннями, загубиться
      if (res.bot) typingUntil = Date.now() + 30000;
    } catch (e) {
      pending.pending = false; pending.failed = true;
      toast(e.message, 'error');
    }
    save();
    render();
    schedule();
  }

  function setOpen(v) {
    open = v;
    panel.classList.toggle('is-open', v);
    panel.setAttribute('aria-hidden', String(!v));
    fab.dataset.hidden = String(v);
    if (v) {
      state.unread = 0; save(); setBadge(); render();
      poll();
      setTimeout(() => ta.focus({ preventScroll: true }), 60);
    } else {
      setBadge();
      fab.focus({ preventScroll: true });
    }
    schedule();
  }

  body.addEventListener('click', (e) => {
    const b = e.target.closest('.msg__retry');
    if (!b) return;
    const i = state.messages.findIndex((x) => String(x.id) === b.dataset.retry);
    if (i < 0) return;
    const [m] = state.messages.splice(i, 1);
    save();
    render();
    send(m.text);
  });
  $$('.js-chat-open').forEach((b) => b.addEventListener('click', () => setOpen(true)));
  $('.js-chat-close').addEventListener('click', () => setOpen(false));
  panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false); });
  form.addEventListener('submit', (e) => { e.preventDefault(); const t = ta.value; ta.value = ''; ta.style.height = ''; send(t); });
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } });
  ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 120) + 'px'; });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); schedule(); });
  setBadge();
  schedule();
}

// ---------- Header ----------
function initHeader() {
  $$('.js-cart-open').forEach((b) => b.addEventListener('click', openCart));
  $$('.js-callback').forEach((b) => b.addEventListener('click', () => openDialog($('#callback-dialog'))));
  $$('.js-menu').forEach((b) => b.addEventListener('click', () => openDialog($('#menu-dialog'))));
  const q = new URLSearchParams(location.search).get('q') || '';
  $$('.search input').forEach((i) => { i.value = q; });
}

export function initPage() {
  injectDialogs();
  applySettings(); // телефон і графік у меню, яке вставляє JS
  // порожні категорії ховаємо з меню та футера
  loadProducts().then((list) => {
    for (const c of CATEGORIES) {
      if (list.some((p) => p.category === c.id)) continue;
      $$(`.cat-list a[href="${categoryPath(c.id)}"], footer a[href="${categoryPath(c.id)}"]`).forEach((a) => { (a.closest('li') || a).hidden = true; });
    }
  }).catch(() => {});
  initHeader();
  initChat();
  cart.render();
  cart.sync();
}
