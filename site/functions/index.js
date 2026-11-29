import { ensureSchema } from '../lib/core.js';
import { headTags, siteLd, visibleProducts, cardHtml, SITE_NAME, CATEGORY_NAMES } from '../lib/seo.js';

// GET / — головна/каталог: товари вставляються в HTML на сервері, щоб їх бачив Google
export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const page = await env.ASSETS.fetch(new URL('/', url));
  try {
    await ensureSchema(env);
    const cat = CATEGORY_NAMES[url.searchParams.get('cat')] ? url.searchParams.get('cat') : '';
    const isSearch = url.searchParams.has('q');
    const all = await visibleProducts(env);
    const list = cat ? all.filter((p) => p.category === cat) : all;
    const title = cat
      ? `${CATEGORY_NAMES[cat]} — купити в Україні, ціни | ${SITE_NAME}`
      : `${SITE_NAME} — зарядні станції EcoFlow, BLUETTI, Anker з доставкою по Україні`;
    const description = cat
      ? `${CATEGORY_NAMES[cat]}: ${list.length} товарів у наявності та під замовлення. Допомога з вибором, доставка Новою поштою, офіційна гарантія.`
      : 'Портативні зарядні станції та сонячні панелі для дому під час відключень світла. Допомога з вибором, доставка по Україні, офіційна гарантія.';
    const head = await headTags(env, url.origin, { title, description, path: cat ? `/?cat=${cat}` : '/', noindex: isSearch });
    const ld = cat ? '' : await siteLd(env, url.origin);
    const out = new HTMLRewriter()
      .on('title', { element(e) { e.setInnerContent(title); } })
      .on('meta[name="description"]', { element(e) { e.setAttribute('content', description); } })
      .on('head', { element(e) { e.append(`${head}\n  ${ld}\n`, { html: true }); } })
      .on('.js-grid', { element(e) { e.setInnerContent(list.map(cardHtml).join(''), { html: true }); } })
      .transform(page);
    return new Response(out.body, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=60' } });
  } catch (e) {
    console.log('ssr home failed', String(e));
    return page; // якщо щось не так з БД — віддаємо звичайну сторінку
  }
}
