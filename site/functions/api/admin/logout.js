import { json, adminCookie } from '../../../lib/core.js';

export const onRequestPost = ({ request }) => json({ ok: true }, 200, { 'set-cookie': adminCookie('', request, 0) });
