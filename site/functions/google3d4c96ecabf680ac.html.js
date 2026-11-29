// Підтвердження власника сайту в Google Search Console (файл «google…html»). Не видаляти.
// Окрема функція, бо Cloudflare Pages переадресовує статичні *.html на адресу без розширення.
export const onRequestGet = () => new Response('google-site-verification: google3d4c96ecabf680ac.html', {
  headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=3600' },
});
export const onRequestHead = onRequestGet;
