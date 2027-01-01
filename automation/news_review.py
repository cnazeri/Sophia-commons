#!/usr/bin/env python3
"""
Sophia Commons :: daily news review
===================================
Runs after news_roundup.py so the owner does not have to review the queue by hand (owner, 2026-10-24).
For every pending roundup story it:
  1. finds the real article (Google News links are resolved to the publisher's page),
  2. reads the article's own publish date and text from that page,
  3. rejects anything older than MAX_AGE_DAYS by the page's date,
  4. asks Claude whether the story is really about the anthroposophical movement,
  5. publishes or rejects it, with the page's date, a short summary and the publisher's link.
Every decision gets a tag (review:published, review:off-topic, review:too-old, ...) so the owner can
check later in Admin > News.

Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, ANTHROPIC_API_KEY.
Local test without changing anything: python3 automation/news_review.py --dry-run
"""
import argparse, html, json, os, re, sys, time
from datetime import datetime, timedelta, timezone
import requests
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from news_checks import same_story, fix_missing_times
from news_roundup import job_listing, clean

MODEL = os.environ.get('NEWS_REVIEW_MODEL', 'claude-haiku-5-5')
MAX_AGE_DAYS = 30            # same window as the home page News slider
UA = {'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36'}
LANG_NAME = {'de': 'German', 'es': 'Spanish', 'pt': 'Portuguese', 'fr': 'French', 'nl': 'Dutch', 'it': 'Italian',
             'sv': 'Swedish', 'no': 'Norwegian', 'da': 'Danish', 'fi': 'Finnish', 'cs': 'Czech', 'hu': 'Hungarian', 'ja': 'Japanese', 'ru': 'Russian'}
REASONS = ['on-topic', 'off-topic', 'duplicate', 'job-ad', 'obituary', 'sports', 'advert', 'not-english', 'too-thin', 'routine']

PROMPT = """You review news for Sophia Commons, a directory and news site for the anthroposophical community:
Waldorf / Steiner education, biodynamic farming and wine, anthroposophic medicine and therapies, Camphill
communities, eurythmy and the arts, The Christian Community, the Goetheanum and anthroposophical societies.

Decide whether this story belongs on the site's News page.
Publish only when the story is mainly about one of those subjects or a named organization in that movement.
Reject when:
- the word only appears in passing (a person who once attended a Waldorf school, a hotel or town called Waldorf
  or Camp Hill, a list of many schools),
- it is a job ad, an obituary, a sports result, an advert or a product promotion,
- it repeats a story already published (list below), even from another publisher,
- there is too little to go on (no article text and a vague headline).

Stories already published in the last 30 days:
{published}

{source_note}The story:
HEADLINE: {title}
PUBLISHER: {publisher}
URL: {url}
ARTICLE TEXT (from the page, may be cut short or missing):
{text}

The story may be in any language (the site is international). Give its language as a two-letter code, and
write "headline": the headline in natural English (the original headline when it is already English).
Give "country": the country the story comes from, in English (for example Germany, Austria, Brazil), from the place
named in the story or else the publisher's country; empty if you cannot tell.

Also write a summary in English, in your own words, using only facts in the article text or headline: 2 or 3 short paragraphs,
90 to 170 words in all, separated by a blank line, with the who, what, where and when and any names, numbers and
dates. If a time or number looks missing from the text ("from a. m. to p. m."), leave that detail out
rather than writing it incomplete. Fewer words if the article says less; never pad. Do not copy sentences. No hype, no em or en dashes,
straight quotes only."""

# Posts from a listing's own website (news_roundup.py, tag "directory", owner 2026-12-28) are on-topic by
# nature, so the question is whether readers elsewhere would care.
DIRECTORY_NOTE = """This post comes from the website of an organization listed in the Sophia Commons directory. Its subject
is on-topic by nature; publish it only when readers outside that community would find it worth reading: a
public event, festival, performance, conference or course, an anniversary, a new building or project, an award,
a publication, or a notable change. Reject as "routine" anything mainly for its own members or customers:
holiday hours and closures, term dates, menus, newsletters to parents, fundraising appeals, shop offers and
product posts, enrolment reminders, or a post with almost no text.

"""

SCHEMA = {
    'type': 'object', 'additionalProperties': False,
    'properties': {
        'publish': {'type': 'boolean'},
        'reason': {'type': 'string', 'enum': REASONS},
        'note': {'type': 'string', 'description': 'One short sentence explaining the decision.'},
        'summary': {'type': 'string'},
        'lang': {'type': 'string'}, 'headline': {'type': 'string'}, 'country': {'type': 'string'},
    },
    'required': ['publish', 'reason', 'note', 'summary', 'lang', 'headline', 'country'],
}


# ── Google News links point at a Google page; this asks Google for the publisher's URL ──
def resolve_gnews(link):
    m = re.search(r'news\.google\.com/(?:rss/)?articles/([^?/]+)', link or '')
    if not m:
        return link
    gid = m.group(1)
    try:
        page = requests.get('https://news.google.com/rss/articles/' + gid, headers=UA, timeout=20).text
        sg, ts = re.search(r'data-n-a-sg="([^"]+)"', page), re.search(r'data-n-a-ts="([^"]+)"', page)
        if not (sg and ts):
            return link
        inner = ['garturlreq', [['X', 'X', ['X', 'X'], None, None, 1, 1, 'US:en', None, 1, None, None, None, None, None, 0, 1],
                                'X', 'X', 1, [1, 1, 1], 1, 1, None, 0, 0, None, 0], gid, int(ts.group(1)), sg.group(1)]
        r = requests.post('https://news.google.com/_/DotsSplashUi/data/batchexecute',
                          headers={**UA, 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8'},
                          data={'f.req': json.dumps([[['Fbv4je', json.dumps(inner), None, 'generic']]])}, timeout=20)
        hit = re.search(r'\[\\"garturlres\\",\\"(https?://[^\\"]+)', r.text)
        return hit.group(1) if hit else link
    except requests.RequestException:
        return link


# ── Read the article page: its own publish date, description and some text ──
DATE_PATTERNS = [
    r'<meta[^>]+(?:property|name|itemprop)=["\'](?:article:published_time|og:article:published_time|datePublished|pubdate|publishdate|date|dc\.date|parsely-pub-date|sailthru\.date)["\'][^>]+content=["\']([^"\']+)',
    r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+(?:property|name|itemprop)=["\'](?:article:published_time|datePublished|pubdate|publishdate|date)["\']',
    r'"datePublished"\s*:\s*"([^"]+)"',
    r'<time[^>]+datetime=["\']([^"\']+)',
]


def parse_when(s):
    s = (s or '').strip()
    for fmt in (None, '%Y-%m-%d', '%Y/%m/%d', '%d.%m.%Y'):
        try:
            d = datetime.fromisoformat(s.replace('Z', '+00:00')) if fmt is None else datetime.strptime(s[:10], fmt)
            return d if d.tzinfo else d.replace(tzinfo=timezone.utc)
        except ValueError:
            continue
    return None


def meta(page, name):
    m = re.search(r'<meta[^>]+(?:property|name)=["\']%s["\'][^>]+content=["\']([^"\']*)' % re.escape(name), page, re.I) \
        or re.search(r'<meta[^>]+content=["\']([^"\']*)["\'][^>]+(?:property|name)=["\']%s["\']' % re.escape(name), page, re.I)
    return html.unescape(m.group(1)).strip() if m else ''


def read_article(url):
    out = {'url': url, 'date': None, 'text': '', 'ok': False}
    try:
        r = requests.get(url, headers=UA, timeout=25)
        if r.status_code >= 400 or 'html' not in r.headers.get('content-type', ''):
            return out
        page = r.text
        out['url'], out['ok'] = r.url, True
    except requests.RequestException:
        return out
    now = datetime.now(timezone.utc)
    for pat in DATE_PATTERNS:
        for raw in re.findall(pat, page, re.I)[:3]:
            d = parse_when(raw)
            if d and d <= now + timedelta(days=1) and d.year >= 2000:
                out['date'] = d
                break
        if out['date']:
            break
    desc = meta(page, 'og:description') or meta(page, 'description')
    body = re.sub(r'(?is)<(script|style|noscript|nav|header|footer)[^>]*>.*?</\1>', ' ', page)
    paras = [html.unescape(re.sub(r'<[^>]+>', ' ', p)) for p in re.findall(r'(?is)<p[^>]*>(.*?)</p>', body)]
    paras = [re.sub(r'\s+', ' ', p).strip() for p in paras]
    text = ' '.join(p for p in paras if len(p) > 60)
    out['text'] = ((desc + '\n') if desc else '') + text[:3500]
    return out


def ask_claude(key, prompt):
    for attempt in range(5):
        r = requests.post('https://api.anthropic.com/v1/messages', timeout=60,
                          headers={'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json'},
                          json={'model': MODEL, 'max_tokens': 1000, 'thinking': {'type': 'disabled'},   # short task; thinking used up the budget
                                'output_config': {'format': {'type': 'json_schema', 'schema': SCHEMA}},
                                'messages': [{'role': 'user', 'content': prompt}]})
        if r.status_code in (429, 500, 502, 503, 529):
            time.sleep(2 ** attempt * 3)
            continue
        if r.status_code >= 300:
            raise RuntimeError('Claude API %s: %s' % (r.status_code, r.text[:200]))
        raw = ''.join(b.get('text', '') for b in r.json().get('content', []) if b.get('type') == 'text')
        out = json.loads(raw)
        if out.get('reason') not in REASONS:
            out['reason'] = 'off-topic' if not out.get('publish') else 'on-topic'
        return out
    raise RuntimeError('Claude API busy, gave up')


def tidy(s, limit):
    s = re.sub(r'\s+', ' ', (s or '').replace('—', ', ').replace('–', '-')
               .replace('“', '"').replace('”', '"').replace('‘', "'").replace('’', "'")).strip()
    return s if len(s) <= limit else s[:limit].rsplit(' ', 1)[0].rstrip(',;:') + '...'


def note_run(url, H, published, rejected):
    """Add this review's counts to today's scan row (news_scan_runs) for Admin > News queue."""
    rest = url.rstrip('/') + '/rest/v1/news_scan_runs'
    try:
        last = requests.get(rest, headers=H, timeout=20, params={'select': 'id,published,rejected', 'order': 'ran_at.desc', 'limit': '1'}).json()
        if isinstance(last, list) and last:
            row = last[0]
            requests.patch(rest, headers=H, timeout=20, params={'id': 'eq.' + row['id']}, data=json.dumps(
                {'published': (row.get('published') or 0) + published, 'rejected': (row.get('rejected') or 0) + rejected}))
    except requests.RequestException:
        pass


def job_from_story(n, verdict, owner):
    """A story turned away as a job ad, as a Jobs & Volunteering listing; None for any other story
    (owner, 2026-12-31: the Grace Garden School teacher post was rejected and shown nowhere)."""
    if verdict.get('reason') != 'job-ad' or not owner or not (n.get('source_url') or '').startswith('http'):
        return None
    desc = clean(n.get('excerpt') or '', 600).replace(' [\u2026]', '...').replace('[\u2026]', '...').replace(' [...]', '...')
    tags = [t for t in (n.get('tags') or []) if not re.fullmatch(r'roundup|[a-z]{2}|review:.*|translated(:[a-z]{2})?', t)]
    return job_listing(clean(n.get('title') or '', 200), desc, n.get('source_name') or '', n['source_url'], tags, owner)


def post_job(url, H, row):
    """Adds the listing unless one with the same link is already there. True when added."""
    rest = url.rstrip('/') + '/rest/v1/listings'
    if requests.get(rest, headers=H, timeout=20, params={'select': 'id', 'website_url': 'eq.' + row['website_url']}).json():
        return False
    r = requests.post(rest, headers={**H, 'Prefer': 'return=minimal'}, data=json.dumps(row), timeout=20)
    if r.status_code >= 300:
        print('  job listing failed %s: %s' % (r.status_code, r.text[:200]))
        return False
    return True


def admin_owner(url, H):
    users = requests.get(url.rstrip('/') + '/auth/v1/admin/users', headers=H, params={'per_page': 200}, timeout=20).json().get('users', [])
    return next((u['id'] for u in users if (u.get('app_metadata') or {}).get('role') == 'admin' and u.get('email_confirmed_at')), None)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--dry-run', action='store_true', help='decide and print, change nothing')
    ap.add_argument('--status', default='pending', help='which stories to review (testing: --status published --dry-run)')
    ap.add_argument('--keep-pending', action='store_true', help='translate and summarize, but leave every story pending for the admin')
    args = ap.parse_args()
    url, skey, akey = os.environ.get('SUPABASE_URL'), os.environ.get('SUPABASE_SERVICE_ROLE_KEY'), os.environ.get('ANTHROPIC_API_KEY')
    if not (url and skey and akey):
        sys.exit('SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and ANTHROPIC_API_KEY must be set')
    H = {'apikey': skey, 'Authorization': 'Bearer ' + skey, 'Content-Type': 'application/json'}
    rest = url.rstrip('/') + '/rest/v1/news'
    pending = requests.get(rest, headers=H, timeout=20, params={
        'select': 'id,title,excerpt,source_name,source_url,published_at,tags', 'status': 'eq.' + args.status,
        'tags': 'cs.{roundup}', 'order': 'published_at.desc', 'limit': '60'}).json()
    since = (datetime.now(timezone.utc) - timedelta(days=MAX_AGE_DAYS)).isoformat()
    published = [n['title'] for n in requests.get(rest, headers=H, timeout=20, params={
        'select': 'title', 'status': 'eq.published', 'published_at': 'gte.' + since}).json()]
    cutoff = datetime.now(timezone.utc) - timedelta(days=MAX_AGE_DAYS)
    lines, counts, owner, jobs = [], {}, None, 0
    for n in pending:
        real = resolve_gnews(n['source_url'])
        art = read_article(real)
        feed_date = parse_when(n.get('published_at'))
        when = art['date'] or feed_date
        tags = [t for t in (n.get('tags') or []) if not t.startswith('review:')]
        patch = {}
        # an identical headline is a duplicate too (the same Christengemeinschaft story came in twice, 2026-12-03);
        # only when re-checking published stories is the story's own title in the list
        twin = next((p for p in published if (p == n['title'] and args.status == 'pending')
                     or (p != n['title'] and same_story(n['title'], p))), None)
        # the same story filed before under the publisher's link: its title was translated, so the roundup's
        # title check missed it and it came back every week (2026-12-07)
        seen = None
        if art['url'].startswith('http') and 'news.google.com' not in art['url']:
            seen = next(iter(requests.get(rest, headers=H, timeout=20, params={
                'select': 'title', 'source_url': 'eq.' + art['url'], 'id': 'neq.' + n['id']}).json()), None)
        if seen:
            verdict = {'publish': False, 'reason': 'duplicate', 'note': 'Already filed as: %s' % seen['title'], 'summary': ''}
        elif when and when < cutoff:
            verdict = {'publish': False, 'reason': 'too-old', 'note': 'The article page is dated %s.' % when.date(), 'summary': ''}
        elif twin:
            verdict = {'publish': False, 'reason': 'duplicate', 'note': 'Same story as: %s' % twin, 'summary': ''}
        else:
            verdict = ask_claude(akey, PROMPT.format(
                published='\n'.join('- ' + t for t in published[-60:] if t != n['title']) or '(none)', title=n['title'],
                publisher=n.get('source_name') or '', url=art['url'], text=art['text'] or '(the page could not be read)',
                source_note=DIRECTORY_NOTE if 'directory' in (n.get('tags') or []) else ''))
        status = 'published' if verdict['publish'] else 'rejected'
        patch['status'] = 'pending' if args.keep_pending else status
        patch['tags'] = tags + ['review:' + ('published' if verdict['publish'] else verdict['reason'])]
        if verdict['publish'] or (args.keep_pending and verdict.get('summary')):
            published.append(n['title'])
            if when:
                patch['published_at'] = when.isoformat()
            if art['ok'] and art['url'].startswith('http') and 'news.google.com' not in art['url']:
                patch['source_url'] = art['url']   # the publisher's page, not Google's redirect
            if verdict.get('summary'):
                paras = [tidy(fix_missing_times(p), 900) for p in re.split(r'\n\s*\n', verdict['summary']) if p.strip()]
                lang = (verdict.get('lang') or 'en').lower()[:2]
                if lang != 'en' and verdict.get('headline'):
                    # an international story: English headline and summary, original language named (2026-12-03)
                    # and its country (owner, 2026-12-07)
                    patch['title'] = tidy(verdict['headline'], 200)
                    where = tidy(verdict.get('country') or '', 60)
                    paras.append('Translated from %s.%s' % (LANG_NAME.get(lang, lang.upper()), ' Original story from %s.' % where if where else ''))
                    patch['tags'] = list(dict.fromkeys([t for t in patch['tags'] if not re.fullmatch(r'[a-z]{2}|translated:[a-z]{2}', t)] + [lang, 'translated', 'translated:' + lang]))   # translated:<code> is what the site, admin and newsletter read (owner, 2026-12-31)
                patch['excerpt'] = tidy(paras[0], 280)
                patch['body'] = '\n\n'.join(paras)
        counts[status] = counts.get(status, 0) + 1
        if verdict.get('reason') == 'job-ad' and not args.dry_run and not args.keep_pending:
            owner = owner or admin_owner(url, H)
            row = job_from_story(n, verdict, owner)
            if row and post_job(url, H, row):
                jobs += 1
                print('  added to Jobs & Volunteering')
        line = '%s  %s  %s | %s (%s)' % (status.upper()[:4], (when.date() if when else '????-??-??'), n['title'][:80], verdict['reason'], verdict.get('note', '')[:120])
        lines.append(line)
        print(line)
        if not args.dry_run:
            r = requests.patch(rest, headers={**H, 'Prefer': 'return=minimal'}, params={'id': 'eq.' + n['id']}, data=json.dumps(patch), timeout=20)
            if r.status_code >= 300:
                print('  update failed %s: %s' % (r.status_code, r.text[:200]))
    print('reviewed %d: %s%s' % (len(pending), ', '.join('%s %d' % kv for kv in counts.items()) or 'nothing waiting', ' (dry run)' if args.dry_run else ''))
    if jobs:
        print('%d job ad(s) added to Jobs & Volunteering' % jobs)
    if not args.dry_run and not args.keep_pending and args.status == 'pending':
        note_run(url, H, counts.get('published', 0), counts.get('rejected', 0))
    summ = os.environ.get('GITHUB_STEP_SUMMARY')
    if summ and lines:
        open(summ, 'a').write('## News review\n\n' + '\n'.join('- ' + l for l in lines) + '\n')


if __name__ == '__main__':
    main()
