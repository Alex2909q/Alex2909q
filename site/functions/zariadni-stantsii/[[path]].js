import { renderListing } from '../../lib/seo.js';
import { landingBySlug } from '../../lib/catalog-pages.js';

// /zariadni-stantsii — категорія; /zariadni-stantsii/<підбірка> — посадкова сторінка
export async function onRequestGet(ctx) {
  const url = new URL(ctx.request.url);
  if (url.pathname.length > 1 && url.pathname.endsWith('/')) {
    return Response.redirect(`${url.origin}${url.pathname.replace(/\/+$/, '')}${url.search}`, 301);
  }
  const parts = [].concat(ctx.params.path || []).filter(Boolean);
  if (!parts.length) return renderListing(ctx, { kind: 'category', cat: 'stations' });
  const landing = parts.length === 1 && landingBySlug(parts[0]);
  if (!landing) return ctx.next();
  return renderListing(ctx, { kind: 'landing', cat: 'stations', landing });
}
export const onRequestHead = onRequestGet;
