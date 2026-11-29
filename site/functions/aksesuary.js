import { renderListing } from '../lib/seo.js';

// /aksesuary — сторінка категорії
export const onRequestGet = (ctx) => renderListing(ctx, { kind: 'category', cat: 'accessories' });
export const onRequestHead = onRequestGet;
