import { siteBase } from '../lib/seo.js';

// GET /robots.txt. Публічні API (/api/products, /api/settings) відкриті — Google має бачити
// сторінки так само, як покупець, інакше при рендері він отримає порожній каталог.
export function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const preview = /\.pages\.dev$/.test(url.host) && url.host.split('.').length > 3;
  const body = preview
    ? 'User-agent: *\nDisallow: /\n'
    : `User-agent: *\nDisallow: /admin/\nDisallow: /api/admin/\nDisallow: /api/chat/\nDisallow: /api/lead\nDisallow: /api/reviews\nDisallow: /api/telegram/\n\nSitemap: ${siteBase(env, url)}/sitemap.xml\n`;
  return new Response(body, { headers: { 'content-type': 'text/plain; charset=utf-8', 'x-content-type-options': 'nosniff', 'cache-control': 'public, max-age=3600' } });
}
export const onRequestHead = onRequestGet;
