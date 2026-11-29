// Мок Telegram Bot API для локальних тестів. Записує всі виклики; GET /__calls повертає їх.
import http from 'node:http';

export function startMockTelegram(port = 9999) {
  const calls = [];
  let nextId = 1000;
  const server = http.createServer((req, res) => {
    if (req.url === '/__calls') {
      res.setHeader('content-type', 'application/json');
      return res.end(JSON.stringify(calls));
    }
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const m = req.url.match(/^\/bot([^/]+)\/(\w+)/);
      const payload = body ? JSON.parse(body) : {};
      const method = m ? m[2] : '?';
      calls.push({ method, payload });
      res.setHeader('content-type', 'application/json');
      let result = true;
      if (method === 'sendMessage') result = { message_id: nextId++, chat: { id: payload.chat_id }, text: payload.text };
      if (method === 'getMe') result = { id: 1, is_bot: true, username: 'test_volt_bot' };
      res.end(JSON.stringify({ ok: true, result }));
    });
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve({ server, calls })));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  startMockTelegram(Number(process.env.PORT) || 9999).then(() => console.log('mock telegram on 9999'));
}
