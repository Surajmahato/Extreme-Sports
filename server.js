'use strict';
/**
 * Extreme Sports - prototype server (Node.js built-in modules only, no third-party dependencies).
 * Responsibilities: secure static file delivery, JSON API for contact / register / login,
 * server-side validation, CSRF protection, rate limiting, scrypt password hashing, security logging.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = parseInt(process.env.PORT || '3000', 10);
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const MESSAGES_FILE = path.join(DATA_DIR, 'messages.json');
const LOG_FILE = path.join(DATA_DIR, 'security.log');
const IS_HTTPS = process.env.HTTPS === '1';           // set behind a TLS-terminating proxy in production
const MAX_BODY = 10 * 1024;                          // 10 KB request body limit
const SESSION_MS = 30 * 60 * 1000;                   // 30 minute idle session
const SCRYPT = { N: 131072, r: 8, p: 1, keylen: 64, maxmem: 256 * 1024 * 1024 }; // OWASP (2024) minimum scrypt cost

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8'
};
const COMMON_PASSWORDS = new Set(['password1234567', '123456789012345', 'qwertyuiopasdfg', 'letmein123456789', 'iloveyou1234567', 'password123456789', 'administrator123']);

const sessions = new Map();   // sha256(token) -> { email, expires }
const csrfTokens = new Map(); // token -> expires
const hits = new Map();       // rate limiter: key -> [timestamps]

fs.mkdirSync(DATA_DIR, { recursive: true });
const readJson = (f, fallback) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return fallback; } };
const writeJson = (f, v) => fs.writeFileSync(f, JSON.stringify(v, null, 2), { mode: 0o600 });

function log(event, req, detail) {
  const line = JSON.stringify({ t: new Date().toISOString(), event, ip: clientIp(req), detail: detail || '' }) + '\n';
  fs.appendFile(LOG_FILE, line, { mode: 0o600 }, () => {});
}
function clientIp(req) { return (req.socket && req.socket.remoteAddress) || 'unknown'; }

function limited(key, max, windowMs) {
  const now = Date.now();
  const arr = (hits.get(key) || []).filter(t => now - t < windowMs);
  if (arr.length >= max) { hits.set(key, arr); return true; }
  arr.push(now); hits.set(key, arr); return false;
}
function failedCount(key, windowMs) {
  const now = Date.now();
  return (hits.get(key) || []).filter(t => now - t < windowMs).length;
}

function securityHeaders(res) {
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'");
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  if (IS_HTTPS) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
}
function sendJson(res, status, obj, extraHeaders) {
  const body = JSON.stringify(obj);
  res.writeHead(status, Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(body) }, extraHeaders || {}));
  res.end(body);
}
function parseCookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach(p => { const i = p.indexOf('='); if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); });
  return out;
}
function cookie(name, value, maxAgeSec) {
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSec}${IS_HTTPS ? '; Secure' : ''}`;
}
function readBody(req, res) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => {
      size += c.length;
      if (size > MAX_BODY) { if (!chunks.over) { chunks.over = true; reject({ status: 413, msg: 'Request too large' }); } return; }  // stop buffering, drain the rest, reply 413
      chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); }
      catch (e) { reject({ status: 400, msg: 'Invalid JSON' }); }
    });
    req.on('error', () => reject({ status: 400, msg: 'Bad request' }));
  });
}
const clean = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max) : '');
const EMAIL_RE = /^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}$/;

function csrfOk(req) {
  const origin = req.headers.origin;
  if (origin) { try { if (new URL(origin).host !== req.headers.host) return false; } catch (e) { return false; } }
  const token = req.headers['x-csrf-token'];
  const cookieTok = parseCookies(req).csrf;
  if (!token || !cookieTok) return false;
  const a = Buffer.from(String(token)), b = Buffer.from(String(cookieTok));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  return csrfTokens.has(token) && csrfTokens.get(token) > Date.now();
}
function hashPassword(pw, salt) { return crypto.scryptSync(pw, salt, SCRYPT.keylen, SCRYPT); }
const DUMMY_SALT = crypto.randomBytes(16);
const DUMMY_HASH = hashPassword('dummy-password-for-timing', DUMMY_SALT);

function currentSession(req) {
  const sid = parseCookies(req).sid;
  if (!sid) return null;
  const key = crypto.createHash('sha256').update(sid).digest('hex');
  const s = sessions.get(key);
  if (!s || s.expires < Date.now()) { sessions.delete(key); return null; }
  s.expires = Date.now() + SESSION_MS;
  return s;
}

async function api(req, res, pathname) {
  if (pathname === '/api/csrf' && req.method === 'GET') {
    const t = crypto.randomBytes(24).toString('hex');
    csrfTokens.set(t, Date.now() + 60 * 60 * 1000);
    return sendJson(res, 200, { token: t }, { 'Set-Cookie': cookie('csrf', t, 3600) });
  }
  if (pathname === '/api/me' && req.method === 'GET') {
    const s = currentSession(req);
    return sendJson(res, 200, s ? { loggedIn: true, email: s.email } : { loggedIn: false });
  }
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' }, { Allow: 'GET, POST' });

  if (!csrfOk(req)) { log('csrf_rejected', req, pathname); return sendJson(res, 403, { error: 'Request could not be verified. Refresh the page and try again.' }); }
  if (!(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) return sendJson(res, 415, { error: 'Unsupported media type' });
  let body;
  try { body = await readBody(req, res); } catch (e) { return sendJson(res, e.status || 400, { error: e.msg || 'Bad request' }, { Connection: 'close' }); }
  const ip = clientIp(req);

  if (pathname === '/api/contact') {
    if (limited('contact:' + ip, 5, 10 * 60 * 1000)) { log('rate_limited', req, 'contact'); return sendJson(res, 429, { error: 'Too many messages. Please try again later.' }); }
    if (clean(body.website, 100)) return sendJson(res, 200, { ok: true });  // honeypot: bots fill hidden field; pretend success
    const name = clean(body.name, 80), email = clean(body.email, 254), subject = clean(body.subject, 30), message = clean(body.message, 1000);
    const errors = {};
    if (name.length < 2) errors.name = 'Enter your name (2-80 characters).';
    if (!EMAIL_RE.test(email)) errors.email = 'Enter a valid email address.';
    if (!['order', 'product', 'returns', 'other'].includes(subject)) errors.subject = 'Choose a subject.';
    if (message.length < 10) errors.message = 'Message must be 10-1000 characters.';
    if (body.consent !== true) errors.consent = 'You must agree to us using your details to reply.';
    if (Object.keys(errors).length) return sendJson(res, 422, { errors });
    const all = readJson(MESSAGES_FILE, []);
    all.push({ id: crypto.randomUUID(), received: new Date().toISOString(), name, email, subject, message });
    writeJson(MESSAGES_FILE, all);
    return sendJson(res, 201, { ok: true });
  }

  if (pathname === '/api/register') {
    if (limited('register:' + ip, 10, 60 * 60 * 1000)) { log('rate_limited', req, 'register'); return sendJson(res, 429, { error: 'Too many attempts. Please try again later.' }); }
    const email = clean(body.email, 254).toLowerCase(), pw = typeof body.password === 'string' ? body.password : '';
    const errors = {};
    if (!EMAIL_RE.test(email)) errors.email = 'Enter a valid email address.';
    if (pw.length < 15 || pw.length > 128) errors.password = 'Password must be 15-128 characters (a passphrase works well).';
    else if (COMMON_PASSWORDS.has(pw.toLowerCase())) errors.password = 'That password is too common. Choose another.';
    if (Object.keys(errors).length) return sendJson(res, 422, { errors });
    const users = readJson(USERS_FILE, []);
    if (!users.some(u => u.email === email)) {
      const salt = crypto.randomBytes(16);
      users.push({ id: crypto.randomUUID(), email, salt: salt.toString('hex'), hash: hashPassword(pw, salt).toString('hex'), alg: 'scrypt', N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p, created: new Date().toISOString() });
      writeJson(USERS_FILE, users);
    }
    // Same response whether or not the email already existed (prevents account enumeration)
    return sendJson(res, 201, { ok: true, message: 'Thanks. If this email was not already registered, your account has been created. You can now log in.' });
  }

  if (pathname === '/api/login') {
    const email = clean(body.email, 254).toLowerCase(), pw = typeof body.password === 'string' ? body.password : '';
    const key = 'login:' + ip + ':' + email;
    if (failedCount(key, 15 * 60 * 1000) >= 5) { log('rate_limited', req, 'login'); return sendJson(res, 429, { error: 'Too many failed attempts. Try again in 15 minutes.' }); }
    const users = readJson(USERS_FILE, []);
    const u = users.find(x => x.email === email);
    const salt = u ? Buffer.from(u.salt, 'hex') : DUMMY_SALT;
    const expected = u ? Buffer.from(u.hash, 'hex') : DUMMY_HASH;
    const actual = pw.length <= 128 ? hashPassword(pw, salt) : DUMMY_HASH;
    const ok = u && pw.length <= 128 && crypto.timingSafeEqual(actual, expected);
    if (!ok) { limited(key, 1000, 15 * 60 * 1000); log('login_failed', req, email.slice(0, 3) + '***'); return sendJson(res, 401, { error: 'Invalid email or password.' }); }
    const sid = crypto.randomBytes(32).toString('hex');
    sessions.set(crypto.createHash('sha256').update(sid).digest('hex'), { email, expires: Date.now() + SESSION_MS });
    return sendJson(res, 200, { ok: true, email }, { 'Set-Cookie': cookie('sid', sid, SESSION_MS / 1000) });
  }

  if (pathname === '/api/logout') {
    const sid = parseCookies(req).sid;
    if (sid) sessions.delete(crypto.createHash('sha256').update(sid).digest('hex'));
    return sendJson(res, 200, { ok: true }, { 'Set-Cookie': cookie('sid', '', 0) });
  }
  return sendJson(res, 404, { error: 'Not found' });
}

function serveStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD' }); return res.end('Method not allowed'); }
  let rel;
  try { rel = decodeURIComponent(pathname); } catch (e) { res.writeHead(400); return res.end('Bad request'); }
  if (rel.includes('\0') || rel.split('/').some(seg => seg.startsWith('.'))) { res.writeHead(404); return res.end('Not found'); }
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) { log('traversal_blocked', req, pathname); res.writeHead(403); return res.end('Forbidden'); }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      const nf = path.join(PUBLIC_DIR, '404.html');
      res.writeHead(404, { 'Content-Type': MIME['.html'] });
      return fs.createReadStream(nf).on('error', () => res.end('Not found')).pipe(res);
    }
    const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
    const cache = /\.(webp|png|jpg|svg|css|js)$/.test(file) ? 'public, max-age=86400' : 'no-cache';
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': st.size, 'Cache-Control': cache });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
}

const server = http.createServer((req, res) => {
  securityHeaders(res);
  let pathname;
  try { pathname = new URL(req.url, 'http://localhost').pathname; } catch (e) { res.writeHead(400); return res.end('Bad request'); }
  if (pathname.startsWith('/api/')) {
    api(req, res, pathname).catch(err => { log('server_error', req, String(err && err.message)); sendJson(res, 500, { error: 'Something went wrong.' }); });
  } else {
    serveStatic(req, res, pathname);
  }
});
server.headersTimeout = 10000; server.requestTimeout = 15000;
if (require.main === module) server.listen(PORT, () => console.log('Extreme Sports running on http://localhost:' + PORT));
module.exports = server;
