import { renderInfo } from '../lib/seo.js';

export const onRequestGet = (ctx) => renderInfo(ctx, 'harantiia-i-povernennia');
export const onRequestHead = onRequestGet;
