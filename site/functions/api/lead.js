import { handler, json, readJson, str, normalizePhone, clientIp, rateLimit, tgSendToOwner, escHtml, formatUah, HttpError } from '../../lib/core.js';

const KINDS = { callback: '📞 Зворотний дзвінок', consult: '💡 Підбір станції', order: '🛒 Замовлення', quick: '⚡ Купівля в 1 клік' };

// POST /api/lead — форма зворотного зв'язку та замовлення з кошика.
// Заявка зберігається в БД і дублюється в Telegram.
export const onRequestPost = handler(async ({ request, env }) => {
  const body = await readJson(request);
  if (str(body.website)) return json({ ok: true }); // honeypot: боти заповнюють приховане поле

  const kind = KINDS[body.kind] ? body.kind : 'callback';
  const name = str(body.name, 80);
  const phone = normalizePhone(body.phone);
  const comment = str(body.comment, 1000);
  const page = str(body.page, 300);
  if (!phone) throw new HttpError('Вкажіть коректний номер телефону, наприклад 067 123 45 67');

  const ip = clientIp(request);
  await rateLimit(env, `lead:${ip}`, 6, 600);

  // Товари перераховуємо з БД, а не віримо цінам з браузера
  let items = [];
  let total = 0;
  if (Array.isArray(body.items) && body.items.length) {
    const merged = new Map();
    for (const i of body.items.slice(0, 30)) {
      const id = Number(i && i.id);
      if (!Number.isInteger(id)) continue;
      const qty = Math.max(1, Math.floor(Number(i.qty)) || 1);
      merged.set(id, Math.min(99, (merged.get(id) || 0) + qty));
    }
    const wanted = [...merged].map(([id, qty]) => ({ id, qty }));
    if (wanted.length) {
      const ph = wanted.map(() => '?').join(',');
      const { results } = await env.DB.prepare(`SELECT id, name, price, slug, in_stock FROM products WHERE visible = 1 AND id IN (${ph})`)
        .bind(...wanted.map((w) => w.id)).all();
      items = wanted.map((w) => {
        const p = results.find((r) => r.id === w.id);
        return p ? { id: p.id, name: p.name, slug: p.slug, price: p.price, qty: w.qty, in_stock: !!p.in_stock } : null;
      }).filter(Boolean);
      total = items.reduce((s, i) => s + i.price * i.qty, 0);
    }
    if (!items.length) throw new HttpError('Товари із замовлення більше не продаються. Оновіть сторінку.');
  }

  const { meta } = await env.DB.prepare(
    'INSERT INTO leads(kind, name, phone, comment, items, total, page, ip) VALUES (?,?,?,?,?,?,?,?)'
  ).bind(kind, name, phone, comment, JSON.stringify(items), total, page, ip).run();
  const leadId = meta.last_row_id;

  const origin = new URL(request.url).origin;
  const lines = [
    `<b>${KINDS[kind]} #${leadId}</b>`,
    '',
    `👤 ${escHtml(name || 'Без імені')}`,
    `📱 <a href="tel:${phone}">${phone}</a>`,
  ];
  if (items.length) {
    lines.push('', '<b>Товари:</b>');
    for (const i of items) lines.push(`• <a href="${origin}/product.html?slug=${encodeURIComponent(i.slug)}">${escHtml(i.name)}</a> × ${i.qty} — ${formatUah(i.price * i.qty)}${i.in_stock ? '' : ' ⚠️ <i>немає в наявності</i>'}`);
    lines.push(`<b>Разом: ${formatUah(total)}</b>`);
  }
  if (comment) lines.push('', `💬 ${escHtml(comment)}`);
  if (page) lines.push('', `🔗 ${escHtml(page)}`);

  const sent = await tgSendToOwner(env, lines.join('\n'));
  if (sent) await env.DB.prepare('UPDATE leads SET tg_sent = 1 WHERE id = ?').bind(leadId).run();

  return json({ ok: true, id: leadId });
});
