#!/usr/bin/env python3
"""
Find the news pages of listings whose websites have no feed (owner, 2026-12-31), English-speaking
countries first (US market first, owner 2026-12-10).

For each approved listing with a website and no row in directory_feeds it reads the home page, follows its
"News" / "Blog" link (news_pages.news_link) and keeps the page only when it lists at least one post dated
in the last ACTIVE_DAYS. Found pages go to automation/directory_news_pages.json (public: only listing ids,
names and their public web addresses); news_roundup.py reads them every day.

Usage: python3 automation/find_news_pages.py --dry-run --limit 40     (prints, writes nothing)
       python3 automation/find_news_pages.py                          (English-speaking countries)
       python3 automation/find_news_pages.py --all-countries          (everyone without a feed)
Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_SERVICE_KEY).
"""
import argparse, json, os, sys, time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import requests
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from news_pages import UA, news_link, read_news_page

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, 'directory_news_pages.json')
ENGLISH = {'USA', 'UK', 'Canada', 'Australia', 'New Zealand', 'Ireland', 'South Africa'}
ACTIVE_DAYS = 365
WORKERS = 12


def rows(rest, H, table, params):
    out = []
    for start in range(0, 100000, 1000):
        page = requests.get(rest + table, headers={**H, 'Range': '%d-%d' % (start, start + 999)}, params=params, timeout=30).json()
        out += page
        if len(page) < 1000:
            return out
    return out


def check(entry):
    site = (entry.get('website_url') or '').strip()
    if not site.startswith('http'):
        site = 'https://' + site.lstrip('/')
    try:
        r = requests.get(site, headers=UA, timeout=12)
        link = news_link(r.url, r.text[:400000]) if r.ok else ''
        if not link:
            return entry, None
        items = read_news_page(link)
    except (requests.RequestException, RuntimeError):
        return entry, None
    recent = datetime.now(timezone.utc) - timedelta(days=ACTIVE_DAYS)
    return entry, link if any(i['date'] and i['date'] >= recent for i in items) else None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--dry-run', action='store_true'); ap.add_argument('--limit', type=int, default=0)
    ap.add_argument('--all-countries', action='store_true'); args = ap.parse_args()
    url = os.environ.get('SUPABASE_URL'); key = os.environ.get('SUPABASE_SERVICE_ROLE_KEY') or os.environ.get('SUPABASE_SERVICE_KEY')
    if not url or not key:
        sys.exit('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set')
    H = {'apikey': key, 'Authorization': 'Bearer ' + key}
    rest = url.rstrip('/') + '/rest/v1/'
    entries = rows(rest, H, 'directory_entries', {'select': 'id,organization_name,category,country,website_url',
                                                  'status': 'eq.approved', 'website_url': 'not.is.null', 'order': 'id'})
    with_feed = {f['entry_id'] for f in rows(rest, H, 'directory_feeds', {'select': 'entry_id'})}
    saved = json.load(open(OUT, encoding='utf-8')) if os.path.exists(OUT) else []
    known = {p['entry_id'] for p in saved}
    todo = [e for e in entries if e['id'] not in with_feed and e['id'] not in known
            and (args.all_countries or e.get('country') in ENGLISH)]
    if args.limit:
        todo = todo[:args.limit]
    print('%d listings without a feed to check' % len(todo), flush=True)
    found, t0 = [], time.time()
    with ThreadPoolExecutor(WORKERS) as pool:
        for n, (entry, page) in enumerate(pool.map(check, todo), 1):
            if page:
                found.append({'entry_id': entry['id'], 'name': entry['organization_name'], 'category': entry.get('category') or '',
                              'country': entry.get('country') or '', 'page': page[:500]})
                print('  news page: %s -> %s' % (entry['organization_name'][:60], page), flush=True)
            if n % 100 == 0:
                print('checked %d/%d, pages %d (%.0f s)' % (n, len(todo), len(found), time.time() - t0), flush=True)
    print('done: %d new news pages' % len(found))
    if not args.dry_run and found:
        json.dump(sorted(saved + found, key=lambda p: p['entry_id']), open(OUT, 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
        print('saved', OUT)


if __name__ == '__main__':
    main()
