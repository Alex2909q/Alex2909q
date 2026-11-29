// GET /robots.txt — з абсолютною адресою sitemap (вона залежить від домену)
export function onRequestGet({ request }) {
  const origin = new URL(request.url).origin;
  return new Response(`User-agent: *\nDisallow: /admin/\nDisallow: /api/\nDisallow: /*?q=\n\nSitemap: ${origin}/sitemap.xml\n`, {
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' },
  });
}
