// Automated test plan for the Extreme Sports prototype. Usage: node run_tests.js <label> <baseUrl>
const { chromium, request } = require('playwright');
const fs = require('fs'); const path = require('path');
const label = process.argv[2] || 'run'; const BASE = process.argv[3] || 'http://localhost:3100';
const DATA = require('path').join(__dirname, '..', 'data');
const PAGES = ['index.html','shop.html','boards.html','product.html?id=full-face-helmet','basket.html','account.html','contact.html','about.html','delivery.html','privacy.html'];
const results = [];
function rec(id, cat, desc, expected, actual, pass) { results.push({ id, cat, desc, expected, actual: String(actual), pass: !!pass }); }

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 800 } });
  const api = await request.newContext({ baseURL: BASE });

  // ---- T01 page loads + structure
  const consoleErrors = {}; const imgReport = {}; const pageInfo = {};
  for (const p of PAGES) {
    const page = await ctx.newPage(); consoleErrors[p] = [];
    page.on('console', m => { if (m.type() === 'error') consoleErrors[p].push(m.text()); });
    page.on('pageerror', e => consoleErrors[p].push('pageerror: ' + e.message));
    const resp = await page.goto(BASE + '/' + p, { waitUntil: 'networkidle' });
    const info = await page.evaluate(() => ({
      title: document.title, h1: document.querySelectorAll('h1').length, lang: document.documentElement.lang,
      nav: !!document.querySelector('nav[aria-label="Main"]'), main: !!document.querySelector('main'),
      imgs: Array.from(document.images).map(i => ({ src: i.getAttribute('src'), ok: i.complete && i.naturalWidth > 0, alt: i.getAttribute('alt') })),
      unlabelled: Array.from(document.querySelectorAll('input:not([type=hidden]):not([tabindex="-1"]),select,textarea')).filter(e => !(e.labels && e.labels.length) && !e.getAttribute('aria-label')).length,
      overflow: document.documentElement.scrollWidth > window.innerWidth + 1
    }));
    pageInfo[p] = { status: resp.status(), ...info }; await page.close();
  }
  for (const p of PAGES) { const i = pageInfo[p];
    rec('T01-' + p.split('.')[0].split('?')[0], 'Functional', `Page ${p} loads with title, one h1, lang, nav and main landmark`, 'HTTP 200; title; exactly 1 h1; lang set; nav; main',
      `status ${i.status}; title ${i.title ? 'yes' : 'no'}; h1 x${i.h1}; lang ${i.lang || 'none'}; nav ${i.nav}; main ${i.main}`, i.status === 200 && i.title && i.h1 === 1 && i.lang && i.nav && i.main);
  }
  // ---- T02 images
  for (const p of PAGES) { const i = pageInfo[p]; const bad = i.imgs.filter(x => !x.ok); const noalt = i.imgs.filter(x => x.alt === null);
    rec('T02-' + p.split('.')[0].split('?')[0], 'Images', `All images on ${p} load and have an alt attribute`, 'every <img> complete with naturalWidth>0 and alt present', `${i.imgs.length} images; ${bad.length} broken${bad.length ? ' (' + bad.map(b => b.src).join(', ') + ')' : ''}; ${noalt.length} missing alt`, bad.length === 0 && noalt.length === 0); }
  // ---- T03 links (crawl)
  const hrefs = new Set();
  for (const p of PAGES) { const page = await ctx.newPage(); await page.goto(BASE + '/' + p, { waitUntil: 'networkidle' });
    (await page.evaluate(() => Array.from(document.querySelectorAll('a[href]')).map(a => a.getAttribute('href')))).forEach(h => hrefs.add(h)); await page.close(); }
  // include product links from listing pages (rendered by JS)
  const broken = [];
  for (const h of hrefs) { if (/^(https?:|mailto:|#)/.test(h)) continue; const r = await api.get('/' + h.replace(/^\//, '')); if (r.status() !== 200) broken.push(h + ' -> ' + r.status()); }
  rec('T03', 'Links', 'Every internal link found on all pages returns HTTP 200', 'no broken internal links', `${hrefs.size} unique hrefs checked; ${broken.length} broken${broken.length ? ': ' + broken.join('; ') : ''}`, broken.length === 0);
  // product links
  const prodBroken = []; const prodIds = await (async () => { const pg = await ctx.newPage(); await pg.goto(BASE + '/shop.html'); const ids = await pg.evaluate(() => window.PRODUCTS.map(p => p.id)); await pg.close(); return ids; })();
  for (const id of prodIds) { const pg = await ctx.newPage(); await pg.goto(BASE + '/product.html?id=' + id, { waitUntil: 'networkidle' }); const ok = await pg.evaluate(() => { const h = document.querySelector('#product-detail h1'); const im = document.querySelector('#product-detail img'); return !!h && h.textContent.length > 2 && im && im.complete && im.naturalWidth > 0; }); if (!ok) prodBroken.push(id); await pg.close(); }
  rec('T03b', 'Links', 'All 13 product detail pages render name and image', '13/13 render', `${prodIds.length - prodBroken.length}/${prodIds.length} render${prodBroken.length ? ' (fail: ' + prodBroken.join(', ') + ')' : ''}`, prodBroken.length === 0 && prodIds.length === 13);
  // ---- T04 console errors / CSP violations
  for (const p of PAGES) rec('T04-' + p.split('.')[0].split('?')[0], 'Functional', `No console errors or CSP violations on ${p}`, '0 errors', `${consoleErrors[p].length} errors${consoleErrors[p].length ? ': ' + consoleErrors[p][0].slice(0, 120) : ''}`, consoleErrors[p].length === 0);
  // ---- T05 shop filter/search/sort
  { const pg = await ctx.newPage(); await pg.goto(BASE + '/shop.html', { waitUntil: 'networkidle' });
    const all = await pg.locator('#product-grid .card').count(); await pg.click('[data-filter="protection"]'); const prot = await pg.locator('#product-grid .card').count();
    await pg.fill('#search', 'helmet'); const s = await pg.locator('#product-grid .card').count(); await pg.fill('#search', ''); await pg.selectOption('#sort', 'low');
    const prices = await pg.$$eval('#product-grid .price', els => els.map(e => parseFloat(e.textContent.replace('£', '')))); const sorted = prices.every((v, i) => i === 0 || prices[i - 1] <= v);
    rec('T05', 'Functional', 'Shop filter, search and price sort work', '8 items; protection filter 4; search "helmet" 1; ascending sort', `all ${all}; protection ${prot}; helmet ${s}; sorted ${sorted}`, all === 8 && prot === 4 && s === 1 && sorted); await pg.close(); }
  // ---- T06 basket
  { const pg = await ctx.newPage(); await pg.goto(BASE + '/product.html?id=gloves', { waitUntil: 'networkidle' }); await pg.fill('#qty', '2'); await pg.click('text=Add to basket');
    await pg.goto(BASE + '/product.html?id=goggles', { waitUntil: 'networkidle' }); await pg.click('text=Add to basket');
    await pg.goto(BASE + '/basket.html', { waitUntil: 'networkidle' }); const total = await pg.textContent('#basket-total'); const badge = await pg.textContent('#basket-count');
    rec('T06a', 'Functional', 'Basket totals: 2 x gloves 54.99 + 1 x goggles 89.99', '£199.97, badge 3', `${total}; badge ${badge}`, total === '£199.97' && badge === '3');
    await pg.evaluate(() => localStorage.setItem('xs_basket', JSON.stringify([{ id: 'gloves', qty: 1, price: 0.01 }, { id: 'nope', qty: 1 }, { id: 'goggles', qty: 999 }]))); await pg.reload({ waitUntil: 'networkidle' });
    const t2 = await pg.textContent('#basket-total'); rec('T06b', 'Security', 'Tampered localStorage (price 0.01, unknown id, qty 999) is ignored; price comes from catalogue', '£54.99', t2, t2 === '£54.99');
    await pg.click('text=Remove'); const emptyVisible = await pg.isVisible('#basket-empty'); rec('T06c', 'Functional', 'Removing the last item shows empty message', 'empty message visible', emptyVisible, emptyVisible); await pg.close(); }
  // ---- T07 contact form
  { const pg = await ctx.newPage(); await pg.goto(BASE + '/contact.html', { waitUntil: 'networkidle' }); await pg.click('button[type=submit]');
    const errs = await pg.$$eval('.error', e => e.filter(x => x.textContent).length); rec('T07a', 'Functional', 'Empty contact form shows validation errors and does not submit', '5 error messages', errs + ' error messages', errs === 5);
    await pg.fill('#c-name', 'Test User'); await pg.fill('#c-email', 'test@example.com'); await pg.selectOption('#c-subject', 'product'); await pg.fill('#c-message', 'Does the helmet come in size XL?'); await pg.check('input[name=consent]'); await pg.click('button[type=submit]');
    await pg.waitForFunction(() => document.getElementById('contact-status').textContent.length > 0); const st = await pg.textContent('#contact-status'); rec('T07b', 'Functional', 'Valid contact form submits and shows confirmation', 'confirmation text', st.slice(0, 40), /Thank you/.test(st)); await pg.close(); }
  // ---- T08 responsive overflow + mobile menu
  { const mobile = await browser.newContext({ viewport: { width: 375, height: 700 } }); const bad = [];
    for (const p of PAGES) { const pg = await mobile.newPage(); await pg.goto(BASE + '/' + p, { waitUntil: 'networkidle' }); if (await pg.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) bad.push(p); await pg.close(); }
    rec('T08a', 'Usability', 'No horizontal scrolling at 375 px width on any page', '0 pages overflow', `${bad.length} overflow${bad.length ? ': ' + bad.join(', ') : ''}`, bad.length === 0);
    const pg = await mobile.newPage(); await pg.goto(BASE + '/index.html', { waitUntil: 'networkidle' }); const vis0 = await pg.isVisible('#site-nav a'); await pg.click('#menu-toggle'); const vis1 = await pg.isVisible('#site-nav a');
    rec('T08b', 'Usability', 'Mobile menu is hidden by default and opens with the Menu button', 'hidden then visible', `before ${vis0}; after ${vis1}`, !vis0 && vis1); await pg.close(); await mobile.close(); }
  // ---- Security tests
  const sec = await api.get('/index.html'); const h = sec.headers();
  for (const [n, k] of [['Content-Security-Policy', 'content-security-policy'], ['X-Content-Type-Options', 'x-content-type-options'], ['X-Frame-Options', 'x-frame-options'], ['Referrer-Policy', 'referrer-policy'], ['Permissions-Policy', 'permissions-policy']])
    rec('S01-' + n, 'Security', `Response header ${n} is present`, 'present', h[k] ? h[k].slice(0, 50) : 'missing', !!h[k]);
  rec('S01b', 'Security', 'Server does not disclose software/version (no Server or X-Powered-By header)', 'absent', `server=${h['server'] || 'none'}; x-powered-by=${h['x-powered-by'] || 'none'}`, !h['server'] && !h['x-powered-by']);
  // XSS
  { const pg = await ctx.newPage(); let dialog = false; pg.on('dialog', d => { dialog = true; d.dismiss(); });
    const payload = '<img src=x onerror=alert(1)>';
    await pg.goto(BASE + '/shop.html?q=' + encodeURIComponent(payload), { waitUntil: 'networkidle' }); const injected1 = await pg.evaluate(() => !!document.querySelector('img[src="x"]'));
    await pg.goto(BASE + '/product.html?id=' + encodeURIComponent('"><script>alert(2)</script>'), { waitUntil: 'networkidle' }); const injected2 = await pg.evaluate(() => !!document.querySelector('#product-detail script'));
    await pg.goto(BASE + '/product.html?id=' + encodeURIComponent('<img src=x onerror=alert(3)>'), { waitUntil: 'networkidle' }); const injected3 = await pg.evaluate(() => !!document.querySelector('img[src="x"]'));
    rec('S02', 'Security', 'Reflected XSS payloads in ?q= and ?id= are not executed or inserted as HTML', 'no dialog, no injected nodes', `dialog ${dialog}; injected ${injected1 || injected2 || injected3}`, !dialog && !injected1 && !injected2 && !injected3); await pg.close(); }
  // CSRF flow helpers
  async function tokenCtx() { const c = await request.newContext({ baseURL: BASE }); const r = await c.get('/api/csrf'); const t = (await r.json()).token; return { c, t }; }
  { const { c, t } = await tokenCtx(); const good = { name: 'A B', email: 'a@b.co', subject: 'other', message: '0123456789 hello', consent: true };
    let r = await c.post('/api/contact', { data: good }); rec('S03a', 'Security', 'POST without CSRF token is rejected', '403', r.status(), r.status() === 403);
    r = await c.post('/api/contact', { data: good, headers: { 'X-CSRF-Token': 'wrong' } }); rec('S03b', 'Security', 'POST with wrong CSRF token is rejected', '403', r.status(), r.status() === 403);
    r = await c.post('/api/contact', { data: good, headers: { 'X-CSRF-Token': t, Origin: 'https://evil.example' } }); rec('S03c', 'Security', 'POST from foreign Origin is rejected', '403', r.status(), r.status() === 403);
    { let st; try { r = await c.post('/api/contact', { data: '{"a":"' + 'x'.repeat(20000) + '"}', headers: { 'X-CSRF-Token': t, 'Content-Type': 'application/json' } }); st = r.status(); } catch (e) { st = 'connection reset (no HTTP response)'; } rec('S04', 'Security', 'Oversized request body (20 KB) is rejected with a clean error', '413', st, st === 413); }
    r = await c.post('/api/contact', { data: { ...good, name: '<script>alert(1)</script>', email: 'not-an-email' }, headers: { 'X-CSRF-Token': t } }); rec('S05a', 'Security', 'Invalid email is rejected by server-side validation', '422', r.status(), r.status() === 422);
    r = await c.post('/api/contact', { data: { ...good, subject: "x'; DROP TABLE users;--" }, headers: { 'X-CSRF-Token': t } }); rec('S05b', 'Security', 'Subject outside the whitelist (SQL-injection style string) is rejected', '422', r.status(), r.status() === 422);
    r = await c.post('/api/contact', { data: good, headers: { 'X-CSRF-Token': t, 'Content-Type': 'text/plain' } }); rec('S05c', 'Security', 'Non-JSON content type is rejected', '415', r.status(), r.status() === 415);
    r = await c.post('/api/register', { data: { email: 'weak@example.com', password: 'short' }, headers: { 'X-CSRF-Token': t } }); rec('S06a', 'Security', 'Weak password (5 chars) is rejected', '422', r.status(), r.status() === 422);
    await c.dispose(); }
  // Traversal / file exposure
  for (const [id, u] of [['S07a', '/../server.js'], ['S07b', '/%2e%2e/server.js'], ['S07c', '/..%2fdata/users.json'], ['S07d', '/data/users.json'], ['S07e', '/.env'], ['S07f', '/js/../../package.json']]) {
    const r = await api.get(u, { maxRedirects: 0 }); const body = await r.text(); const leaked = /createServer|scrypt|"name": "extreme-sports/.test(body);
    rec(id, 'Security', `Path ${u} does not expose source or data files`, '403/404 and no source in body', `${r.status()}; leaked ${leaked}`, [403, 404].includes(r.status()) && !leaked); }
  { const r = await api.fetch('/index.html', { method: 'PUT', data: 'x' }); rec('S08a', 'Security', 'PUT on a static page is refused', '405', r.status(), r.status() === 405);
    const r2 = await api.fetch('/index.html', { method: 'DELETE' }); rec('S08b', 'Security', 'DELETE on a static page is refused', '405', r2.status(), r2.status() === 405); }
  // Auth + password storage + cookie flags
  { const { c, t } = await tokenCtx(); const email = 'rider@example.com', pw = 'correct horse battery staple';
    let r = await c.post('/api/register', { data: { email, password: pw }, headers: { 'X-CSRF-Token': t } }); rec('S09a', 'Security', 'Register with a 15+ character passphrase succeeds', '201', r.status(), r.status() === 201);
    r = await c.post('/api/register', { data: { email, password: pw }, headers: { 'X-CSRF-Token': t } }); const body2 = await r.json(); rec('S09b', 'Security', 'Registering an existing email gives the same response (no account enumeration)', '201 same message', r.status(), r.status() === 201 && /not already registered/.test(body2.message));
    const users = JSON.parse(fs.readFileSync(path.join(DATA, 'users.json'), 'utf8')); const u = users[0];
    rec('S10', 'Security', 'Stored password is a salted scrypt hash, not plaintext; one record for duplicate registration', 'no plaintext; scrypt; 32-hex salt; 1 record', `plaintext present ${JSON.stringify(users).includes(pw)}; alg ${u.alg}; salt ${u.salt.length} hex; records ${users.length}`, !JSON.stringify(users).includes(pw) && u.alg === 'scrypt' && u.salt.length === 32 && users.length === 1);
    r = await c.post('/api/login', { data: { email, password: pw }, headers: { 'X-CSRF-Token': t } }); const sc = (r.headersArray().filter(x => x.name.toLowerCase() === 'set-cookie').map(x => x.value).join(' | '));
    rec('S11', 'Security', 'Session cookie is HttpOnly and SameSite=Strict', 'both flags present', sc.replace(/sid=[0-9a-f]+/, 'sid=***'), r.status() === 200 && /HttpOnly/.test(sc) && /SameSite=Strict/.test(sc));
    const me = await (await c.get('/api/me')).json(); rec('S12', 'Security', 'Session is recognised after login and ended by logout', 'loggedIn true then false', 'before logout ' + me.loggedIn, me.loggedIn === true);
    await c.post('/api/logout', { data: {}, headers: { 'X-CSRF-Token': t } }); const me2 = await (await c.get('/api/me')).json(); results[results.length - 1].actual += '; after logout ' + me2.loggedIn; results[results.length - 1].pass = results[results.length - 1].pass && me2.loggedIn === false;
    r = await c.post('/api/login', { data: { email: "' OR '1'='1' --", password: "' OR '1'='1" }, headers: { 'X-CSRF-Token': t } }); rec('S13', 'Security', "SQL-injection string in login returns generic 401 (no error detail)", '401 "Invalid email or password."', r.status() + ' ' + (await r.json()).error, r.status() === 401);
    let last; for (let i = 0; i < 6; i++) { last = await c.post('/api/login', { data: { email, password: 'wrong-password-' + i }, headers: { 'X-CSRF-Token': t } }); }
    rec('S14', 'Security', 'Brute-force protection: 6th failed login within 15 minutes is rate limited', '429', last.status(), last.status() === 429);
    const goodAfter = await c.post('/api/login', { data: { email, password: pw }, headers: { 'X-CSRF-Token': t } }); rec('S14b', 'Security', 'Account/IP stays locked out even with the correct password during lock-out window', '429', goodAfter.status(), goodAfter.status() === 429);
    const log = fs.existsSync(path.join(DATA, 'security.log')) ? fs.readFileSync(path.join(DATA, 'security.log'), 'utf8') : '';
    rec('S15', 'Security', 'Security events (CSRF rejection, failed logins, rate limiting) are logged without passwords', 'log has csrf_rejected, login_failed, rate_limited; no password text', `csrf ${/csrf_rejected/.test(log)}; failed ${/login_failed/.test(log)}; rate ${/rate_limited/.test(log)}; pw leaked ${/correct horse|wrong-password/.test(log)}`, /csrf_rejected/.test(log) && /login_failed/.test(log) && /rate_limited/.test(log) && !/correct horse|wrong-password/.test(log));
    await c.dispose(); }
  // contact rate limit
  { const { c, t } = await tokenCtx(); let st = []; for (let i = 0; i < 7; i++) { const r = await c.post('/api/contact', { data: { name: 'Rate Test', email: 'r@example.com', subject: 'other', message: 'rate limit test message ' + i, consent: true }, headers: { 'X-CSRF-Token': t } }); st.push(r.status()); }
    rec('S16', 'Security', 'Contact form is rate limited (max 5 per 10 minutes per IP)', 'statuses end with 429', st.join(','), st[st.length - 1] === 429 && st.filter(x => x === 429).length >= 1); await c.dispose(); }
  // stored message not interpreted as HTML anywhere: verify no page renders messages
  // lighthouse-style budgets
  { const sizes = {}; for (const p of PAGES) { const pg = await ctx.newPage(); let bytes = 0; pg.on('response', async r => { try { const b = await r.body(); bytes += b.length; } catch (e) {} }); await pg.goto(BASE + '/' + p, { waitUntil: 'networkidle' }); await pg.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await pg.waitForTimeout(300); sizes[p] = bytes; await pg.close(); }
    const max = Math.max(...Object.values(sizes)); rec('T09', 'Performance', 'Each page transfers under 500 KB (images + code)', 'all < 512000 bytes', `max ${(max / 1024).toFixed(1)} KB`, max < 512000); fs.writeFileSync(`./tests/${label}_pagesizes.json`, JSON.stringify(sizes, null, 2)); }
  // keyboard / accessibility basics
  { const pg = await ctx.newPage(); await pg.goto(BASE + '/index.html', { waitUntil: 'networkidle' }); await pg.keyboard.press('Tab'); const first = await pg.evaluate(() => document.activeElement.textContent.trim()); rec('T10', 'Accessibility', 'First Tab stop on a page is the "Skip to main content" link', 'Skip to main content', first, /Skip to main content/.test(first)); await pg.close(); }
  for (const p of PAGES) { const i = pageInfo[p]; rec('T11-' + p.split('.')[0].split('?')[0], 'Accessibility', `Every form control on ${p} has an accessible label`, '0 unlabelled controls', i.unlabelled, i.unlabelled === 0); }

  fs.writeFileSync(`./tests/${label}_results.json`, JSON.stringify(results, null, 2));
  const fails = results.filter(r => !r.pass);
  console.log(`${label}: ${results.length} tests, ${results.length - fails.length} passed, ${fails.length} failed`);
  fails.forEach(f => console.log('FAIL', f.id, '|', f.desc, '| expected:', f.expected, '| actual:', f.actual));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
