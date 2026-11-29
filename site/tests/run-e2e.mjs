// Наскрізні тести: піднімає мок Telegram + wrangler з чистою БД, проганяє сценарії в Chromium.
// Запуск: npm test
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { startMockTelegram } from './mock-telegram.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const PORT = 8790;
const BASE = `http://localhost:${PORT}`;
const TG_PORT = 9998;
const PASS = 'e2e-pass';
const BOT = '123:E2E';
const persist = mkdtempSync(join(tmpdir(), 'vm-e2e-'));
// AI-консультант у тестах: E2E_AI=gemini (за замовчуванням) або claude — обидва через мок
const E2E_AI = process.env.E2E_AI === 'claude' ? 'claude' : 'gemini';
const AI_BINDINGS = E2E_AI === 'claude'
  ? ['--binding', 'ANTHROPIC_API_KEY=sk-test', '--binding', `ANTHROPIC_BASE_URL=http://127.0.0.1:${TG_PORT}/anthropic`]
  : ['--binding', 'GEMINI_API_KEY=test-key', '--binding', `GEMINI_API_BASE=http://127.0.0.1:${TG_PORT}/gemini`];

const results = [];
async function step(name, fn) {
  try { await fn(); results.push(['✓', name]); console.log('✓', name); }
  catch (e) { results.push(['✗', name, e.message]); console.log('✗', name, '\n   ', e.message.split('\n').slice(0, 3).join(' | ')); }
}
const assert = (c, msg) => { if (!c) throw new Error(msg); };

try { await fetch(`${BASE}/api/products`); console.error(`Порт ${PORT} зайнятий іншим процесом — зупиніть його`); process.exit(1); } catch { /* порт вільний */ }
const { server: tg, calls } = await startMockTelegram(TG_PORT);
const dev = spawn('npx', ['wrangler', 'pages', 'dev', 'public', '--d1', 'DB', '--port', String(PORT), '--compatibility-date=2025-09-01',
  '--persist-to', persist,
  '--binding', `ADMIN_PASSWORD=${PASS}`, '--binding', `TELEGRAM_BOT_TOKEN=${BOT}`, '--binding', 'TELEGRAM_CHAT_ID=111',
  '--binding', `TELEGRAM_API_BASE=http://127.0.0.1:${TG_PORT}`, '--binding', 'SESSION_SECRET=e2e',
  ...AI_BINDINGS],
{ cwd: new URL('..', import.meta.url).pathname, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
const stopDev = () => { try { process.kill(-dev.pid, 'SIGTERM'); } catch {} };
process.on('exit', stopDev);
let devLog = '';
dev.stdout.on('data', (d) => (devLog += d));
dev.stderr.on('data', (d) => (devLog += d));
for (let i = 0; i < 60; i++) {
  try { if ((await fetch(`${BASE}/api/products`)).ok) break; } catch {}
  await new Promise((r) => setTimeout(r, 1000));
}

const secret = createHash('sha256').update(`webhook:${BOT}`).digest('base64').replace(/[^A-Za-z0-9]/g, '').slice(0, 40);
const lastSend = () => [...calls].reverse().find((c) => c.method === 'sendMessage');
const browser = await chromium.launch();
const errors = [];
const newPage = async (vp = { width: 1440, height: 900 }) => {
  const p = await browser.newPage({ viewport: vp });
  p.on('pageerror', (e) => errors.push(e.message));
  return p;
};

try {
  await step('Каталог: демо-товари, фільтр за категорією й пошук', async () => {
    const p = await newPage();
    await p.goto(BASE + '/');
    await p.waitForSelector('.js-grid .card');
    assert((await p.locator('.js-grid .card').count()) >= 10, 'мало товарів');
    await p.click('.js-chips a[href="/soniachni-paneli"]');
    await p.waitForURL('**/soniachni-paneli');
    assert((await p.locator('.js-grid .card').count()) === 2, 'категорія solar');
    assert((await p.textContent('h1')).includes('Сонячні панелі'), 'h1 категорії');
    await p.selectOption('.js-sort', 'cheap');
    assert((await p.locator('.js-grid .card').count()) === 2, 'сортування в категорії');
    await p.goto(BASE + '/?q=delta');
    await p.waitForSelector('.js-grid .card');
    assert((await p.locator('.js-grid .card').count()) === 3, 'пошук delta');
    await p.close();
  });

  await step('Картка товару + калькулятор + невідомий slug', async () => {
    const p = await newPage();
    await p.goto(BASE + '/p/ecoflow-delta-2');
    await p.waitForSelector('.pdp__title');
    assert((await p.textContent('.pdp__title')).includes('DELTA 2'), 'назва');
    assert((await p.textContent('.js-calc')).includes('год'), 'калькулятор');
    await p.goto(BASE + '/p/nope');
    await p.waitForSelector('text=Сторінку не знайдено');
    await p.close();
  });

  await step('Кошик → замовлення → Telegram з серверними цінами', async () => {
    const p = await newPage();
    await p.goto(BASE + '/');
    await p.waitForSelector('.js-grid .cart-btn');
    await p.click('.js-grid .cart-btn >> nth=0');
    await p.click('.js-grid .cart-btn >> nth=1');
    await p.reload();
    await p.waitForSelector('.js-cart-count:not([hidden])');
    assert((await p.textContent('.js-cart-count')) === '2', 'лічильник після reload');
    await p.click('.header .js-cart-open');
    await p.click('[data-inc]');
    await p.fill('.js-order-form [name=name]', 'Тест <script>');
    await p.fill('.js-order-form [name=phone]', '0671234567');
    await p.click('.js-order-form [type=submit]');
    await p.waitForSelector('.toast');
    const m = lastSend();
    assert(m && m.payload.text.includes('Замовлення'), 'немає повідомлення в TG');
    assert(m.payload.text.includes('&lt;script&gt;'), 'імʼя не екрановане');
    assert(m.payload.text.includes('× 2'), 'кількість');
    assert(await p.locator('.js-cart-count').isHidden(), 'кошик не очищено');
    await p.close();
  });

  await step('Форма «Передзвоніть мені» + валідація телефону', async () => {
    const p = await newPage();
    await p.goto(BASE + '/');
    await p.click('.sidebar .js-callback');
    await p.fill('#cb-phone', '123');
    await p.click('#callback-dialog [type=submit]');
    assert((await p.textContent('#callback-dialog .form-error')).includes('номер'), 'немає помилки');
    const before = calls.length;
    await p.fill('#cb-phone', '+380 50 111 22 33');
    await p.click('#callback-dialog [type=submit]');
    await p.waitForSelector('.toast');
    assert(calls.length > before && lastSend().payload.text.includes('+380501112233'), 'не надіслано');
    await p.close();
  });

  await step('Чат: сайт → Telegram → Reply → сайт', async () => {
    const p = await newPage();
    await p.goto(BASE + '/');
    await p.click('.chat-fab');
    await p.fill('.js-chat-name', 'Іра');
    await p.fill('.js-chat-form textarea', 'Яка станція для котла?');
    await p.keyboard.press('Enter');
    await p.waitForSelector('.msg--visitor:not(.msg--pending)');
    // з увімкненим AI-консультантом після повідомлення відвідувача приходить ще й відповідь бота — шукаємо саме повідомлення відвідувача
    const sends = calls.filter((c) => c.method === 'sendMessage');
    const idx = sends.findLastIndex((c) => c.payload.text.includes('Чат #') && c.payload.text.includes('Іра'));
    assert(idx >= 0, 'нема в TG');
    const tgMsgId = 1000 + idx;
    const res = await fetch(`${BASE}/api/telegram/webhook`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': secret },
      body: JSON.stringify({ message: { message_id: 7001, chat: { id: 111 }, text: 'Раджу DELTA 2 <b>', reply_to_message: { message_id: tgMsgId } } }),
    });
    assert(res.ok, 'webhook ' + res.status);
    await p.waitForSelector('.msg--operator:has-text("Раджу DELTA 2 <b>")', { timeout: 8000 });
    const bad = await fetch(`${BASE}/api/telegram/webhook`, { method: 'POST', body: '{}' });
    assert(bad.status === 403, 'webhook без секрету має бути 403');
    await p.close();
  });

  await step('AI-консультант: відповідає, кличе менеджера, менеджер перехоплює, /bot повертає', async () => {
    const hook = (message) => fetch(`${BASE}/api/telegram/webhook`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': secret },
      body: JSON.stringify({ message: { chat: { id: 111 }, ...message } }),
    });
    const aiCalls = () => calls.filter((c) => c.method === E2E_AI || c.method === 'anthropic');
    const p = await newPage();
    await p.goto(BASE + '/');
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await p.click('.chat-fab');
    await p.fill('.js-chat-form textarea', 'Що взяти для котла 100 Вт?');
    await p.keyboard.press('Enter');
    await p.waitForSelector('.msg--bot:has-text("EcoFlow DELTA 2")', { timeout: 10000 });
    assert(!(await p.locator('.js-typing').count()), 'індикатор «друкує» не зник');
    const req = aiCalls().at(-1).payload;
    const sys = E2E_AI === 'claude' ? req.system : req.systemInstruction.parts[0].text;
    const lastMsg = E2E_AI === 'claude' ? req.messages.at(-1) : req.contents.at(-1);
    const lastText = E2E_AI === 'claude' ? lastMsg.content : lastMsg.parts[0].text;
    assert(sys.includes('EcoFlow') && sys.includes('₴'), 'у промпті немає каталогу');
    assert(lastMsg.role === 'user' && lastText.includes('котла'), 'історія чату не передана');
    if (E2E_AI === 'gemini') assert(aiCalls().at(-1).headers['x-goog-api-key'] === 'test-key', 'ключ Gemini не в заголовку');
    assert(!(await p.textContent('.js-chat-body')).includes('міркування'), 'видно службові міркування моделі');
    const botTg = lastSend();
    assert(botTg.payload.text.includes('🤖') && botTg.payload.text.includes('Бот у чаті #'), 'відповідь бота не в Telegram');
    const sessionId = Number(botTg.payload.text.match(/чаті #(\d+)/)[1]);

    await p.fill('.js-chat-form textarea', 'Хочу поговорити з менеджером');
    await p.keyboard.press('Enter');
    await p.waitForSelector('.msg--bot:has-text("Менеджер підключиться")', { timeout: 10000 });
    assert(!(await p.textContent('.js-chat-body')).includes('[[MANAGER]]'), 'маркер видно відвідувачу');
    assert(lastSend().payload.text.includes('Потрібен менеджер'), 'немає сповіщення «потрібен менеджер»');

    // менеджер відповідає через /r — бот замовкає
    assert((await hook({ message_id: 7101, text: `/r ${sessionId} Добрий день, це Олексій` })).ok, 'webhook /r');
    await p.waitForSelector('.msg--operator:has-text("це Олексій")', { timeout: 8000 });
    const before = aiCalls().length;
    await p.fill('.js-chat-form textarea', 'Дякую, а доставка?');
    await p.keyboard.press('Enter');
    await p.waitForSelector('.msg--visitor:has-text("а доставка?"):not(.msg--pending)');
    await p.waitForTimeout(2500);
    assert(aiCalls().length === before, 'бот відповів, хоча чат веде менеджер');

    // /bot повертає бота
    assert((await hook({ message_id: 7102, text: `/bot ${sessionId}` })).ok, 'webhook /bot');
    assert(lastSend().payload.text.includes('знову відповідає'), 'немає підтвердження /bot');
    await p.fill('.js-chat-form textarea', 'А для котла 150 Вт?');
    await p.keyboard.press('Enter');
    await p.locator('.msg--bot:not(.msg--typing)').nth(2).waitFor({ timeout: 10000 });
    await p.close();
  });

  await step('Чат: повтор невдалого повідомлення', async () => {
    const p = await newPage();
    await p.goto(BASE + '/');
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await p.click('.chat-fab');
    await p.route('**/api/chat/send', (r) => r.abort());
    await p.fill('.js-chat-form textarea', 'Перевірка повтору');
    await p.keyboard.press('Enter');
    await p.waitForSelector('.msg--failed .msg__retry');
    await p.unroute('**/api/chat/send');
    await p.click('.msg__retry');
    await p.waitForSelector('.msg--visitor:has-text("Перевірка повтору"):not(.msg--failed):not(.msg--pending)', { timeout: 8000 });
    assert(!(await p.locator('.msg--failed').count()), 'невдале повідомлення лишилось у чаті');
    await p.close();
  });

  await step('Адмінка: захист, вхід, зміна ціни, новий товар, фото', async () => {
    assert((await fetch(`${BASE}/api/admin/products`)).status === 401, 'без входу має бути 401');
    const p = await newPage();
    await p.goto(BASE + '/admin/');
    await p.fill('#pwd', 'wrong');
    await p.click('.js-login button');
    await p.waitForSelector('text=Невірний пароль');
    await p.fill('#pwd', PASS);
    await p.click('.js-login button');
    await p.waitForSelector('.js-rows tr[data-id]');
    const price = p.locator('.js-rows tr[data-id="1"] [data-field=price]');
    await price.fill('31 000');
    await price.press('Enter');
    await p.waitForTimeout(600);
    const prod = await (await fetch(`${BASE}/api/products/ecoflow-delta-2`)).json();
    assert(prod.product.price === 31000, 'ціна не збереглась: ' + prod.product.price);

    await p.click('.js-new');
    await p.fill('#e-name', 'Тестова станція E2E');
    await p.fill('#e-price', '12345');
    await p.fill('#e-cap', '500');
    // PNG 4x4
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAD0lEQVR4nGNgWOCGQMRxAHGjDmE+jgz8AAAAAElFTkSuQmCC', 'base64');
    await p.setInputFiles('.js-upload', { name: 'a.png', mimeType: 'image/png', buffer: png });
    await p.waitForSelector('.js-images figure img[src^="/img/"]', { timeout: 8000 });
    await p.click('.js-editor [type=submit]');
    await p.waitForSelector('text=Товар додано', { timeout: 8000 }).catch(async (e) => {
      throw new Error(`${e.message.split('\n')[0]} | form-error: ${await p.textContent('.js-editor .form-error')}`);
    });
    const created = await (await fetch(`${BASE}/api/products/testova-stantsiia-e2e`)).json();
    assert(created.product && created.product.images[0].startsWith('/img/'), 'товар/фото не створено');
    assert((await fetch(BASE + created.product.images[0])).ok, 'фото не віддається');
    await p.close();
  });

  await step('Імпорт CSV з Excel (Windows-1251, «;», «Так», ціна з пробілом)', async () => {
    const cp = { 'і': 0xb3, 'І': 0xb2, 'ї': 0xbf, 'Ї': 0xaf, 'є': 0xba, 'Є': 0xaa, 'ґ': 0xb4, 'Ґ': 0xa5 };
    const enc = (t) => Buffer.from([...t].map((ch) => { const c = ch.codePointAt(0); return cp[ch] ?? (c >= 0x410 && c <= 0x44f ? c - 0x410 + 0xc0 : c); }));
    const csv = enc('Назва;Ціна;Наявність;slug\r\nСтанція Імпорт Ґ;12 500;Так;import-test\r\n;9 999;Ні;bluetti-eb3a\r\n');
    const p = await newPage();
    p.on('dialog', (d) => d.accept());
    await p.goto(BASE + '/admin/');
    await p.fill('#pwd', PASS);
    await p.click('.js-login button');
    await p.waitForSelector('.js-rows tr[data-id]');
    await p.setInputFiles('.js-import', { name: 'excel.csv', mimeType: 'text/csv', buffer: csv });
    await p.waitForSelector('#import-dialog .js-imp-rows tr');
    assert((await p.textContent('#import-dialog .js-imp-rows')).includes('Станція Імпорт Ґ'), 'превʼю імпорту');
    await p.click('#import-dialog .js-imp-ok');
    await p.waitForSelector('.toast:has-text("Оновлено: 1, створено: 1")', { timeout: 8000 });
    const created = await (await fetch(`${BASE}/api/products/import-test`)).json();
    assert(created.product.name === 'Станція Імпорт Ґ' && created.product.price === 12500, 'кодування/ціна: ' + JSON.stringify(created.product?.name));
    const eb = await (await fetch(`${BASE}/api/products/bluetti-eb3a`)).json();
    assert(eb.product.price === 9999 && eb.product.in_stock === false, 'оновлення EB3A');
    await p.close();
  });

  await step('SEO: HTML товару без JS, schema.org, sitemap, редиректи, 404', async () => {
    const html = await (await fetch(`${BASE}/p/ecoflow-delta-2`)).text();
    assert(html.includes('<h1 class="pdp__title">EcoFlow DELTA 2'), 'немає h1 у серверному HTML');
    assert(html.includes('"@type":"Product"') && html.includes('"priceCurrency":"UAH"'), 'немає розмітки Product');
    assert(html.includes('rel="canonical"') && html.includes('og:title'), 'немає canonical/og');
    const home = await (await fetch(`${BASE}/`)).text();
    assert(home.includes('href="/p/bluetti-ac180"'), 'на головній немає посилань на товари в HTML');
    const sm = await (await fetch(`${BASE}/sitemap.xml`)).text();
    assert(sm.includes('/p/ecoflow-delta-2'), 'sitemap без товарів');
    assert((await fetch(`${BASE}/robots.txt`)).ok, 'robots.txt');
    const r = await fetch(`${BASE}/product?slug=bluetti-ac180`, { redirect: 'manual' });
    assert(r.status === 301 && r.headers.get('location').endsWith('/p/bluetti-ac180'), 'редирект зі старої адреси');
    assert((await fetch(`${BASE}/p/nope`)).status === 404, 'невідомий товар має давати 404');
    const p = await newPage();
    await p.goto(BASE + '/p/bluetti-ac180');
    await p.waitForSelector('.js-buy');
    assert((await p.textContent('.pdp__title')).includes('AC180'), 'гідратація сторінки товару');
    await p.close();
  });

  await step('SEO: категорії, підбірки, інфосторінки, фід, robots', async () => {
    const r = await fetch(`${BASE}/?cat=solar`, { redirect: 'manual' });
    assert(r.status === 301 && r.headers.get('location').endsWith('/soniachni-paneli'), 'редирект ?cat=');
    const cat = await (await fetch(`${BASE}/zariadni-stantsii`)).text();
    assert(/<h1[^>]*>Зарядні станції</.test(cat), 'h1 категорії в HTML');
    assert(cat.includes('Часті питання') && cat.includes('class="seo-intro"'), 'текст і FAQ категорії');
    assert(!cat.includes('class="hero"'), 'на категорії не має бути банера головної');
    const land = await (await fetch(`${BASE}/zariadni-stantsii/dlia-kotla`)).text();
    assert(land.includes('Зарядні станції для газового котла') && land.includes('"BreadcrumbList"'), 'посадкова сторінка');
    assert((await fetch(`${BASE}/zariadni-stantsii/nope`)).status === 404, '404 для невідомої підбірки');
    const info = await (await fetch(`${BASE}/harantiia-i-povernennia`)).text();
    assert(info.includes('14 днів'), 'сторінка гарантії');
    const prod = await (await fetch(`${BASE}/p/ecoflow-delta-2`)).text();
    assert(prod.includes('hasMerchantReturnPolicy') && prod.includes('id="product-data"'), 'розширена розмітка товару');
    assert(prod.includes('content-security-policy') === false, 'CSP має бути заголовком, а не в HTML');
    const head = await fetch(`${BASE}/p/ecoflow-delta-2`);
    assert(head.headers.get('content-security-policy'), 'немає CSP на SSR-сторінці');
    const feed = await (await fetch(`${BASE}/merchant-feed.xml`)).text();
    assert(feed.includes('<g:price>') && feed.includes('<g:availability>'), 'фід Merchant Center');
    const robots = await (await fetch(`${BASE}/robots.txt`)).text();
    assert(!/Disallow: \/api\/\n/.test(robots) && robots.includes('Disallow: /api/admin/'), 'robots не має блокувати публічне API');
    const sm = await (await fetch(`${BASE}/sitemap.xml`)).text();
    assert(sm.includes('/zariadni-stantsii</loc>') && sm.includes('/kontakty</loc>'), 'sitemap з категоріями й інфосторінками');
    for (const u of ['/robots.txt', '/sitemap.xml', '/merchant-feed.xml', '/zariadni-stantsii', '/p/ecoflow-delta-2']) {
      assert((await fetch(BASE + u, { method: 'HEAD' })).status === 200, `HEAD ${u}`);
    }
    for (const u of ['/page', '/404']) assert((await fetch(BASE + u)).status === 404, `${u} має бути 404`);
    const slash = await fetch(`${BASE}/aksesuary/`, { redirect: 'manual' });
    assert(slash.status === 301 && slash.headers.get('location').endsWith('/aksesuary'), 'слеш у кінці → 301');
    const srch = await (await fetch(`${BASE}/?q=delta`)).text();
    assert(srch.includes('Результати пошуку') && (srch.match(/class="card[ "]/g) || []).length === 3, 'пошук рендериться на сервері');
  });

  await step('Відгук: форма → модерація в адмінці → зірки на сайті й у schema.org', async () => {
    const p = await newPage();
    await p.goto(BASE + '/p/bluetti-ac180');
    await p.click('.review-form summary');
    await p.click('label[for="rate-4"]');
    await p.fill('#rv-name', 'Олена <b>');
    await p.fill('#rv-text', 'Тримає котел всю ніч, дуже задоволена!');
    await p.click('.js-review [type=submit]');
    await p.waitForSelector('.review-thanks');
    assert(lastSend().payload.text.includes('Новий відгук'), 'немає сповіщення в Telegram');
    let html = await (await fetch(`${BASE}/p/bluetti-ac180`)).text();
    assert(!html.includes('Тримає котел всю ніч'), 'відгук не повинен зʼявитися до модерації');
    await p.goto(BASE + '/admin/');
    await p.fill('#pwd', PASS);
    await p.click('.js-login button');
    await p.waitForSelector('.js-rows tr[data-id]');
    await p.click('[data-tab=inbox]');
    await p.click('.js-reviews .js-approve');
    await p.waitForSelector('text=Відгук опубліковано');
    html = await (await fetch(`${BASE}/p/bluetti-ac180`)).text();
    assert(html.includes('Тримає котел всю ніч') && html.includes('"aggregateRating"') && html.includes('Олена &lt;b&gt;'), 'відгук/рейтинг після модерації');
    await p.close();
  });

  await step('Мобільна версія без горизонтального скролу', async () => {
    const p = await newPage({ width: 360, height: 780 });
    for (const url of ['/', '/p/bluetti-ac180', '/zariadni-stantsii', '/kontakty']) {
      await p.goto(BASE + url, { waitUntil: 'networkidle' });
      const overflow = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert(overflow <= 0, `${url}: горизонтальний скрол ${overflow}px`);
    }
    await p.close();
  });

  await step('Без помилок JS у консолі', async () => {
    assert(!errors.length, errors.join('\n'));
  });
} finally {
  await browser.close();
  stopDev();
  tg.close();
  rmSync(persist, { recursive: true, force: true });
}

const failed = results.filter((r) => r[0] === '✗');
console.log(`\n${results.length - failed.length}/${results.length} пройдено`);
if (failed.length) { if (process.env.DEBUG) console.log(devLog.slice(-3000)); process.exit(1); }
process.exit(0);
