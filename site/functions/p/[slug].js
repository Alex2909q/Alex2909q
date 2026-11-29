import { ensureSchema, rowToProduct } from '../../lib/core.js';
import { headTags, productLd, productBodyHtml, clip, formatPrice, SITE_NAME, CATEGORY_NAMES, htmlHeaders } from '../../lib/seo.js';

// GET /p/:slug — сторінка товару з серверним рендером (для Google і прев'ю посилань)
export async function onRequestGet(ctx) {
  try {
    return await render(ctx);
  } catch (e) {
    // БД недоступна — віддаємо статичну сторінку, її «оживить» JS (або покаже помилку)
    console.log('ssr product failed', String(e));
    const page = await ctx.env.ASSETS.fetch(new URL('/product', ctx.request.url));
    return new Response(page.body, { status: 200, headers: htmlHeaders({ 'cache-control': 'no-store' }) });
  }
}

async function render({ request, env, params }) {
  await ensureSchema(env);
  const url = new URL(request.url);
  const slug = String(params.slug);
  const row = await env.DB.prepare('SELECT * FROM products WHERE slug = ? AND visible = 1').bind(slug).first();
  if (!row) {
    const moved = await env.DB.prepare('SELECT p.slug FROM slug_redirects r JOIN products p ON p.id = r.product_id WHERE r.old_slug = ? AND p.visible = 1').bind(slug).first();
    if (moved) return Response.redirect(`${url.origin}/p/${encodeURIComponent(moved.slug)}`, 301);
    const nf = await env.ASSETS.fetch(new URL('/404', url));
    return new Response(nf.body, { status: 404, headers: htmlHeaders({ 'cache-control': 'no-store' }) });
  }
  const p = rowToProduct(row);
  const title = `${p.name} — купити за ${formatPrice(p.price)} | ${SITE_NAME}`;
  const description = clip(`${p.name}${p.capacity_wh ? `, ${p.capacity_wh} Вт·год` : ''}${p.power_w ? `, ${p.power_w} Вт` : ''}. ${p.short || CATEGORY_NAMES[p.category] || ''} ${p.in_stock ? 'В наявності, доставка по Україні.' : ''}`, 160);
  const head = await headTags(env, url.origin, { title, description, path: `/p/${encodeURIComponent(p.slug)}`, image: p.images[0], type: 'product' });

  const page = await env.ASSETS.fetch(new URL('/product', url));
  const out = new HTMLRewriter()
    .on('title', { element(e) { e.setInnerContent(title); } })
    .on('meta[name="description"]', { element(e) { e.setAttribute('content', description); } })
    .on('head', { element(e) { e.append(`${head}\n  ${productLd(url.origin, p)}\n`, { html: true }); } })
    .on('.js-product', { element(e) { e.setInnerContent(productBodyHtml(p), { html: true }); } })
    .transform(page);
  return new Response(out.body, { headers: htmlHeaders() });
}
