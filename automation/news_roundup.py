#!/usr/bin/env python3
"""
Sophia Commons :: news roundup
==============================
Reads the RSS feeds in automation/news_sources.json and files articles from the last
MAX_AGE_DAYS as *pending* news (title, a short excerpt from the feed, source name and a link
to the original). Nothing is published until an admin clicks Publish in Admin > News queue.
Already-seen links are skipped (news.source_url is unique).

Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.   Local test: python3 automation/news_roundup.py --dry-run
"""
import argparse, html, json, os, re, sys
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlparse
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from xml.etree import ElementTree as ET
import requests
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from news_checks import same_story
from news_pages import read_news_page

ROOT = os.path.dirname(os.path.abspath(__file__))
# A plain browser name: some sites (IVAA, the medicine feed) refuse bot names with 403, so their news never came in (2026-12-03)
UA = {'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36'}
MAX_AGE_DAYS = 21
ATOM = '{http://www.w3.org/2005/Atom}'

# Google News searches (kind "gnews" in news_sources.json) bring in recent press coverage, since the
# movement's own feeds post only every few weeks (owner wants recent news on the home page, 2026-10-24).
# A headline must match the source's "must" pattern and none of NOISE: the searches also return
# obituaries, school sports, Waldorf the Maryland town and hotel, and Camp Hill, Pennsylvania.
GNEWS = 'https://news.google.com/rss/search'
NOISE = re.compile(r'obituar|volleyball|basketball|football|soccer|lacrosse|baseball|softball|\bNFHS\b|\bvs\.?\s|astoria|camp hill'
                   r'|voters? guide|election|real estate|for sale|police|arrest|crash|charged', re.I)

# Job and farm-opportunity posts (the Biodynamic Association UK feed carries many) go to the Jobs &
# Volunteering classifieds instead of the news, as active ads that expire after 90 days.
JOB_TITLE = re.compile(r'\b(wanted|vacanc\w*|jobs?|hiring|recruit\w*|apprentice\w*|assistant|tutor|grower|gardener|co-?workers?|internships?)\b'
                       r'|farming opportunit\w*', re.I)
JOBS_CATEGORY_ID = 11   # categories: Jobs and Volunteering


def place_from_title(title):
    """'Learning Assistant - Woodlands, Ruskin Mill Trust, Nailsworth, Glos' -> 'Nailsworth, Glos'."""
    parts = [p.strip() for p in re.split(r'\s*,\s*', title) if p.strip()]
    tail = [p for p in parts[1:] if len(p.split()) <= 2 and not re.search(r'time|now|farm|trust|college|house', p, re.I)]
    return ', '.join(tail[-2:])


def job_listing(title, desc, source_name, link, tags, owner):
    title = re.sub(r'\s+,', ',', re.sub(r'\s+', ' ', title)).strip()
    desc = (desc or title).strip() + (f'\n\nPosted by {source_name}.' if source_name else '')
    return {'user_id': owner, 'category_id': JOBS_CATEGORY_ID, 'title': title[:200], 'description': desc[:2000],
            'location': place_from_title(title) or None, 'country': 'UK' if 'UK' in (source_name or '') else None,
            'listing_type': 'offering', 'status': 'active', 'website_url': link,
            'tags': ['job', 'from-news'] + [t for t in (tags or []) if t != 'roundup']}


def clean(text, limit=280):
    t = html.unescape(re.sub(r'<[^>]+>', ' ', text or ''))
    t = re.sub(r'\s+', ' ', t).strip()
    t = re.sub(r'\s*(The post .* appeared first on .*|Continue reading.*|Read more.*|Weiterlesen.*)$', '', t, flags=re.I)
    t = t.replace('—', ', ').replace('–', '-')        # house style: no em or en dashes
    if len(t) <= limit:
        return t
    cut = t[:limit]
    return cut[:cut.rfind(' ')].rstrip(',;:') + '...'


def parse_date(s):
    if not s:
        return None
    try:
        d = parsedate_to_datetime(s)
    except (TypeError, ValueError):
        try:
            d = datetime.fromisoformat(s.replace('Z', '+00:00'))
        except ValueError:
            return None
    return d if d.tzinfo else d.replace(tzinfo=timezone.utc)


# Some feeds carry stray control characters (the Biodynamic Association UK feed had a \x02 in a job ad, 2026-11-22),
# which the XML parser rejects, so the whole feed was lost. Drop them before parsing.
_BAD_XML = re.compile(rb'[\x00-\x08\x0b\x0c\x0e-\x1f]')


def parse_xml(raw):
    return ET.fromstring(_BAD_XML.sub(b'', raw))


# Google News sometimes refuses GitHub's servers for a while (429/503: every search failed on 2026-12-27,
# so no news came in). Space the searches out and retry with longer pauses before giving up on one.
# After two searches fail even with retries, the rest get one try each, so a long block cannot stall the job.
_gnews_last = [0.0]
_gnews_dead = [0]


def get_gnews(url):
    import time
    for wait in ((0,) if _gnews_dead[0] >= 2 else (0, 20, 60)):
        if wait:
            time.sleep(wait)
        gap = time.time() - _gnews_last[0]
        if gap < 2:
            time.sleep(2 - gap)
        _gnews_last[0] = time.time()
        r = requests.get(url, headers=UA, timeout=25)
        if r.status_code not in (429, 500, 502, 503, 504):
            break
    if not r.ok:
        _gnews_dead[0] += 1
        raise requests.HTTPError('HTTP %d' % r.status_code)
    return r


def read_gnews(src):
    from urllib.parse import urlencode
    url = GNEWS + '?' + urlencode({'q': src['query'] + ' when:30d', 'hl': src.get('hl', 'en-US'), 'gl': src.get('gl', 'US'), 'ceid': src.get('ceid', 'US:en')})
    r = get_gnews(url)
    must = re.compile(src['must'], re.I)
    items = []
    for it in parse_xml(r.content).iter('item'):
        title, pub = it.findtext('title') or '', (it.findtext('source') or '').strip()
        if pub and title.endswith(' - ' + pub):
            title = title[:-len(pub) - 3]
        if not must.search(title) or NOISE.search(title):
            continue
        items.append({'title': title, 'link': (it.findtext('link') or '').strip(), 'summary': '',
                      'date': parse_date(it.findtext('pubDate')), 'publisher': pub})
    return items


def read_feed(src):
    if src.get('kind') == 'gnews':
        return read_gnews(src)
    r = requests.get(src['feed'], headers=UA, timeout=25)
    r.raise_for_status()
    root = parse_xml(r.content)
    items = []
    for it in root.iter('item'):
        items.append({'title': it.findtext('title'), 'link': (it.findtext('link') or '').strip(),
                      'summary': it.findtext('description'), 'date': parse_date(it.findtext('pubDate'))})
    for it in root.iter(ATOM + 'entry'):
        link = it.find(ATOM + 'link')
        items.append({'title': it.findtext(ATOM + 'title'), 'link': link.get('href') if link is not None else '',
                      'summary': it.findtext(ATOM + 'summary') or it.findtext(ATOM + 'content'),
                      'date': parse_date(it.findtext(ATOM + 'updated') or it.findtext(ATOM + 'published'))})
    return items


DIR_MAX_AGE_DAYS = 7      # a listing's post counts as news only in its first week
DIR_MAX_PER_RUN = 30


def safe_read(feed_url):
    try:
        return read_feed({'feed': feed_url})
    except Exception:
        return None


NEWS_PAGES_FILE = os.path.join(ROOT, 'directory_news_pages.json')


def news_pages_list():
    """Listings' news pages without a feed (find_news_pages.py); [] when the file is missing."""
    try:
        return json.load(open(NEWS_PAGES_FILE, encoding='utf-8'))
    except (OSError, ValueError):
        return []


def safe_read_page(url):
    try:
        return read_news_page(url)
    except Exception:
        return None


def directory_feeds(rest, H):
    """Active listing feeds with the listing's name; [] before the table exists."""
    out = []
    for start in range(0, 20000, 1000):
        r = requests.get(rest + 'directory_feeds', headers={**H, 'Range': '%d-%d' % (start, start + 999)}, timeout=30,
                         params={'select': 'entry_id,feed_url,fail_count,directory_entries(organization_name,category,status)', 'active': 'eq.true', 'order': 'entry_id'})
        if r.status_code >= 300:
            return out
        page = r.json()
        out += [f for f in page if (f.get('directory_entries') or {}).get('status') == 'approved']
        if len(page) < 1000:
            return out
    return out


def mark_feeds(rest, H, dead, recovered):
    """Count failures; a feed that fails 14 runs in a row is switched off."""
    now = datetime.now(timezone.utc).isoformat()
    for f in dead:
        n = (f.get('fail_count') or 0) + 1
        requests.patch(rest + 'directory_feeds', headers=H, params={'entry_id': 'eq.' + f['entry_id']},
                       data=json.dumps({'fail_count': n, 'active': n < 14}), timeout=20)
    for f in recovered:
        requests.patch(rest + 'directory_feeds', headers=H, params={'entry_id': 'eq.' + f['entry_id']},
                       data=json.dumps({'fail_count': 0, 'last_ok_at': now}), timeout=20)


def record_run(rest, H, found, from_directory, ok, failures):
    """One row per scan for Admin > News queue (news_scan_runs); never stops the scan."""
    try:
        requests.post(rest + 'news_scan_runs', headers={**H, 'Prefer': 'return=minimal'}, timeout=20, data=json.dumps(
            {'found': found, 'from_directory': from_directory, 'sources_ok': ok, 'sources_failed': len(failures), 'failures': failures[:60]}))
    except requests.RequestException:
        pass


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--dry-run', action='store_true')
    ap.add_argument('--days', type=int, default=MAX_AGE_DAYS, help='how far back to look (first run: 90)'); args = ap.parse_args()
    cfg = json.load(open(os.path.join(ROOT, 'news_sources.json'), encoding='utf-8'))
    url, key = os.environ.get('SUPABASE_URL'), os.environ.get('SUPABASE_SERVICE_ROLE_KEY')
    if not url or not key:
        sys.exit('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set')
    H = {'apikey': key, 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json'}
    rest = url.rstrip('/') + '/rest/v1/'
    users = requests.get(url.rstrip('/') + '/auth/v1/admin/users', headers=H, params={'per_page': 200}, timeout=20).json().get('users', [])
    # the admin account owns what this imports: the admin role, as the site and database decide it (no addresses here)
    owner = next((u['id'] for u in users if (u.get('app_metadata') or {}).get('role') == 'admin' and u.get('email_confirmed_at')), None)
    if not owner:
        sys.exit('no confirmed admin account to own the drafts')
    cutoff = datetime.now(timezone.utc) - timedelta(days=args.days)
    new, jobs, report = [], [], []
    # One story can turn up in several searches, and news_review.py swaps Google's link for the
    # publisher's, so also skip any title already filed in the last 90 days
    since = (datetime.now(timezone.utc) - timedelta(days=90)).isoformat()
    known = requests.get(rest + 'news', headers=H, params={'select': 'title', 'created_at': 'gte.' + since}, timeout=20).json()
    taken = {re.sub(r'\W+', ' ', (r.get('title') or '').lower()).strip() for r in known}
    titles = [r.get('title') or '' for r in known]
    ok, failures = 0, []

    def file_items(items, src, name_of=None):
        """Drop what is already filed (same link, same title, same story), then queue the rest."""
        fresh = [i for i in items if i['link'].startswith('http') and i['title'] and i['date'] and i['date'] >= cutoff]
        if fresh:
            links = ','.join('"%s"' % i['link'].replace('"', '') for i in fresh)
            seen = {r['source_url'] for r in requests.get(rest + 'news', headers=H, params={'select': 'source_url', 'source_url': 'in.(%s)' % links}, timeout=20).json()}
            seen |= {r['website_url'] for r in requests.get(rest + 'listings', headers=H, params={'select': 'website_url', 'website_url': 'in.(%s)' % links}, timeout=20).json()}
            fresh = [i for i in fresh if i['link'] not in seen]
        fresh = [i for i in fresh if re.sub(r'\W+', ' ', i['title'].lower()).strip() not in taken]
        # the same story under another publisher's headline (news_checks.same_story)
        fresh = [i for i in fresh if not any(same_story(i['title'], k) for k in titles)]
        for i in fresh:
            taken.add(re.sub(r'\W+', ' ', i['title'].lower()).strip())
            titles.append(i['title'])
            if JOB_TITLE.search(i['title']):
                jobs.append(job_listing(clean(i['title'], 200), clean(i['summary'], 600), src['name'], i['link'], src['tags'], owner))
                continue
            name = i.get('publisher') or src['name']
            new.append({'title': clean(i['title'], 200), 'excerpt': clean(i['summary']), 'body': clean(i['summary'], 600) or clean(i['title'], 200), 'source_name': name, 'source_url': i['link'],
                        'published_at': i['date'].isoformat(), 'status': 'pending', 'featured': False, 'user_id': owner,
                        'tags': ['roundup'] + src['tags']})
        return len(fresh)

    for src in cfg['sources']:
        try:
            items = read_feed(src)
        except Exception as e:
            msg = '%s: feed failed (%s %s)' % (src['name'], type(e).__name__, str(e)[:60])
            report.append(msg); failures.append(msg); continue
        ok += 1
        report.append('%s: %d new' % (src['name'], file_items(items, {**src, 'tags': [src['topic'], src['lang'].lower()]})))

    # The listings' own websites (directory_feeds, found by find_directory_feeds.py): only recent posts, at most
    # one per site, and at most DIR_MAX_PER_RUN a day so the review step (60 a run) keeps up.
    dir_new = len(new)
    feeds = directory_feeds(rest, H)
    pages = news_pages_list()
    if feeds or pages:
        recent = datetime.now(timezone.utc) - timedelta(days=DIR_MAX_AGE_DAYS)
        with ThreadPoolExecutor(16) as pool:
            results = list(pool.map(lambda f: (f, safe_read(f['feed_url'])), feeds))
        picks, dead = [], []
        for f, items in results:
            if items is None:
                dead.append(f); continue
            items = sorted([i for i in items if i.get('date') and i['date'] >= recent], key=lambda i: i['date'], reverse=True)
            if items:
                picks.append((f, items[0]))
        # listings with no feed but a News/Blog page (find_news_pages.py): read the page, same rules
        with ThreadPoolExecutor(12) as pool:
            page_results = list(pool.map(lambda p: (p, safe_read_page(p['page'])), pages))
        page_picks = 0
        for p, items in page_results:
            items = sorted([i for i in (items or []) if i.get('date') and i['date'] >= recent], key=lambda i: i['date'], reverse=True)
            if items:
                picks.append(({'feed_url': p['page'], 'directory_entries': {'organization_name': p['name'], 'category': p.get('category')}}, items[0]))
                page_picks += 1
        picks.sort(key=lambda p: p[1]['date'], reverse=True)
        filed = 0
        for f, item in picks:
            if filed >= DIR_MAX_PER_RUN:
                break
            entry = f.get('directory_entries') or {}
            filed += file_items([item], {'name': entry.get('organization_name') or urlparse(f['feed_url']).netloc,
                                         'tags': ['directory', (entry.get('category') or 'directory').lower().replace(' ', '-')[:40]]})
        if not args.dry_run:   # a dry run changes nothing
            mark_feeds(rest, H, dead, [f for f, _ in results if _ is not None and f.get('fail_count')])
        report.append('Listings\' own websites: %d feeds read, %d failed, %d news pages read, %d with recent posts, %d new' % (
            len(feeds) - len(dead), len(dead), sum(1 for _, i in page_results if i is not None), len(picks), filed))
        ok += len(feeds) - len(dead)
    dir_new = len(new) - dir_new
    print('\n'.join(report)); print('total new:', len(new), '| job ads for Jobs & Volunteering:', len(jobs))
    for j in jobs:
        print('  job:', j['title'])
    if not args.dry_run:
        record_run(rest, H, len(new), dir_new, ok, failures)
    if args.dry_run or not (new or jobs):
        return
    if jobs:
        r = requests.post(rest + 'listings', headers={**H, 'Prefer': 'return=minimal'}, data=json.dumps(jobs), timeout=30)
        if r.status_code >= 300:
            sys.exit('job insert failed %s: %s' % (r.status_code, r.text[:300]))
        report.append('%d job ads posted to Jobs & Volunteering: %s' % (len(jobs), '; '.join(j['title'] for j in jobs)))
    if not new:
        return
    # news.status 'pending' keeps them off the site until an admin publishes them
    r = requests.post(rest + 'news', headers={**H, 'Prefer': 'return=minimal'}, data=json.dumps(new), timeout=30)
    if r.status_code >= 300:
        sys.exit('insert failed %s: %s' % (r.status_code, r.text[:300]))
    summ = os.environ.get('GITHUB_STEP_SUMMARY')
    if summ:
        open(summ, 'a').write('## News roundup\n\n' + '\n'.join('- ' + x for x in report) + '\n')


if __name__ == '__main__':
    main()
