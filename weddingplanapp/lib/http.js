// עזרים משותפים לפונקציות ה-API: קריאת גוף, תשובות JSON והתחברות בסיסמה משותפת
const crypto = require('crypto');

const COOKIE = 'wed_auth';

function send(res, status, data, headers = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(JSON.stringify(data));
}

async function readBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch { return {}; } }
    if (Buffer.isBuffer(req.body)) { try { return JSON.parse(req.body.toString('utf8')); } catch { return {}; } }
    return req.body;
  }
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { return {}; }
}

function token() {
  const pw = process.env.APP_PASSWORD || '';
  return crypto.createHmac('sha256', 'zohar-ziv-wedding:' + pw).update('ok').digest('hex');
}

function cookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function authRequired() {
  return !!process.env.APP_PASSWORD;
}

function isAuthed(req) {
  if (!authRequired()) return true;
  const t = cookies(req)[COOKIE];
  if (!t) return false;
  const a = Buffer.from(t), b = Buffer.from(token());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function authCookie(clear = false) {
  const secure = process.env.VERCEL ? '; Secure' : '';
  return clear
    ? `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`
    : `${COOKIE}=${token()}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 400}${secure}`;
}

function checkPassword(pw) {
  const expected = process.env.APP_PASSWORD || '';
  const a = Buffer.from(String(pw || '')), b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

module.exports = { send, readBody, isAuthed, authRequired, authCookie, checkPassword };
