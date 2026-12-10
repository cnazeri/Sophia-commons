// Signed-in smoke test (2026-11-01): the plain smoke test only visits as a guest, so it never saw that a
// stored session stopped sophia_commons_v9.js halfway (empty calendar, "Loading events..." on the home page).
// Creates a throwaway member with the service key from ../.env, signs in through a magic link, reloads (the
// stored-session path), checks the pages, then deletes the member. Skips when no service key is available.
//   node signed_in.mjs                 (serves the local folder)
//   SITE=https://sophiacommons.org node signed_in.mjs   (checks a deployed site)
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = {};
try {
  for (const l of fs.readFileSync(path.join(ROOT, '.env'), 'utf8').split('\n')) {
    const i = l.indexOf('=');
    if (i > 0 && !l.startsWith('#')) env[l.slice(0, i).trim()] = l.slice(i + 1).trim().replace(/^["']|["']$/g, '');
  }
} catch (e) { /* no .env: skipped below */ }
const SVC = process.env.SUPABASE_SERVICE_KEY || env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_KEY;
if (!SVC) { console.log('SKIP  signed-in checks (no service key)'); process.exit(0); }

const SB = 'https://bnrvgitzbpocratvszgk.supabase.co';
const H = { apikey: SVC, Authorization: 'Bearer ' + SVC, 'Content-Type': 'application/json' };
const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.xml': 'application/xml', '.txt': 'text/plain' };

let server = null, BASE = process.env.SITE;
if (!BASE) {
  server = http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let f = path.join(ROOT, p === '/' ? 'index.html' : p);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(ROOT, 'index.html');
    res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  }).listen(0);
  BASE = `http://localhost:${server.address().port}`;
}

const failures = [];
const check = (ok, msg) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); if (!ok) failures.push(msg); };
const email = `sc-smoke-${Date.now()}@example.com`;
let uid = null;
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
try {
  const u = await (await fetch(SB + '/auth/v1/admin/users', { method: 'POST', headers: H,
    body: JSON.stringify({ email, password: 'Smoke-' + Date.now() + '-x', email_confirm: true }) })).json();
  uid = u.id;
  const g = await (await fetch(SB + '/auth/v1/admin/generate_link', { method: 'POST', headers: H, body: JSON.stringify({ type: 'magiclink', email }) })).json();
  const loc = (await fetch(g.action_link || g.properties.action_link, { redirect: 'manual' })).headers.get('location') || '';
  check(loc.includes('#access_token='), 'magic link gives a session');

  for (const vp of [{ name: 'desktop', width: 1366, height: 900 }, { name: 'mobile', width: 390, height: 844 }]) {
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('dialog', d => d.dismiss());
    const go = async (p) => { await page.goto(BASE + p, { waitUntil: 'load' }); await page.waitForTimeout(3500); };
    await go('/' + loc.slice(loc.indexOf('#')));
    for (let i = 0; i < 2; i++) await go('/');   // reloads: the stored-session path that used to crash

    check(await page.locator('#user-chip').isVisible(), `${vp.name}: shows as signed in`);
    check(await page.locator('#account-link').isVisible() && await page.locator('#myevents-link').isVisible(), `${vp.name}: settings and my events links show`);
    // The home "This week" block (home2.js #h2-week): events came from Supabase and every card that should show is drawn.
    // (.listblock-body matched the Christian Community card once the home page was redesigned.)
    const homeEv = await page.evaluate(() => {
      const box = document.getElementById('h2-week'), sec = document.getElementById('h2-week-sec');
      return { loaded: (window.calEvents || []).filter(e => e.id).length, want: typeof h2WeekEvents === 'function' ? h2WeekEvents().length : -1,
        cards: box ? box.children.length : -1, shown: !!sec && !sec.hidden, text: box ? box.textContent.trim().slice(0, 30) : '' };
    });
    check(homeEv.loaded > 0 && homeEv.want >= 0 && homeEv.cards === homeEv.want && (homeEv.want === 0 || (homeEv.shown && homeEv.text && !/^Loading/.test(homeEv.text))),
      `${vp.name}: home "This week" events loaded (${homeEv.loaded} events, ${homeEv.cards} of ${homeEv.want} cards, "${homeEv.text}")`);
    check(await page.locator('#home-cc-block').isVisible(), `${vp.name}: home Christian Community card shows`);
    await go('/events');
    const cells = await page.evaluate(() => (document.getElementById('cal-grid') || { children: [] }).children.length);
    check(cells >= 28, `${vp.name}: events calendar drawn (${cells} cells)`);
    await go('/directory');
    check(await page.evaluate(() => document.querySelectorAll('#sec-directory .leaflet-marker-icon, #sec-directory .marker-cluster, #sec-directory canvas').length) > 0, `${vp.name}: directory map draws`);
    await go('/');
    check(await page.evaluate(() => { const c = document.getElementById('moon-canvas'); if (!c) return false; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 0) return true; return false; }), `${vp.name}: moon is drawn`);
    await go('/account');
    check(/Change password/.test(await page.locator('#acc-root').textContent()), `${vp.name}: account settings page works`);
    // Living profiles (2026-11-30): a member writes one, it waits for review, and the public cannot see it yet
    await go('/memorial');
    await page.click('#lp-cta-box .lp-primary');
    await page.fill('#lp-name', 'Smoke Test Member');
    await page.fill('#lp-bio', 'A throwaway profile written by the signed-in smoke test.');
    await page.setInputFiles('#lp-photo-file', { name: 'me.png', mimeType: 'image/png',
      buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') });
    await page.check('#lp-consent');
    await page.click('#lp-form button[type=submit]');
    await page.waitForTimeout(4000);
    const mine = await (await fetch(SB + '/rest/v1/member_profiles?select=status,full_name,photo_url&user_id=eq.' + uid, { headers: H })).json();
    check(mine.length === 1 && mine[0].status === 'pending', `${vp.name}: own living profile saved as pending (${JSON.stringify(mine.map(m => m.status))})`);
    const photo = (mine[0] || {}).photo_url || '';
    check(photo.includes('/post-images/' + uid + '/profile-') && (await fetch(photo)).ok, `${vp.name}: profile photo uploaded to the member's own folder`);
    if (photo) await fetch(SB + '/storage/v1/object/post-images/' + photo.split('/post-images/')[1], { method: 'DELETE', headers: H });
    check(/waiting for review/.test(await page.locator('#lp-cta-box').textContent()), `${vp.name}: profile page says it is waiting for review`);
    check(!(await page.locator('#living-profiles .living-card').filter({ hasText: 'Smoke Test Member' }).count()), `${vp.name}: pending profile is not shown publicly`);
    await fetch(SB + '/rest/v1/member_profiles?user_id=eq.' + uid, { method: 'DELETE', headers: H });
    // Submit a Listing (2026-11-30): members only; saved with the account and its email, no email box
    await go('/');
    await page.evaluate(() => showSubmitForm());
    check(await page.locator('#submit-overlay').isVisible() && !(await page.locator('#sl-email').count()), `${vp.name}: listing form opens for a member, without an email box`);
    await page.fill('#sl-name', 'Smoke Test Listing ' + vp.name);
    await page.selectOption('#sl-cat', { index: 2 });
    await page.setInputFiles('#sl-img', { name: 'logo.png', mimeType: 'image/png',
      buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') });
    await page.click('#submit-box .btn-primary');
    await page.waitForTimeout(4000);
    const lp = await (await fetch(SB + '/rest/v1/listings_pending?select=id,contact_email,photo_url,source&submitted_by=eq.' + uid, { headers: H })).json();
    check(lp.length === 1 && lp[0].contact_email === email && lp[0].source === 'web' && (lp[0].photo_url || '').includes('/post-images/' + uid + '/listing-'),
      `${vp.name}: listing saved with the member's account, email and picture`);
    for (const x of lp) if (x.photo_url) await fetch(SB + '/storage/v1/object/post-images/' + x.photo_url.split('/post-images/')[1], { method: 'DELETE', headers: H });
    await fetch(SB + '/rest/v1/listings_pending?submitted_by=eq.' + uid, { method: 'DELETE', headers: H });
    // Board post with a picture (2026-11-30): uploaded to the member's own folder, shown on the post and in the list
    await go('/chat');
    await page.evaluate(() => boardNew());
    await page.fill('#bd-title', 'Smoke test picture post');
    await page.fill('#bd-body', 'A throwaway post written by the signed-in smoke test.');
    await page.setInputFiles('#bd-img', { name: 'pic.png', mimeType: 'image/png',
      buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') });
    check(await page.locator('#bd-img-prev img').count() === 1, `${vp.name}: board form previews the chosen picture`);
    await page.click('#bd-post-btn');
    await page.waitForTimeout(4000);
    const bp = await (await fetch(SB + '/rest/v1/board_posts?select=id,image_url&user_id=eq.' + uid, { headers: H })).json();
    const pic = (bp[0] || {}).image_url || '';
    check(bp.length === 1 && pic.includes('/post-images/' + uid + '/board-') && (await fetch(pic)).ok, `${vp.name}: board picture uploaded to the member's own folder`);
    check(await page.locator('.bd-post .bd-post-pic img').count() === 1, `${vp.name}: board post shows its picture`);
    const foreign = await page.evaluate(async () => (await _sb.from('board_posts').insert({ topic: 'general', title: 'Smoke foreign picture', body: 'x',
      image_url: 'https://bnrvgitzbpocratvszgk.supabase.co/storage/v1/object/public/post-images/00000000-0000-0000-0000-000000000000/x.jpg' })).error ? 'refused' : 'saved');
    check(foreign === 'refused', `${vp.name}: a picture from someone else's folder is refused (${foreign})`);
    if (pic) await fetch(SB + '/storage/v1/object/post-images/' + pic.split('/post-images/')[1], { method: 'DELETE', headers: H });
    await fetch(SB + '/rest/v1/board_posts?user_id=eq.' + uid, { method: 'DELETE', headers: H });
    check(errors.length === 0, `${vp.name}: no JavaScript errors while signed in${errors.length ? ' (' + errors.slice(0, 2).join(' | ') + ')' : ''}`);
    await ctx.close();
  }
} finally {
  if (uid) await fetch(SB + '/rest/v1/member_profiles?user_id=eq.' + uid, { method: 'DELETE', headers: H });
  if (uid) await fetch(SB + '/rest/v1/board_posts?user_id=eq.' + uid, { method: 'DELETE', headers: H });
  if (uid) await fetch(SB + '/rest/v1/listings_pending?submitted_by=eq.' + uid, { method: 'DELETE', headers: H });
  if (uid) await fetch(SB + '/auth/v1/admin/users/' + uid, { method: 'DELETE', headers: H });
  await browser.close();
  if (server) server.close();
}
console.log(failures.length ? `\n${failures.length} signed-in check(s) failed` : '\nAll signed-in checks passed');
process.exit(failures.length ? 1 : 0);
