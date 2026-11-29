import { renderListing, canonicalOrigin } from '../lib/seo.js';
import { categoryById, categoryPath } from '../public/assets/js/shared.js';

// GET / — головна. Старі адреси /?cat=… ведуть 301 на сторінки категорій.
export async function onRequestGet(ctx) {
  const url = new URL(ctx.request.url);
  const cat = url.searchParams.get('cat');
  if (cat && categoryById(cat)) return Response.redirect(`${canonicalOrigin(ctx.env, url)}${categoryPath(cat)}`, 301);
  return renderListing(ctx, { kind: 'home' });
}
export const onRequestHead = onRequestGet;
