import { renderInfo } from '../lib/seo.js';

export const onRequestGet = (ctx) => renderInfo(ctx, 'dostavka-i-oplata');
export const onRequestHead = onRequestGet;
