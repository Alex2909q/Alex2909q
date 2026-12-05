import { initPage, openDialog, api, $, $$, esc, money, discount, icon, cart, openCart, openQuickBuy, toast, CATEGORIES, fallbackImg, productCard, bindCartButtons, embedded, thumbUrl, categoryPath, formatPhoneInput } from './common.js';
import { specRows, stars, plural, fitsHtml, onSale, saleBadge } from './shared.js';

initPage();
document.getElementById('year').textContent = new Date().getFullYear();

const root = $('.js-product');
const slug = decodeURIComponent((location.pathname.match(/^\/p\/([^/]+)/) || [])[1] || '') || new URLSearchParams(location.search).get('slug');

// Типові прилади для калькулятора часу роботи (Вт)
const DEVICES = [
  ['Роутер', 12], ['Ноутбук', 60], ['Холодильник', 100], ['Газовий котел', 120],
  ['Телевізор', 100], ['LED-лампа', 10], ['Мікрохвильовка', 1100], ['Чайник', 1500],
];

// Справжній 404 віддає сервер; сюди потрапляємо лише якщо API підтвердив, що товару немає
function notFound() {
  root.innerHTML = `<div class="empty"><h1 style="font-size:22px;color:var(--ink)">Товар не знайдено</h1><p>Можливо, його вже немає в продажу або посилання застаріло.</p><a class="btn btn-primary" href="/zariadni-stantsii">До каталогу</a></div>`;
}

function reviewList(reviews) {
  return reviews.length ? reviews.map((r) => `
      <article class="review"><div class="review__head">${stars(r.rating)}<b>${esc(r.author || 'Покупець')}</b><time datetime="${esc(r.created_at.slice(0, 10))}">${esc(r.created_at.slice(0, 10).split('-').reverse().join('.'))}</time></div><p>${esc(r.text)}</p></article>`).join('')
    : '<p class="muted js-no-reviews">Відгуків ще немає — станьте першим.</p>';
}

const RATE_TEXT = { 1: 'Погано', 2: 'Так собі', 3: 'Нормально', 4: 'Добре', 5: 'Відмінно' };
const REVIEW_FORM = `
  <details class="review-form">
    <summary class="btn btn-outline">Написати відгук</summary>
    <form class="js-review" novalidate>
      <fieldset class="rate-wrap">
        <legend>Ваша оцінка *</legend>
        <div class="rate">${[5, 4, 3, 2, 1].map((n) => `<input type="radio" name="rating" id="rate-${n}" value="${n}"><label for="rate-${n}" title="${RATE_TEXT[n]}" aria-label="${n} з 5 — ${RATE_TEXT[n]}">★</label>`).join('')}</div>
        <span class="rate-text js-rate-text">Оберіть від 1 до 5 зірок</span>
      </fieldset>
      <div class="field"><label for="rv-name">Ваше імʼя</label><input class="input" id="rv-name" name="author" maxlength="60" autocomplete="name"></div>
      <div class="field"><label for="rv-text">Відгук *</label><textarea class="textarea" id="rv-text" name="text" maxlength="2000" required placeholder="Що живите від станції, як довго тримає, що сподобалось"></textarea></div>
      <input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
      <div class="form-error" role="alert"></div>
      <button class="btn btn-primary" type="submit">Надіслати відгук</button>
      <p class="form-note">Відгук зʼявиться після перевірки модератором.</p>
    </form>
  </details>`;

function render(p, related = [], reviews = [], fits = []) {
  // title і description сторінки вже правильно виставив сервер — не чіпаємо
  const d = onSale(p);
  const cat = CATEGORIES.find((c) => c.id === p.category);
  const images = p.images?.length ? p.images : [fallbackImg];
  const keySpecs = [
    p.capacity_wh && ['Ємність', `${p.capacity_wh} Вт·год`],
    p.power_w && ['Потужність', `${p.power_w} Вт`],
    p.battery && ['Батарея', p.battery],
    p.weight_kg && ['Вага', `${String(p.weight_kg).replace('.', ',')} кг`],
  ].filter(Boolean);

  root.innerHTML = `
    <nav class="crumbs" aria-label="Навігація">
      <a href="/">Головна</a>${icon('chevron')}
      ${cat ? `<a href="${categoryPath(cat.id)}">${cat.name}</a>${icon('chevron')}` : ''}
      <span aria-current="page">${esc(p.name)}</span>
    </nav>
    <div class="pdp">
      <div class="panel gallery">
        <div class="gallery__main"><img class="js-main-img" src="${esc(images[0])}" alt="${esc(p.name)} — фото 1" width="600" height="600" fetchpriority="high">${images.length > 1 ? `
          <button type="button" class="gallery__nav gallery__nav--prev js-gal-prev" aria-label="Попереднє фото">${icon('chevron')}</button>
          <button type="button" class="gallery__nav gallery__nav--next js-gal-next" aria-label="Наступне фото">${icon('chevron')}</button>
          <span class="gallery__count js-gal-count" aria-hidden="true">1 / ${images.length}</span>` : ''}</div>
        ${images.length > 1 ? `<div class="gallery__thumbs">${images.map((src, i) => `<button aria-label="Фото ${i + 1}" aria-current="${i === 0}" data-src="${esc(src)}" data-alt="${esc(p.name)} — фото ${i + 1}"><img src="${esc(thumbUrl(src))}" alt="" loading="lazy"></button>`).join('')}</div>` : ''}
      </div>
      <div class="panel pdp__aside">
        <h1 class="pdp__title">${esc(p.name)}</h1>
        <div class="pdp__meta">${p.brand ? `<span>Бренд: <b>${esc(p.brand)}</b></span>` : ''}<span>Код: ${esc(p.sku || `VM-${p.id}`)}</span>${p.rating_count ? `<a class="rating-link" href="#reviews">${stars(p.rating)} ${String(p.rating).replace('.', ',')} · ${p.rating_count} ${plural(p.rating_count, ['відгук', 'відгуки', 'відгуків'])}</a>` : ''}</div>
        ${p.short ? `<p class="pdp__short">${esc(p.short)}</p>` : ''}
        ${fitsHtml(fits)}
        <div class="buy-box">
          <div class="buy-box__stock${p.in_stock ? '' : ' buy-box__stock--out'}">${p.in_stock ? '● Є в наявності · відправимо сьогодні' : 'Немає в наявності'}</div>
          <div>
            ${d ? `<span class="price-old">${money(p.old_price)}</span>` : ''}
            <div class="buy-box__price">
              <span class="price${d ? ' price--sale' : ''}">${money(p.price)}</span>
              ${d ? `<span class="tag tag--sale">${saleBadge(p)}</span>${discount(p) >= 1 ? `<span class="buy-box__save">Економія ${money(p.old_price - p.price)}</span>` : ''}` : ''}
            </div>
          </div>
          ${p.in_stock ? `
          <div class="buy-box__actions">
            <button class="btn btn-primary btn-lg js-buy">${icon('cart')}<span>Купити</span></button>
            <button class="btn btn-outline btn-lg js-quick">Купити в 1 клік</button>
          </div>` : `
          <button class="btn btn-outline btn-lg js-notify">Повідомити про наявність</button>`}
        </div>
        ${keySpecs.length ? `<div class="key-specs">${keySpecs.map(([k, v]) => `<div class="key-spec"><span>${k}</span><b>${esc(v)}</b></div>`).join('')}</div>` : ''}
        <ul class="info-list">
          <li>${icon('truck')}<span>Доставка Новою поштою 1–2 дні, відправка в день замовлення · <a href="/dostavka-i-oplata">умови</a></span></li>
          <li>${icon('card')}<span>Оплата при отриманні або карткою</span></li>
        </ul>
      </div>
    </div>
    <div class="pdp__sections">
      <div style="display:grid;gap:20px">
        ${p.description ? `<section class="panel"><h2>Опис ${esc(p.name)}</h2><div class="desc">${esc(p.description)}</div></section>` : ''}
        ${specRows(p).length ? `<section class="panel"><h2>Характеристики</h2><table class="specs"><tbody>${specRows(p).map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</tbody></table></section>` : ''}
        <section class="panel reviews" id="reviews" aria-labelledby="reviews-title">
          <h2 id="reviews-title">Відгуки${p.rating_count ? ` <span class="reviews__sum">${stars(p.rating)} ${String(p.rating).replace('.', ',')} · ${p.rating_count} ${plural(p.rating_count, ['відгук', 'відгуки', 'відгуків'])}</span>` : ''}</h2>
          <div class="reviews__list">${reviewList(reviews)}</div>
          ${REVIEW_FORM}
        </section>
      </div>
      <div style="display:grid;gap:20px">
        ${p.capacity_wh && p.category !== 'solar' ? `
        <section class="panel calc" aria-labelledby="calc-title">
          <h2 id="calc-title">Скільки пропрацює?</h2>
          <p class="form-note" style="margin:0">Оберіть прилади, які будуть увімкнені одночасно:</p>
          <div class="calc__devices">${DEVICES.map(([n, w]) => `<button class="chip" aria-pressed="${n === 'Роутер' || n === 'Холодильник'}" data-w="${w}"${n === 'Холодильник' ? ' data-fridge' : ''}>${n} · ${w} Вт</button>`).join('')}</div>
          <div class="calc__result js-calc" aria-live="polite"></div>
        </section>` : ''}
        <section class="panel">
          <h2>Потрібна порада?</h2>
          <p class="desc" style="margin:0 0 14px">Консультант відповість у чаті або передзвонить і допоможе з вибором.</p>
          <div style="display:flex;gap:10px;flex-wrap:wrap">
            <button class="btn btn-primary js-chat-open">${icon('chat')}Написати в чат</button>
            <button class="btn btn-outline js-callback-inline">${icon('phone')}Передзвоніть мені</button>
          </div>
        </section>
      </div>
    </div>
    ${related.length ? `<section class="section js-related" aria-labelledby="rel-title">
      <div class="section__head"><h2 class="section__title" id="rel-title">Схожі товари</h2></div>
      <div class="grid grid--4 js-related-grid">${related.map(productCard).join('')}</div>
    </section>` : ''}
    ${p.in_stock ? `
    <div class="buy-bar" role="region" aria-label="Швидка покупка">
      <div>${d ? `<span class="price-old">${money(p.old_price)}</span>` : ''}<span class="price${d ? ' price--sale' : ''}">${money(p.price)}</span></div>
      <button class="btn btn-primary js-buy-bar">${icon('cart')}<span>Купити</span></button>
    </div>` : ''}`;
  document.body.classList.toggle('has-buybar', p.in_stock);
  // Липка панель «Купити» — лише коли основний блок покупки поза екраном
  const bar = $('.buy-bar', root);
  const box = $('.buy-box', root);
  if (bar && box && 'IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      const show = !entry.isIntersecting && entry.boundingClientRect.top < 0;
      bar.classList.toggle('is-visible', show);
      document.body.classList.toggle('buybar-shown', show);
    }).observe(box);
  }

  // Галерея
  const thumbs = $$('.gallery__thumbs button', root);
  let cur = 0;
  const show = (i) => {
    if (!thumbs.length) return;
    cur = (i + thumbs.length) % thumbs.length; // по колу: з останнього — на перше
    const b = thumbs[cur];
    $('.js-main-img', root).src = b.dataset.src;
    $('.js-main-img', root).alt = b.dataset.alt;
    thumbs.forEach((x) => x.setAttribute('aria-current', String(x === b)));
    const row = b.parentElement;
    row.scrollLeft = b.offsetLeft - (row.clientWidth - b.offsetWidth) / 2;
    const c = $('.js-gal-count', root);
    if (c) c.textContent = `${cur + 1} / ${thumbs.length}`;
  };
  thumbs.forEach((b, i) => b.addEventListener('click', () => show(i)));
  $('.js-gal-prev', root)?.addEventListener('click', () => show(cur - 1));
  $('.js-gal-next', root)?.addEventListener('click', () => show(cur + 1));
  // клавіші ← → на фото і свайп на телефоні
  const main = $('.gallery__main', root);
  if (main && thumbs.length > 1) {
    main.tabIndex = 0;
    main.setAttribute('aria-label', 'Фото товару: стрілки ← → гортають');
    main.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') show(cur - 1); if (e.key === 'ArrowRight') show(cur + 1); });
    let x0 = null;
    let y0 = 0;
    main.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
    main.addEventListener('touchend', (e) => {
      if (x0 === null) return;
      const dx = e.changedTouches[0].clientX - x0;
      const dy = e.changedTouches[0].clientY - y0;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) show(cur + (dx < 0 ? 1 : -1));
      x0 = null;
    });
  }

  const buy = $('.js-buy', root);
  const buyBar = $('.js-buy-bar', root);
  const updateBuy = () => {
    const inCart = cart.has(p.id);
    for (const b of [buy, buyBar]) if (b) b.querySelector('span').textContent = inCart ? 'У кошику' : 'Купити';
  };
  updateBuy();
  document.addEventListener('cart:change', updateBuy);
  const onBuy = () => {
    if (!cart.has(p.id)) cart.add(p);
    updateBuy();
    openCart();
  };
  buy?.addEventListener('click', onBuy);
  buyBar?.addEventListener('click', onBuy);
  $('.js-quick', root)?.addEventListener('click', () => openQuickBuy(p));
  $('.js-notify', root)?.addEventListener('click', () => {
    const dlg = document.getElementById('callback-dialog');
    openDialog(dlg);
    dlg.querySelector('textarea').value = `Повідомте, коли «${p.name}» буде в наявності`;
  });
  $('.js-callback-inline', root).addEventListener('click', () => {
    const dlg = document.getElementById('callback-dialog');
    openDialog(dlg);
    dlg.querySelector('textarea').value = `Питання щодо «${p.name}»`;
  });
  // Кнопка чату, створена після initPage
  $$('.js-chat-open', root).forEach((b) => b.addEventListener('click', () => document.querySelector('.chat-fab').click()));

  // Калькулятор автономності
  const calc = $('.js-calc', root);
  if (calc) {
    const update = () => {
      const total = $$('.calc__devices .chip[aria-pressed="true"]', root).reduce((s, b) => s + Number(b.dataset.w), 0);
      if (!total) { calc.innerHTML = 'Оберіть хоча б один прилад.'; return; }
      if (p.power_w && total > p.power_w) {
        calc.innerHTML = `<b style="color:var(--sale)">Перевантаження</b>Сумарно ${total} Вт — більше за потужність станції (${p.power_w} Вт). Зніміть частину приладів.`;
        return;
      }
      const hours = (p.capacity_wh * 0.85) / total; // ~85% ККД інвертора
      const mins = Math.round(hours * 60);
      const h = Math.floor(mins / 60);
      const m = mins % 60;
      const fridge = $('.calc__devices .chip[aria-pressed="true"][data-fridge]', root);
      calc.innerHTML = `<b>≈ ${h ? `${h} год` : ''}${h && m ? ' ' : ''}${m || !h ? `${m} хв` : ''}</b>Навантаження ${total} Вт. Розрахунок орієнтовний${fridge ? ': холодильник працює циклами, тож реальний час буде більшим' : ' (з урахуванням ~15% втрат інвертора)'}.${p.power_w ? '' : ' Максимальне навантаження залежить від потужності вашого інвертора.'}`;
    };
    $('.calc__devices', root).addEventListener('click', (e) => {
      const b = e.target.closest('.chip');
      if (!b) return;
      b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'));
      update();
    });
    update();
  }

  // Схожі товари
  if (related.length) bindCartButtons($('.js-related-grid', root), (id) => related.find((x) => x.id === id));
  cart.render();

  // Форма відгуку
  const rf = $('.js-review', root);
  rf.addEventListener('change', (e) => {
    if (e.target.name === 'rating') $('.js-rate-text', rf).textContent = RATE_TEXT[e.target.value];
  });
  rf.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = $('.form-error', rf);
    const fd = new FormData(rf);
    if (!fd.get('rating')) { err.textContent = 'Оберіть оцінку — від 1 до 5 зірок'; rf.querySelector('.rate input').focus(); return; }
    if (String(fd.get('text') || '').trim().length < 10) { err.textContent = 'Напишіть хоча б кілька слів (від 10 символів)'; rf.elements.text.focus(); return; }
    const btn = rf.querySelector('[type=submit]');
    btn.disabled = true; err.textContent = '';
    try {
      await api('/api/reviews', { method: 'POST', body: { product_id: p.id, rating: Number(fd.get('rating')), author: fd.get('author'), text: fd.get('text'), website: fd.get('website') } });
      rf.closest('details').outerHTML = '<p class="review-thanks">Дякуємо! Відгук зʼявиться на сайті після перевірки.</p>';
    } catch (ex) { err.textContent = ex.message; } finally { btn.disabled = false; }
  });
}

const data = embedded('product-data');
if (data) render(data.product, data.related, data.reviews, data.fits);
else if (!slug) notFound();
else {
  api(`/api/products/${encodeURIComponent(slug)}`)
    .then((d) => render(d.product, [], d.product.reviews || []))
    .catch((e) => { if (e.status === 404) notFound(); else toast(e.message, 'error'); });
}
