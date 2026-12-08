// A one-click check in front of the directory pages (owner, 2026-12-01: "Do what you can to stop the bots").
// Since 2026-11-18 an automated browser has loaded about 1,000 pages a day (home, listings, categories), each pulling
// 1 to 3 MB from Supabase. Its pattern: browser language Chinese, desktop Chrome, never arriving from a link,
// randomized screen sizes. Requests that match get a small "Continue" page instead of the site; a person clicks
// once and a cookie lets them through for a year. Search engines and AI crawlers are never stopped, and nothing
// is stored or logged.
import { isCrawler } from '../../automation/crawler_view.mjs';

const COOKIE = 'sc_human';

function suspicious(request) {
  if (request.method !== 'GET') return false;
  const h = request.headers;
  if ((h.get('cookie') || '').includes(COOKIE + '=1')) return false;
  if (h.get('referer')) return false;                                   // came from a link or a search
  const ua = h.get('user-agent') || '';
  if (isCrawler(ua)) return false;
  if (/Mobile|Android|iPhone|iPad/i.test(ua)) return false;              // the bot is desktop only
  if (!/Chrome\//.test(ua) || /Edg\/|OPR\//.test(ua)) return false;
  const lang = (h.get('accept-language') || '').trim().toLowerCase();
  return lang.startsWith('zh');
}

const PAGE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Sophia Commons</title>
<style>
  body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #fbf8f2;
         font-family: "Nunito Sans", system-ui, sans-serif; color: #2b2620; }
  main { max-width: 420px; padding: 32px 24px; text-align: center; }
  h1 { font-size: 24px; margin: 0 0 12px; }
  p { margin: 0 0 20px; line-height: 1.5; color: #5a5147; }
  button { font: inherit; font-weight: 700; font-size: 16px; min-height: 48px; padding: 0 28px; border: 0; border-radius: 999px;
           background: #c9a13b; color: #1f1a12; cursor: pointer; }
</style></head>
<body><main>
  <h1>Sophia Commons</h1>
  <p>Please confirm you are a person to continue.<br>请点击继续访问。</p>
  <button type="button" id="go">Continue &middot; 继续</button>
</main>
<script>
  document.getElementById('go').addEventListener('click', function () {
    document.cookie = '${COOKIE}=1; Max-Age=31536000; Path=/; SameSite=Lax; Secure';
    location.reload();
  });
</script>
</body></html>`;

export default async (request) => {
  if (!suspicious(request)) return;          // everyone else: the normal page
  return new Response(PAGE, {
    status: 200,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex' },
  });
};

// Rate limit (owner, 2026-12-07: harder to scrape): one address can load 120 of these pages a minute. Search engines
// and AI crawlers stay well below that (Google crawls a site this size at about one page a second at most), so they
// are never blocked; a scraper copying all 4,800 listings is slowed to over 40 minutes and answered with 429.
export const config = {
  path: ['/', '/listing/*', '/category/*', '/country/*', '/region/*', '/directory', '/browse', '/events', '/event/*'],
  cache: 'manual',
  rateLimit: { windowLimit: 120, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
