import { isIP } from 'node:net';

export const MAX_BODY = 4_350_000;
const buckets = new Map();
const active = new Map();
let totalActive = 0;

function header(req, key) {
  const v = req.headers?.[key];
  return typeof v === 'string' ? v : '';
}
export function clientKey(req) {
  // Prefer the deployment platform's forwarding header, never the first
  // arbitrary element of X-Forwarded-For. Outside Vercel use socket peer.
  const forwarded = process.env.VERCEL ? header(req, 'x-vercel-forwarded-for').trim() : '';
  const peer = req.socket?.remoteAddress || '';
  return isIP(forwarded) ? forwarded : isIP(peer) ? peer : 'unknown';
}
export function sameOrigin(req) {
  const origin = header(req, 'origin');
  if (header(req, 'sec-fetch-site') === 'cross-site') return false;
  if (!origin) return true; // non-browser clients; not authentication
  try {
    const parsed = new URL(origin);
    const host = header(req, 'host').toLowerCase();
    return ['http:', 'https:'].includes(parsed.protocol) && parsed.host.toLowerCase() === host;
  } catch { return false; }
}
export function readBody(req) {
  const ct = header(req, 'content-type').toLowerCase();
  if (!/^application\/json(?:\s*;|$)/.test(ct)) throw Object.assign(new Error('Ожидается JSON'), { status: 415 });
  const length = Number(header(req, 'content-length'));
  if (length > MAX_BODY) throw Object.assign(new Error('Слишком большой запрос'), { status: 413 });
  let body = req.body;
  try {
    if (typeof body === 'string') {
      if (Buffer.byteLength(body) > MAX_BODY) throw Object.assign(new Error('Слишком большой запрос'), { status: 413 });
      body = JSON.parse(body);
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('invalid');
    if (Buffer.byteLength(JSON.stringify(body)) > MAX_BODY) throw Object.assign(new Error('Слишком большой запрос'), { status: 413 });
    return body;
  } catch (e) {
    if (e.status) throw e;
    throw Object.assign(new Error('Некорректный JSON'), { status: 400 });
  }
}
export function reserve(req, kind, { max = 20, concurrent = 2, now = Date.now() } = {}) {
  const ip = clientKey(req);
  const key = kind + ':' + ip;
  if (buckets.size > 4000) {
    for (const [k, v] of buckets) if (now - v.start >= 60_000) buckets.delete(k);
    if (buckets.size > 4000 && !buckets.has(key)) return null;
  }
  let entry = buckets.get(key);
  if (!entry || now - entry.start >= 60_000) entry = { start: now, count: 0 };
  if (entry.count >= max || (active.get(key) || 0) >= concurrent || totalActive >= 24) return null;
  entry.count++; buckets.set(key, entry);
  active.set(key, (active.get(key) || 0) + 1); totalActive++;
  let released = false;
  return () => {
    if (released) return; released = true;
    const n = (active.get(key) || 1) - 1;
    if (n) active.set(key, n); else active.delete(key);
    totalActive--;
  };
}
export function reject(req, res, kind, options) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); res.status(405).json({error:'Метод не поддерживается'}); return null; }
  if (!sameOrigin(req)) { res.status(403).json({error:'Запрос с другого сайта запрещён'}); return null; }
  let body;
  try { body = readBody(req); } catch (e) { res.status(e.status || 400).json({error:e.message}); return null; }
  const release = reserve(req, kind, options);
  if (!release) { res.setHeader('Retry-After','60'); res.status(429).json({error:'Слишком много запросов. Подожди немного 🐻'}); return null; }
  return {body, release};
}
export function budget(ms, parent) {
  const timer = AbortSignal.timeout(Math.max(1, Math.floor(ms)));
  return parent ? AbortSignal.any([parent, timer]) : timer;
}
