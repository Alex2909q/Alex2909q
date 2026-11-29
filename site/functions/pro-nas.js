import { renderInfo } from '../lib/seo.js';

export const onRequestGet = (ctx) => renderInfo(ctx, 'pro-nas');
export const onRequestHead = onRequestGet;
