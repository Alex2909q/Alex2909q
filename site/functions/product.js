// Старі адреси /product.html?slug=… → постійний редирект на /p/…
export function onRequestGet({ request }) {
  const url = new URL(request.url);
  const slug = url.searchParams.get('slug');
  return Response.redirect(`${url.origin}${slug ? `/p/${encodeURIComponent(slug)}` : '/#catalog'}`, 301);
}
