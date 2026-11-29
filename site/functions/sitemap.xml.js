import { ensureSchema } from '../lib/core.js';
import { visibleProducts, siteBase, CATEGORIES, LANDINGS } from '../lib/seo.js';
import { isIndexableLanding } from '../lib/catalog-pages.js';
import { INFO_LINKS } from '../lib/info-pages.js';

const xmlEsc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

// GET /sitemap.xml — карта сайту (зі сторінками товарів і їхніми фото)
export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const base = siteBase(env, url);
  let products;
  try {
    await ensureSchema(env);
    products = await visibleProducts(env);
  } catch {
    return new Response('Sitemap тимчасово недоступний', { status: 503, headers: { 'retry-after': '600', 'content-type': 'text/plain; charset=utf-8' } });
  }
  const day = (s) => (s ? s.slice(0, 10) : '');
  const latest = (list) => list.reduce((m, p) => (p.updated_at > m ? p.updated_at : m), '');
  const urls = [
    { loc: `${base}/`, lastmod: day(latest(products)), priority: '1.0' },
    ...CATEGORIES.filter((c) => products.some((p) => p.category === c.id)).map((c) => ({
      loc: `${base}/${c.slug}`, lastmod: day(latest(products.filter((p) => p.category === c.id))), priority: '0.9',
    })),
    ...LANDINGS.filter((l) => isIndexableLanding(l, products)).map((l) => ({
      loc: `${base}/zariadni-stantsii/${l.slug}`, lastmod: day(latest(products.filter(l.filter))), priority: '0.7',
    })),
    ...products.map((p) => ({
      loc: `${base}/p/${encodeURIComponent(p.slug)}`, lastmod: day(p.updated_at), priority: '0.8',
      images: p.images.filter((u) => !/\.svg$/i.test(u)).map((u) => (/^https?:/.test(u) ? u : base + u)),
    })),
    ...INFO_LINKS.map(([path]) => ({ loc: base + path, priority: '0.3' })),
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${urls.map((u) => `  <url><loc>${xmlEsc(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}<priority>${u.priority}</priority>${(u.images || []).map((i) => `<image:image><image:loc>${xmlEsc(i)}</image:loc></image:image>`).join('')}</url>`).join('\n')}
</urlset>`;
  return new Response(xml, { headers: { 'content-type': 'application/xml; charset=utf-8', 'x-content-type-options': 'nosniff', 'cache-control': 'public, max-age=600' } });
}
export const onRequestHead = onRequestGet;
