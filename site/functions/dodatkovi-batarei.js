import { renderListing } from '../lib/seo.js';

// /dodatkovi-batarei — сторінка категорії
export const onRequestGet = (ctx) => renderListing(ctx, { kind: 'category', cat: 'batteries' });
export const onRequestHead = onRequestGet;
