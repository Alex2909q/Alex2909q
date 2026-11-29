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
      // Мок Gemini API (generateContent): відповідь бота для тестів AI-консультанта
      const gm = req.url.match(/^\/gemini\/v1beta\/models\/([^:]+):generateContent/);
      if (gm) {
        const payload = body ? JSON.parse(body) : {};
        calls.push({ method: 'gemini', payload, headers: req.headers, model: decodeURIComponent(gm[1]) });
        const last = (payload.contents || []).at(-1);
        const lastText = last ? last.parts.map((p) => p.text).join('') : '';
        const wantsHuman = /менеджер|людин/i.test(lastText);
        res.setHeader('content-type', 'application/json');
        return res.end(JSON.stringify({
          candidates: [{ finishReason: 'STOP', content: { role: 'model', parts: [
            { text: 'міркування', thought: true },
            { text: wantsHuman ? 'Менеджер підключиться тут найближчим часом. [[MANAGER]]' : 'Для котла раджу EcoFlow DELTA 2 — вистачить приблизно на 8 годин.' },
          ] } }],
        }));
      }
      // Мок Claude API (Messages): відповідь бота для тестів AI-консультанта
      if (req.url.startsWith('/anthropic/v1/messages')) {
        const payload = body ? JSON.parse(body) : {};
        calls.push({ method: 'anthropic', payload, headers: req.headers });
        const last = (payload.messages || []).at(-1);
        const wantsHuman = /менеджер|людин/i.test(String(last && last.content));
        res.setHeader('content-type', 'application/json');
        return res.end(JSON.stringify({
          id: 'msg_test', type: 'message', role: 'assistant', model: payload.model, stop_reason: 'end_turn', stop_sequence: null,
          content: [{ type: 'text', text: wantsHuman ? 'Менеджер підключиться тут найближчим часом. [[MANAGER]]' : 'Для котла раджу EcoFlow DELTA 2 — вистачить приблизно на 8 годин.' }],
          usage: { input_tokens: 10, output_tokens: 10 },
        }));
      }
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
