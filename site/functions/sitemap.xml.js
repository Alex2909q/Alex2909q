import { ensureSchema } from '../lib/core.js';
import { visibleProducts, CATEGORY_NAMES } from '../lib/seo.js';

// GET /sitemap.xml — карта сайту для Google Search Console
export async function onRequestGet({ request, env }) {
  const origin = new URL(request.url).origin;
  let products = [];
  try {
    await ensureSchema(env);
    products = await visibleProducts(env);
  } catch (e) {
    return new Response('Sitemap тимчасово недоступний', { status: 503, headers: { 'retry-after': '600', 'content-type': 'text/plain; charset=utf-8' } });
  }
  const day = (s) => (s ? s.slice(0, 10) : new Date().toISOString().slice(0, 10));
  const urls = [
    { loc: `${origin}/`, priority: '1.0' },
    ...Object.keys(CATEGORY_NAMES).filter((c) => products.some((p) => p.category === c))
      .map((c) => ({ loc: `${origin}/?cat=${c}`, priority: '0.8' })),
    ...products.map((p) => ({ loc: `${origin}/p/${encodeURIComponent(p.slug)}`, lastmod: day(p.updated_at), priority: '0.9' })),
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${u.loc.replace(/&/g, '&amp;')}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}<priority>${u.priority}</priority></url>`).join('\n')}
</urlset>`;
  return new Response(xml, { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=600' } });
}
