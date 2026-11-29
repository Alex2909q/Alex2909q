import { initPage, openDialog, api, $, $$, esc, money, discount, icon, cart, openCart, openQuickBuy, toast, CATEGORIES, fallbackImg, loadProducts, productCard, bindCartButtons } from './common.js';

initPage();
document.getElementById('year').textContent = new Date().getFullYear();

const root = $('.js-product');
const slug = decodeURIComponent((location.pathname.match(/^\/p\/([^/]+)/) || [])[1] || '') || new URLSearchParams(location.search).get('slug');

// Типові прилади для калькулятора часу роботи (Вт)
const DEVICES = [
  ['Роутер', 12], ['Ноутбук', 60], ['Холодильник', 150], ['Газовий котел', 120],
  ['Телевізор', 100], ['LED-лампа', 10], ['Мікрохвильовка', 1100], ['Чайник', 2000],
];

function notFound() {
  document.title = 'Товар не знайдено — ВольтМаркет';
  document.head.insertAdjacentHTML('beforeend', '<meta name="robots" content="noindex">');
  root.innerHTML = `<div class="empty"><h1 style="font-size:22px;color:var(--ink)">Товар не знайдено</h1><p>Можливо, його вже немає в продажу або посилання застаріло.</p><a class="btn btn-primary" href="/#catalog">До каталогу</a></div>`;
}

function specRows(p) {
  const base = [
    p.capacity_wh && ['Ємність', `${p.capacity_wh.toLocaleString('uk-UA')} Вт·год`],
    p.power_w && ['Потужність', `${p.power_w.toLocaleString('uk-UA')} Вт`],
    p.battery && ['Тип батареї', p.battery],
    p.weight_kg && ['Вага', `${String(p.weight_kg).replace('.', ',')} кг`],
  ].filter(Boolean);
  const custom = p.specs || [];
  const names = custom.map(([k]) => k.toLowerCase());
  // не дублюємо: «Потужність» не показуємо, якщо є «Вихідна потужність» тощо
  return [...base.filter(([k]) => !names.some((n) => n.includes(k.toLowerCase()))), ...custom];
}

function render(p) {
  document.title = `${p.name} — купити за ${money(p.price).replace(' ', ' ')} | ВольтМаркет`;
  const meta = document.querySelector('meta[name=description]');
  if (meta) meta.content = `${p.name}: ${p.short}`.slice(0, 160);
  const d = discount(p);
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
      ${cat ? `<a href="/?cat=${cat.id}#catalog">${cat.name}</a>${icon('chevron')}` : ''}
      <span aria-current="page">${esc(p.name)}</span>
    </nav>
    <div class="pdp">
      <div class="panel gallery">
        <div class="gallery__main"><img class="js-main-img" src="${esc(images[0])}" alt="${esc(p.name)}" width="600" height="600"></div>
        ${images.length > 1 ? `<div class="gallery__thumbs">${images.map((src, i) => `<button aria-label="Фото ${i + 1}" aria-current="${i === 0}" data-src="${esc(src)}"><img src="${esc(src)}" alt="" loading="lazy"></button>`).join('')}</div>` : ''}
      </div>
      <div class="panel pdp__aside">
        <h1 class="pdp__title">${esc(p.name)}</h1>
        <div class="pdp__meta">${p.brand ? `<span>Бренд: <b>${esc(p.brand)}</b></span>` : ''}<span>Код: ${p.id}</span></div>
        ${p.short ? `<p class="pdp__short">${esc(p.short)}</p>` : ''}
        <div class="buy-box">
          <div class="buy-box__stock${p.in_stock ? '' : ' buy-box__stock--out'}">${p.in_stock ? '● Є в наявності · відправимо сьогодні' : 'Немає в наявності'}</div>
          <div>
            ${d ? `<span class="price-old">${money(p.old_price)}</span>` : ''}
            <div class="buy-box__price">
              <span class="price${d ? ' price--sale' : ''}">${money(p.price)}</span>
              ${d ? `<span class="tag tag--sale">−${d}%</span><span class="buy-box__save">Економія ${money(p.old_price - p.price)}</span>` : ''}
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
          <li>${icon('truck')}Доставка Новою поштою 1–2 дні, відправка в день замовлення</li>
          <li>${icon('card')}Оплата при отриманні, карткою або за рахунком для ФОП/ТОВ</li>
          <li>${icon('shield')}Офіційна гарантія виробника</li>
        </ul>
      </div>
    </div>
    <div class="pdp__sections">
      <div style="display:grid;gap:20px">
        ${p.description ? `<section class="panel"><h2>Опис</h2><div class="desc">${esc(p.description)}</div></section>` : ''}
        ${specRows(p).length ? `<section class="panel"><h2>Характеристики</h2><table class="specs"><tbody>${specRows(p).map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</tbody></table></section>` : ''}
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
    <section class="section js-related" hidden aria-labelledby="rel-title">
      <div class="section__head"><h2 class="section__title" id="rel-title">Схожі товари</h2></div>
      <div class="grid grid--4 js-related-grid"></div>
    </section>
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
  $$('.gallery__thumbs button', root).forEach((b) => b.addEventListener('click', () => {
    $('.js-main-img', root).src = b.dataset.src;
    $$('.gallery__thumbs button', root).forEach((x) => x.setAttribute('aria-current', String(x === b)));
  }));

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
      const h = Math.floor(hours);
      const m = Math.round((hours - h) * 60);
      const fridge = $('.calc__devices .chip[aria-pressed="true"][data-fridge]', root);
      calc.innerHTML = `<b>≈ ${h ? `${h} год ` : ''}${m} хв</b>Навантаження ${total} Вт. Розрахунок орієнтовний${fridge ? ': холодильник працює циклами, тож реальний час буде більшим' : ' (з урахуванням ~15% втрат інвертора)'}.`;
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
  loadProducts().then((all) => {
    const rel = all.filter((x) => x.category === p.category && x.id !== p.id).slice(0, 4);
    if (!rel.length) return;
    $('.js-related-grid', root).innerHTML = rel.map(productCard).join('');
    $('.js-related', root).hidden = false;
    bindCartButtons($('.js-related-grid', root), (id) => all.find((x) => x.id === id));
    cart.render();
  }).catch(() => {});
}

if (!slug) notFound();
else api(`/api/products/${encodeURIComponent(slug)}`).then((d) => render(d.product)).catch(() => notFound());
