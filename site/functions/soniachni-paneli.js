import { renderListing } from '../lib/seo.js';

// /soniachni-paneli — сторінка категорії
export const onRequestGet = (ctx) => renderListing(ctx, { kind: 'category', cat: 'solar' });
export const onRequestHead = onRequestGet;
