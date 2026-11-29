import { renderProduct, htmlHeaders } from '../../lib/seo.js';

// GET/HEAD /p/:slug — сторінка товару з серверним рендером (для Google і прев'ю посилань)
export async function onRequestGet(ctx) {
  try {
    return await renderProduct(ctx);
  } catch (e) {
    // БД недоступна — віддаємо статичну сторінку, її «оживить» JS
    console.log('ssr product failed', String(e));
    const url = new URL(ctx.request.url);
    const page = await ctx.env.ASSETS.fetch(new URL('/product', url));
    return new Response(page.body, { headers: htmlHeaders(url, { cache: 'no-store' }) });
  }
}
export const onRequestHead = onRequestGet;
