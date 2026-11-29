import { ensureSchema } from '../lib/core.js';
import { loadSettings } from './api/settings.js';
import { visibleProducts, siteBase, productDescription } from '../lib/seo.js';
import { categoryById, keySpecLine } from '../public/assets/js/shared.js';

const x = (s) => String(s ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const price = (n) => `${Number(n).toFixed(2)} UAH`;

// GET /merchant-feed.xml — фід товарів для Google Merchant Center (безкоштовні оголошення в «Покупках»).
// У Merchant Center: Products → Feeds → «Scheduled fetch» → URL https://ваш-домен/merchant-feed.xml
export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const base = siteBase(env, url);
  let products;
  let s;
  try {
    await ensureSchema(env);
    [products, s] = await Promise.all([visibleProducts(env), loadSettings(env)]);
  } catch {
    return new Response('Feed temporarily unavailable', { status: 503, headers: { 'retry-after': '600' } });
  }
  const abs = (u) => (/^https?:/.test(u) ? u : base + u);
  const shipping = /^\d+$/.test(String(s.shipping_price ?? '')) ? `<g:shipping><g:country>UA</g:country><g:price>${price(s.shipping_price)}</g:price></g:shipping>` : '';
  // Google Merchant Center не приймає товари без фото (SVG-ілюстрації не рахуються)
  const withPhoto = products.filter((p) => p.images.some((u) => !/\.svg$/i.test(u)));
  const items = withPhoto.map((p) => {
    const cat = categoryById(p.category);
    const imgs = p.images.filter((u) => !/\.svg$/i.test(u)).map(abs);
    const onSale = p.old_price && p.old_price > p.price;
    const titleParts = [cat?.singular && !p.name.toLowerCase().startsWith(cat.singular.toLowerCase().slice(0, 6)) ? cat.singular : '', p.name, p.capacity_wh && p.category === 'stations' ? `${p.capacity_wh} Вт·год` : '', p.battery].filter(Boolean);
    const details = [
      p.capacity_wh && ['Ємність', `${p.capacity_wh} Вт·год`],
      p.power_w && ['Потужність', `${p.power_w} Вт`],
      p.battery && ['Тип батареї', p.battery],
    ].filter(Boolean);
    return `  <item>
    <g:id>${x(p.sku || `VM-${p.id}`)}</g:id>
    <g:title>${x(titleParts.join(' ').slice(0, 150))}</g:title>
    <g:description>${x((p.description || productDescription(p)).slice(0, 5000))}</g:description>
    <g:link>${x(`${base}/p/${encodeURIComponent(p.slug)}`)}</g:link>
    ${imgs[0] ? `<g:image_link>${x(imgs[0])}</g:image_link>` : ''}
    ${imgs.slice(1, 10).map((i) => `<g:additional_image_link>${x(i)}</g:additional_image_link>`).join('')}
    <g:availability>${p.in_stock ? 'in_stock' : 'out_of_stock'}</g:availability>
    <g:price>${price(onSale ? p.old_price : p.price)}</g:price>
    ${onSale ? `<g:sale_price>${price(p.price)}</g:sale_price>` : ''}
    <g:condition>new</g:condition>
    ${p.brand ? `<g:brand>${x(p.brand)}</g:brand>` : ''}
    ${p.gtin ? `<g:gtin>${x(p.gtin)}</g:gtin>` : '<g:identifier_exists>no</g:identifier_exists>'}
    <g:product_type>${x([cat?.name, p.brand].filter(Boolean).join(' > '))}</g:product_type>
    ${p.weight_kg ? `<g:shipping_weight>${p.weight_kg} kg</g:shipping_weight>` : ''}
    ${shipping}
    ${details.map(([k, v]) => `<g:product_detail><g:attribute_name>${x(k)}</g:attribute_name><g:attribute_value>${x(v)}</g:attribute_value></g:product_detail>`).join('')}
    ${keySpecLine(p) ? `<g:product_highlight>${x(keySpecLine(p))}</g:product_highlight>` : ''}
  </item>`;
  }).join('\n');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
<channel>
  <title>ВольтМаркет</title>
  <link>${x(base)}/</link>
  <description>Зарядні станції, акумулятори й аксесуари</description>
  <!-- товарів у фіді: ${withPhoto.length} з ${products.length} (без фото не потрапляють) -->
${items}
</channel>
</rss>`;
  return new Response(xml, { headers: { 'content-type': 'application/xml; charset=utf-8', 'x-content-type-options': 'nosniff', 'cache-control': 'public, max-age=900', 'x-robots-tag': 'noindex' } });
}
export const onRequestHead = onRequestGet;
