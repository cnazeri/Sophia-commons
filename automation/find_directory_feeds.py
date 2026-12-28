#!/usr/bin/env python3
"""
Find the news feeds of the directory's own websites (owner, 2026-12-28: "scan the websites that are
already in the directory for news").

For every approved listing with a website it reads the home page and looks for a news feed:
  1. a <link rel="alternate" type="application/rss+xml|atom+xml"> in the page (comment feeds skipped),
  2. otherwise the WordPress address <site>/feed/.
A feed counts only when it parses and has at least one dated post in the last ACTIVE_DAYS, so dead
blogs are left out. Found feeds go to directory_feeds; news_roundup.py reads them every day.

Usage: python3 automation/find_directory_feeds.py --dry-run --limit 50   (prints, writes nothing)
       python3 automation/find_directory_feeds.py                         (checks listings not yet checked)
       python3 automation/find_directory_feeds.py --recheck               (checks every listing again)
Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_SERVICE_KEY).
"""
import argparse, json, os, re, sys, time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from urllib.parse import urljoin, urlparse
import requests
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from news_roundup import UA, read_feed

ROOT = os.path.dirname(os.path.abspath(__file__))
DONE_FILE = os.path.join(ROOT, '..', 'scripts', 'backups', 'directory_feeds_checked.json')   # local progress, not in git
ACTIVE_DAYS = 365
WORKERS = 16
LINK = re.compile(r'<link\b[^>]*>', re.I)


def attr(tag, name):
    m = re.search(r'\b%s\s*=\s*["\']([^"\']*)["\']' % name, tag, re.I)
    return m.group(1).strip() if m else ''


def candidates(home_url, page):
    out = []
    for tag in LINK.findall(page):
        if 'alternate' not in attr(tag, 'rel').lower():
            continue
        if not re.search(r'application/(rss|atom)\+xml', attr(tag, 'type'), re.I):
            continue
        href = attr(tag, 'href')
        if href and not re.search(r'comments?/feed|/comments', href, re.I):
            out.append(urljoin(home_url, href))
    out.append(urljoin(home_url if home_url.endswith('/') else home_url + '/', 'feed/'))
    seen, uniq = set(), []
    for u in out:
        if u.startswith('http') and u not in seen:
            seen.add(u); uniq.append(u)
    return uniq[:4]


def live_feed(url):
    """The feed's newest post date when it parses and has a recent post, else None."""
    try:
        items = read_feed({'feed': url})
    except Exception:
        return None
    dates = [i['date'] for i in items if i.get('date') and i.get('title') and (i.get('link') or '').startswith('http')]
    if not dates:
        return None
    newest = max(dates)
    return newest if newest >= datetime.now(timezone.utc) - timedelta(days=ACTIVE_DAYS) else None


def check(entry):
    site = (entry.get('website_url') or '').strip()
    if not site.startswith('http'):
        site = 'https://' + site.lstrip('/')
    try:
        r = requests.get(site, headers=UA, timeout=12)
        page = r.text[:400000] if r.ok else ''
        home = r.url
    except requests.RequestException:
        return entry, None
    for u in candidates(home, page):
        if urlparse(u).netloc and live_feed(u):
            return entry, u
    return entry, None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--dry-run', action='store_true'); ap.add_argument('--limit', type=int, default=0)
    ap.add_argument('--recheck', action='store_true'); args = ap.parse_args()
    url = os.environ.get('SUPABASE_URL'); key = os.environ.get('SUPABASE_SERVICE_ROLE_KEY') or os.environ.get('SUPABASE_SERVICE_KEY')
    if not url or not key:
        sys.exit('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set')
    H = {'apikey': key, 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json'}
    rest = url.rstrip('/') + '/rest/v1/'
    entries = []
    for start in range(0, 100000, 1000):
        page = requests.get(rest + 'directory_entries', headers={**H, 'Range': '%d-%d' % (start, start + 999)}, timeout=30, params={
            'select': 'id,organization_name,website_url', 'status': 'eq.approved', 'website_url': 'not.is.null', 'order': 'id'}).json()
        entries += page
        if len(page) < 1000:
            break
    done = set() if args.recheck or not os.path.exists(DONE_FILE) else set(json.load(open(DONE_FILE)))
    todo = [e for e in entries if e['id'] not in done]
    if args.limit:
        todo = todo[:args.limit]
    print('%d listings with a website, %d to check' % (len(entries), len(todo)), flush=True)
    found, checked, t0 = [], 0, time.time()
    with ThreadPoolExecutor(WORKERS) as pool:
        for entry, feed in pool.map(check, todo):
            checked += 1
            done.add(entry['id'])
            if feed:
                # no 'active' here: a feed the admin switched off (spam) stays off when it is found again
                found.append({'entry_id': entry['id'], 'feed_url': feed[:500], 'last_ok_at': datetime.now(timezone.utc).isoformat(),
                              'fail_count': 0})
                print('  feed: %s -> %s' % (entry['organization_name'][:60], feed), flush=True)
            if checked % 200 == 0:
                print('checked %d/%d, feeds %d (%.0f s)' % (checked, len(todo), len(found), time.time() - t0), flush=True)
                if not args.dry_run:
                    save(rest, H, found); found = []
                    json.dump(sorted(done), open(DONE_FILE, 'w'))
    print('done: checked %d' % checked)
    if not args.dry_run:
        save(rest, H, found)
        os.makedirs(os.path.dirname(DONE_FILE), exist_ok=True)
        json.dump(sorted(done), open(DONE_FILE, 'w'))


def save(rest, H, rows):
    """Upsert (the same entry found again just refreshes its feed)."""
    if not rows:
        return
    r = requests.post(rest + 'directory_feeds', headers={**H, 'Prefer': 'resolution=merge-duplicates,return=minimal'},
                      params={'on_conflict': 'entry_id'}, data=json.dumps(rows), timeout=30)
    if r.status_code >= 300:
        print('  save failed %s: %s' % (r.status_code, r.text[:200]), flush=True)


if __name__ == '__main__':
    main()
