import { handler, json, readJson, str, clientIp, rateLimit, tgSendToOwner, escHtml, HttpError } from '../../lib/core.js';

// POST /api/reviews — відгук покупця. Публікується лише після схвалення в адмінці.
export const onRequestPost = handler(async ({ request, env }) => {
  const body = await readJson(request, 8 * 1024);
  if (str(body.website)) return json({ ok: true }); // honeypot
  const productId = Number(body.product_id);
  const rating = Math.round(Number(body.rating));
  const author = str(body.author, 60);
  const text = str(body.text, 2000);
  if (!Number.isInteger(productId)) throw new HttpError('Невідомий товар');
  if (!(rating >= 1 && rating <= 5)) throw new HttpError('Оберіть оцінку від 1 до 5');
  if ((text.match(/[\p{L}\p{N}]/gu) || []).length < 10) throw new HttpError('Напишіть хоча б кілька слів (від 10 букв)');
  const product = await env.DB.prepare('SELECT id, name FROM products WHERE id = ? AND visible = 1').bind(productId).first();
  if (!product) throw new HttpError('Товар не знайдено', 404);
  const ip = clientIp(request);
  await rateLimit(env, `review:${ip}`, 3, 3600);
  const { meta } = await env.DB.prepare('INSERT INTO reviews(product_id, rating, author, text, ip) VALUES (?,?,?,?,?)')
    .bind(productId, rating, author, text, ip).run();
  await tgSendToOwner(env, `⭐ <b>Новий відгук #${meta.last_row_id}</b> — ${'★'.repeat(rating)}${'☆'.repeat(5 - rating)}\n${escHtml(product.name)}\n\n👤 ${escHtml(author || 'Без імені')}\n${escHtml(text)}\n\n<i>Опублікувати чи видалити — в адмінці, вкладка «Заявки й чати».</i>`);
  return json({ ok: true });
});
