import {
  MODEL,
  FALLBACK,
  sanitizeInput,
  rateLimit,
  buildSystemPrompt,
  groqFetch,
  needsSearch,
  searchWeb,
  searchWiki,
  buildSearchContext,
  describeImage,
} from './_shared.js';

// Один эндпоинт на всё: обычный ответ, режим размышления, домашка, поиск и картинки.
// Ответ идёт потоком SSE. События (по одному JSON в строке "data:"):
//   {status:"search"|"vision"}  — что сейчас делает Медвед
//   {sources:[{title,url}]}      — найденные источники
//   {thinking:"..."}             — кусочек рассуждений (только в режиме 🧠)
//   {chunk:"..."}                — кусочек ответа
//   {truncated:true}             — ответ обрезан по длине
//   {error:"..."}                — ошибка
//   [DONE]                       — конец

async function run(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Метод не поддерживается' });
  if (!rateLimit(req)) return res.status(429).json({ error: 'Слишком много запросов. Подожди минутку 🐻' });
  if (!process.env.GROQ_API_KEY) return res.status(500).json({ error: 'На сервере не задана переменная GROQ_API_KEY' });

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch (e) {
      body = {};
    }
  }
  const inp = sanitizeInput(body);
  if (!inp.message && !inp.image) return res.status(400).json({ error: 'Пустое сообщение' });

  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');

  const ac = new AbortController();
  let finished = false;
  res.on('close', () => {
    if (!finished) ac.abort(); // пользователь нажал «стоп» — не тратим токены
  });
  const send = (obj) => {
    if (!res.writableEnded && !ac.signal.aborted) res.write('data: ' + JSON.stringify(obj) + '\n\n');
  };
  const end = () => {
    finished = true;
    if (!res.writableEnded) {
      res.write('data: [DONE]\n\n');
      res.end();
    }
  };

  try {
    /* 1. Собираем содержимое последнего сообщения */
    let content = inp.message;
    if (inp.image) {
      send({ status: 'vision' });
      const v = await describeImage(inp.image, inp.message);
      if (!v) {
        send({ error: 'Не получилось рассмотреть картинку 😢 Попробуй другую или повтори позже.' });
        return end();
      }
      content = `Пользователь прислал картинку. Её подробное описание (текст с картинки передан дословно):\n"""\n${v}\n"""\nОтветь на сообщение пользователя в своём характере. Сообщение: "${inp.message || 'Что на картинке?'}"`;
    } else if (!inp.hw && (await needsSearch(inp.message, inp.search))) {
      send({ status: 'search' });
      const [web, wiki] = await Promise.all([searchWeb(inp.message), searchWiki(inp.message)]);
      const found = wiki.concat(web);
      if (found.length) {
        send({ sources: found.map((s) => ({ title: s.title, url: s.url })) });
        content = buildSearchContext(wiki, web, inp.message);
      }
    }

    const messages = [{ role: 'system', content: buildSystemPrompt(inp) }, ...inp.history, { role: 'user', content }];

    /* 2. Открываем поток у Groq: большая модель, при сбое — быстрая */
    const extras = { stream: true, temperature: 0.7, max_completion_tokens: inp.think ? 4000 : 2000, reasoning_effort: inp.think ? 'medium' : 'low', include_reasoning: inp.think };
    async function open(model) {
      let r = await groqFetch(model, messages, extras, ac.signal);
      if (r.status === 400) {
        // На случай, если модель не знает необязательных параметров
        const { reasoning_effort, include_reasoning, ...plain } = extras;
        r = await groqFetch(model, messages, plain, ac.signal);
      }
      if (!r.ok || !r.body) throw new Error('upstream ' + r.status);
      return r;
    }
    let upstream;
    try {
      upstream = await open(MODEL);
    } catch (e) {
      if (ac.signal.aborted) return end();
      upstream = await open(FALLBACK);
    }

    /* 3. Пересылаем поток клиенту */
    const reader = upstream.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    let gotContent = false;
    let finish = null;

    const handleLine = (line) => {
      const t = line.trim();
      if (!t.startsWith('data:')) return;
      const payload = t.slice(5).trim();
      if (!payload || payload === '[DONE]') return;
      let j;
      try {
        j = JSON.parse(payload);
      } catch (e) {
        return;
      }
      if (j.error) throw new Error(j.error.message || 'upstream error');
      const c = j.choices && j.choices[0];
      if (!c) return;
      if (c.finish_reason) finish = c.finish_reason;
      const d = c.delta || {};
      const th = d.reasoning || d.reasoning_content;
      if (inp.think && th) send({ thinking: th });
      if (d.content) {
        gotContent = true;
        send({ chunk: d.content });
      }
    };

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop();
      lines.forEach(handleLine);
    }
    if (buf) handleLine(buf);

    if (!gotContent) send({ error: 'Медвед задумался и не смог ответить 😢 Попробуй ещё раз.' });
    else if (finish === 'length') send({ truncated: true });
  } catch (e) {
    if (!ac.signal.aborted) send({ error: 'Ой, лапка! Не смог связаться с нейросетью 😢' });
  }
  end();
}

// Внешняя обёртка: любое неожиданное падение превращается в понятный JSON, а подробности попадают в логи Vercel.
export default async function handler(req, res) {
  try {
    await run(req, res);
  } catch (e) {
    console.error('[stream] необработанная ошибка:', (e && e.stack) || e);
    const msg = 'Внутренняя ошибка сервера: ' + String((e && e.message) || e).slice(0, 160);
    try {
      if (!res.headersSent) res.status(500).json({ error: msg });
      else if (!res.writableEnded) {
        res.write('data: ' + JSON.stringify({ error: msg }) + '\n\ndata: [DONE]\n\n');
        res.end();
      }
    } catch (_) {
      /* ответ уже закрыт */
    }
  }
}
