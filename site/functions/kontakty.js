import { renderInfo } from '../lib/seo.js';

export const onRequestGet = (ctx) => renderInfo(ctx, 'kontakty');
export const onRequestHead = onRequestGet;
