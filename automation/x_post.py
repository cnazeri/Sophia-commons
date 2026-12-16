#!/usr/bin/env python3
"""
The weekly newsletter as an X post (owner, 2026-11-18).

Once the weekly issue is sent it is published and lives in the Blog at /article/<id>. This script turns it
into a short X post: one or two plain sentences (written by Claude from the issue, or the issue's excerpt
when no key is set), up to three hashtags picked from a fixed list by what the issue is about, and the
Blog link. It never posts by itself: `post` needs --approved, which is given only after the owner approves
the exact text ("post it").

  python3 automation/x_post.py draft                 # newest sent issue -> automation/x_drafts/<id>.json
  python3 automation/x_post.py draft --text "..."    # replace the sentences (hashtags and link are added)
  python3 automation/x_post.py events                # Monday post: this week's events + /events link
  python3 automation/x_post.py events --text "..."   # replace the sentences
  python3 automation/x_post.py reel                  # X post from the newest Instagram Reel not yet on X
  python3 automation/x_post.py reel --if-new --post-now   # scheduled run: Sun/Tue/Thu/Sat (owner, 2026-12-03)
  python3 automation/x_post.py reel --events --post-now   # Monday: the events Reel's lineup, after it posts (2026-12-07)
  python3 automation/x_post.py show                  # print the current draft and its length
  python3 automation/x_post.py post --approved       # post via Composio, then fill the home page X card
                                                     # (X_LATEST_POST in sophia_commons_v9.js; deploy after)
Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_SERVICE_KEY), ANTHROPIC_API_KEY (optional).
"""
import argparse
import html
import json
import os
import re
import subprocess
import sys
from datetime import datetime, timedelta, timezone

import requests

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
DRAFTS = os.path.join(HERE, 'x_drafts')
JS = os.path.join(ROOT, 'sophia_commons_v9.js')
SITE = 'https://sophiacommons.org'
HANDLE = 'AnthroWLD'
MODEL = os.environ.get('X_POST_MODEL', 'claude-haiku-5-5')
LIMIT = 280            # X counts every link as 23 characters
LINK_LEN = 23
SENTENCE_MAX = 190
# Hashtags: always the first, then up to two of the rest, the ones the issue mentions most (owner, 2026-11-18)
BASE_TAG = '#Anthroposophy'
TAGS = [
    ('#WaldorfEducation', r'\bwaldorf|steiner school'),
    ('#Biodynamic', r'biodynamic'),
    ('#Camphill', r'camphill'),
    ('#RudolfSteiner', r'rudolf steiner'),
    ('#Eurythmy', r'eurythm'),
    ('#Advent', r'\badvent\b|holy nights'),
    ('#ChristianCommunity', r'christian community|christengemeinschaft'),
    ('#AnthroposophicMedicine', r'anthroposophic medicine|mistletoe'),
]


def load_env():
    for p in (os.path.join(ROOT, '.env'), os.path.join(ROOT, '..', '.env')):
        if os.path.exists(p):
            for line in open(p):
                if '=' in line and not line.lstrip().startswith('#'):
                    k, v = line.strip().split('=', 1)
                    os.environ.setdefault(k, v.strip('"\''))


def supabase():
    url = os.environ['SUPABASE_URL']
    key = os.environ.get('SUPABASE_SERVICE_ROLE_KEY') or os.environ['SUPABASE_SERVICE_KEY']
    return url, {'apikey': key, 'Authorization': 'Bearer ' + key}


def latest_issue(news_id=None):
    url, H = supabase()
    params = {'select': 'id,title,excerpt,body,published_at', 'tags': 'cs.{weekly-digest}', 'status': 'eq.published',
              'order': 'published_at.desc', 'limit': '1'}
    if news_id:
        params['id'] = 'eq.' + news_id
    rows = requests.get(url + '/rest/v1/news', headers=H, params=params, timeout=30).json()
    if not rows:
        sys.exit('No sent weekly issue found (it must be sent and published first).')
    return rows[0]


def plain(s):
    t = re.sub(r'(?is)<(script|style)\b.*?</\1>', ' ', s or '')
    t = html.unescape(re.sub(r'<[^>]+>', ' ', t))
    return re.sub(r'\s+', ' ', t).strip()


def clean(s):
    """Plain keyboard characters only (owner's rule): no dashes, curly quotes or emoji."""
    s = s.replace('—', ', ').replace('–', '-').replace('‘', "'").replace('’', "'")
    s = s.replace('“', '"').replace('”', '"').replace('…', '...')
    s = ''.join(ch for ch in s if ord(ch) < 0x2000 or ch in 'äöüÄÖÜßéèàç')
    return re.sub(r'\s+', ' ', s).strip()


def pick_tags(text):
    low = text.lower()
    hits = sorted(((len(re.findall(rx, low)), tag) for tag, rx in TAGS), reverse=True)
    return [BASE_TAG] + [tag for n, tag in hits if n > 0][:2]


def sentences(issue):
    key = os.environ.get('ANTHROPIC_API_KEY')
    fallback = clean(issue.get('excerpt') or issue['title'])
    if not key:
        return fallback
    prompt = (f"This is this week's Anthroposophy newsletter (sophiacommons.org), a free directory of the anthroposophical community. "
              f"Write the text of a post for X about it: one or two short, warm, plain sentences, at most {SENTENCE_MAX} "
              f"characters, naming two or three concrete things in this issue. No hashtags, no links, no emoji, no em or "
              f"en dashes, no exclamation marks, no 'delve' or similar filler. Return only the post text.\n\n"
              f"TITLE: {issue['title']}\nSUMMARY: {issue.get('excerpt') or ''}\n\nISSUE TEXT:\n{plain(issue['body'])[:12000]}")
    try:
        r = requests.post('https://api.anthropic.com/v1/messages', timeout=90,
                          headers={'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json'},
                          json={'model': MODEL, 'max_tokens': 1500, 'messages': [{'role': 'user', 'content': prompt}]})
        r.raise_for_status()
        out = clean(''.join(b.get('text', '') for b in r.json().get('content', []) if b.get('type') == 'text')).strip('"')
        return out if 20 <= len(out) <= SENTENCE_MAX + 40 else fallback
    except (requests.RequestException, ValueError) as e:
        print(f'Claude unavailable ({e}); using the issue summary.')
        return fallback


def compose(text, tags, link):
    body = f'{text}\n\n{" ".join(tags)}\n{link}'
    length = len(body) - len(link) + LINK_LEN
    return body, length


def draft_path(news_id):
    return os.path.join(DRAFTS, news_id + '.json')


def newest_draft():
    files = sorted((os.path.join(DRAFTS, f) for f in os.listdir(DRAFTS) if f.endswith('.json')), key=os.path.getmtime) \
        if os.path.isdir(DRAFTS) else []
    if not files:
        sys.exit('No draft yet. Run: python3 automation/x_post.py draft')
    return json.load(open(files[-1]))


def save(d):
    os.makedirs(DRAFTS, exist_ok=True)
    json.dump(d, open(draft_path(d['news_id']), 'w'), indent=2, ensure_ascii=False)
    log_post(d)


def log_post(d):
    """Copy the draft or post to the x_posts table for the Admin "X posts" tab (owner, 2026-11-20).
    The local file stays the source of truth; a failed copy only prints a warning."""
    try:
        url, H = supabase()
        # Never turn a post that already went out (or is going out) back into a draft
        cur = requests.get(url + '/rest/v1/x_posts', headers=H, timeout=30,
                           params={'select': 'status', 'id': 'eq.' + d['news_id']}).json()
        if cur and isinstance(cur, list) and cur[0].get('status') in ('posted', 'posting') and not d.get('posted_url'):
            print('(This post already went out; the Admin X posts tab keeps the sent version.)')
            return
        row = {'id': d['news_id'], 'kind': d.get('kind') or ('events' if d['news_id'].startswith('events-') else 'newsletter'),
               'title': d.get('title'), 'post': d['post'], 'text': d.get('text'), 'length': d.get('length'),
               'status': 'posted' if d.get('posted_url') else 'draft', 'posted_url': d.get('posted_url'),
               'drafted_at': d.get('drafted_at') or datetime.now(timezone.utc).isoformat(), 'posted_at': d.get('posted_at')}
        r = requests.post(url + '/rest/v1/x_posts', json=row, timeout=30,
                          headers={**H, 'Content-Type': 'application/json', 'Prefer': 'resolution=merge-duplicates,return=minimal'})
        if r.status_code >= 300:
            print(f'(Admin X posts tab not updated: HTTP {r.status_code})')
    except Exception as e:
        print(f'(Admin X posts tab not updated: {e})')


def show(d):
    print('\n' + d['post'] + '\n')
    print(f"{d['length']} of {LIMIT} characters (the link counts as {LINK_LEN}). Issue: {d['title']}")
    if d.get('posted_url'):
        print('Posted: ' + d['posted_url'])


def already_drafted(post_id):
    """True when the Admin X posts tab already has this post (automatic runs leave it alone)."""
    url, H = supabase()
    r = requests.get(url + '/rest/v1/x_posts', headers=H, timeout=30, params={'select': 'id', 'id': 'eq.' + post_id})
    return r.ok and bool(r.json())


def auto_post(post_id):
    """Owner rule 2026-11-20: the Friday newsletter post and the Monday events post go out on their own.
    Posts through the website's x-post function (the X keys live there), never twice."""
    url, H = supabase()
    cur = requests.get(url + '/rest/v1/x_posts', headers=H, timeout=30, params={'select': 'status,posted_url', 'id': 'eq.' + post_id}).json()
    if not cur:
        sys.exit('No draft to post.')
    if cur[0]['status'] != 'draft':
        print('Already ' + cur[0]['status'] + ': ' + str(cur[0].get('posted_url') or '')); return
    r = requests.post(url + '/functions/v1/x-post', headers={**H, 'Content-Type': 'application/json'},
                      json={'id': post_id, 'auto': True}, timeout=120)
    out = r.json() if r.headers.get('content-type', '').startswith('application/json') else {}
    if not r.ok or not out.get('url'):
        sys.exit(f"Post failed: {out.get('error') or r.status_code}")
    print('Posted: ' + out['url'])


def cmd_draft(a):
    issue = latest_issue(a.id)
    if a.if_new:
        # Automatic Friday run: only this week's issue, and only once
        age = datetime.now(timezone.utc) - datetime.fromisoformat(issue['published_at'].replace('Z', '+00:00'))
        if age > timedelta(days=4):
            print('No issue sent in the last 4 days; nothing drafted.'); return
        if already_drafted(issue['id']):
            print('This issue already has an X draft; left as it is.')
            if a.post_now:
                auto_post(issue['id'])
            return
    text = clean(a.text) if a.text else sentences(issue)
    tags = pick_tags(issue['title'] + ' ' + (issue.get('excerpt') or '') + ' ' + plain(issue['body']))
    link = f"{SITE}/article/{issue['id']}"
    post, length = compose(text, tags, link)
    while length > LIMIT and len(tags) > 1:      # too long: drop hashtags from the end, never the link
        tags = tags[:-1]
        post, length = compose(text, tags, link)
    if length > LIMIT:
        sys.exit(f'Too long ({length}); shorten it with --text.')
    d = {'news_id': issue['id'], 'title': issue['title'], 'text': text, 'tags': tags, 'link': link,
         'post': post, 'length': length, 'drafted_at': datetime.now(timezone.utc).isoformat()}
    if a.preview:
        show(d)
        print('Preview only: no draft saved, nothing posted.')
        return
    save(d)
    show(d)
    if a.post_now:
        auto_post(d['news_id']); return
    print('Nothing was posted yet: post it from Admin > X posts.')


EVENTS_TAG = '#AnthroposophyEvents'
TITLE_MAX = 70


def week_events(monday):
    """Public events that start Monday to Sunday of the given week (UTC days)."""
    url, H = supabase()
    end = monday + timedelta(days=7)
    rows = requests.get(url + '/rest/v1/events', headers=H, timeout=30, params={
        'select': 'id,title,title_en,description,description_en,is_online,city,country,featured,start_date',
        'status': 'in.(upcoming,ongoing)', 'and': f'(start_date.gte.{monday:%Y-%m-%d},start_date.lt.{end:%Y-%m-%d})',
        'order': 'featured.desc,start_date.asc', 'limit': '500'}).json()
    if not isinstance(rows, list):
        sys.exit(f'Could not read events: {rows}')
    return rows


def short_title(e):
    t = clean(e.get('title_en') or e['title'])
    t = re.split(r'\s*[|(]\s*', t)[0].strip(' :-')
    return t if len(t) <= TITLE_MAX else ''


def events_text(evs, n=2):
    """Two plain sentences from the week's calendar: the count, how many online, and two named events."""
    online = sum(1 for e in evs if e.get('is_online'))
    places = sorted({e['city'] for e in evs if e.get('city') and not e.get('is_online')})
    picks, seen = [], set()
    for e in evs:
        t = short_title(e)
        if t and t.lower() not in seen:
            seen.add(t.lower())
            picks.append(t + (' (online)' if e.get('is_online') else f" in {e['city']}" if e.get('city') else ''))
        if len(picks) >= n:
            break
    first = f'{len(evs)} anthroposophical events this week on the Anthroposophy calendar'
    first += f', {online} of them online.' if online else '.'
    if picks:
        second = 'Among them: ' + ' and '.join(picks) + '.'
    elif places and n:
        second = 'In ' + ', '.join(places[:3]) + ' and more.'
    else:
        second = ''
    return clean(f'{first} {second}'.strip())


def cmd_events(a):
    today = datetime.now(timezone.utc).date()
    monday = today - timedelta(days=today.weekday()) if not a.next else today + timedelta(days=7 - today.weekday())
    if a.if_new and already_drafted(f'events-{monday}'):
        print('This week already has an events draft; left as it is.')
        if a.post_now:
            auto_post(f'events-{monday}')
        return
    evs = week_events(monday)
    if not evs:
        sys.exit(f'No events on the calendar for the week of {monday}; nothing drafted.')
    blob = ' '.join((e.get('title_en') or e['title']) + ' ' + (e.get('description_en') or e.get('description') or '') for e in evs)
    tags = pick_tags(blob)[:2] + [EVENTS_TAG]
    link = f'{SITE}/events'
    # Too long: name fewer events first, keep the hashtags; the link always stays
    for n in ((None,) if a.text else (2, 1, 0)):
        text = clean(a.text) if a.text else events_text(evs, n)
        post, length = compose(text, tags, link)
        if length <= LIMIT:
            break
    if length > LIMIT:
        sys.exit(f'Too long ({length}); shorten it with --text.')
    d = {'news_id': f'events-{monday}', 'title': f'Events, week of {monday} ({len(evs)} events)', 'text': text,
         'tags': tags, 'link': link, 'post': post, 'length': length, 'drafted_at': datetime.now(timezone.utc).isoformat()}
    if a.preview:
        show(d)
        print('Preview only: no draft saved, nothing posted.')
        return
    if os.path.exists(draft_path(d['news_id'])) and json.load(open(draft_path(d['news_id']))).get('posted_url'):
        sys.exit('This week\'s events post already went out.')
    save(d)
    show(d)
    if a.post_now:
        auto_post(d['news_id']); return
    print('Nothing was posted yet: post it from Admin > X posts.')


def tweet_id(obj):
    if isinstance(obj, dict):
        if re.fullmatch(r'\d{6,25}', str(obj.get('id', ''))):
            return str(obj['id'])
        for v in obj.values():
            found = tweet_id(v)
            if found:
                return found
    if isinstance(obj, list):
        for v in obj:
            found = tweet_id(v)
            if found:
                return found
    return None


def fill_card(d):
    """Put the post into the home page X card (X_LATEST_POST); the site shows it after the next deploy."""
    card = {'url': d['posted_url'], 'text': d['text'], 'date': d['posted_at'][:10]}
    src = open(JS).read()
    new, n = re.subn(r'^var X_LATEST_POST = .*;$', 'var X_LATEST_POST = ' + json.dumps(card, ensure_ascii=False) + ';',
                     src, count=1, flags=re.M)
    if n != 1:
        sys.exit('Could not find X_LATEST_POST in sophia_commons_v9.js; the post went out, fill the card by hand.')
    open(JS, 'w').write(new)


def cmd_post(a):
    if not a.approved:
        sys.exit('Refusing to post: add --approved only after the owner approves this exact text.')
    d = json.load(open(draft_path(a.id))) if a.id else newest_draft()
    if d.get('posted_url'):
        sys.exit('Already posted: ' + d['posted_url'])
    show(d)
    r = subprocess.run(['composio', 'execute', 'TWITTER_CREATION_OF_A_POST', '-d', json.dumps({'text': d['post']})],
                       capture_output=True, text=True, timeout=120)
    out = r.stdout.strip()
    try:
        tid = tweet_id(json.loads(out[out.find('{'):]))
    except ValueError:
        tid = None
    if r.returncode != 0 or not tid:
        sys.exit(f'Post failed or no post id came back:\n{out[-800:]}\n{r.stderr[-400:]}')
    d['posted_url'] = f'https://x.com/{HANDLE}/status/{tid}'
    d['posted_at'] = datetime.now(timezone.utc).isoformat()
    save(d)
    fill_card(d)
    print('Posted: ' + d['posted_url'])
    print('The home page X card is filled in sophia_commons_v9.js: deploy a preview, then go live.')


# ── X posts from the Instagram Reels (owner, 2026-12-03: "a tweet every other day, 4 per week, based on the
# Instagram Reels"). Each scheduled run takes the newest Reel posted in the last 4 days that has not been on X yet
# (x_posts id "reel-<instagram_posts id>") and posts it on its own. Nothing fresh: nothing is posted.
REEL_DAYS = 4
LINK_RX = re.compile(r'(?:https?://)?(?:www\.)?sophiacommons\.org(?:/[^\s)\]>"\']*)?', re.I)


def reel_link(reel):
    m = LINK_RX.search(reel.get('caption') or '')
    if m:
        u = m.group(0).rstrip('.,;:')
        return u if u.lower().startswith('http') else 'https://' + u
    return SITE + ('/events' if reel.get('kind') == 'events' else '')


def reel_title(reel):
    return re.sub(r'\s*\[[0-9a-f-]{36}\]', '', reel.get('title') or '').strip()   # spotlight ids live in the title


def reel_sentences(reel):
    title, caption = reel_title(reel), plain(reel.get('caption') or '')
    caption = LINK_RX.sub('', caption)
    first = clean(re.split(r'(?<=[.?!])\s', caption.strip(), maxsplit=1)[0]) if caption.strip() else title
    fallback = first if len(first) <= SENTENCE_MAX else first[:SENTENCE_MAX - 3].rsplit(' ', 1)[0] + '...'
    key = os.environ.get('ANTHROPIC_API_KEY')
    if not key:
        return fallback
    prompt = (f"Anthroposophy (sophiacommons.org) is a free directory and events calendar for the anthroposophical community. This is the "
              f"caption of today's Instagram Reel. Write the text of a post for X about the same thing: one or two short, "
              f"warm, plain sentences, at most {SENTENCE_MAX} characters, with one concrete detail from the caption. "
              f"No hashtags, no links, no emoji, no em or en dashes, no exclamation marks, no filler. Return only the "
              f"post text.\n\nTITLE: {title}\n\nCAPTION:\n{caption[:4000]}")
    try:
        r = requests.post('https://api.anthropic.com/v1/messages', timeout=90,
                          headers={'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json'},
                          json={'model': MODEL, 'max_tokens': 800, 'messages': [{'role': 'user', 'content': prompt}]})
        r.raise_for_status()
        out = clean(''.join(b.get('text', '') for b in r.json().get('content', []) if b.get('type') == 'text')).strip('"')
        return out if 20 <= len(out) <= SENTENCE_MAX + 40 else fallback
    except (requests.RequestException, ValueError) as e:
        print(f'Claude unavailable ({e}); using the caption.')
        return fallback


def cmd_reel(a):
    url, H = supabase()
    now = datetime.now(timezone.utc)
    if a.if_new and not (a.newsletter or a.events):
        # One Reel post per scheduled day: the backup runs that day find it and stop
        recent = requests.get(url + '/rest/v1/x_posts', headers=H, timeout=30, params={
            'select': 'id,status', 'id': 'like.reel-*', 'drafted_at': 'gte.' + (now - timedelta(hours=20)).isoformat()}).json()
        if recent:
            print('A Reel post was already made today: ' + recent[0]['id'])
            if a.post_now and recent[0]['status'] == 'draft':
                auto_post(recent[0]['id'])
            return
    reels = requests.get(url + '/rest/v1/instagram_posts', headers=H, timeout=30, params={
        'select': 'id,kind,title,caption,posted_url,posted_at', 'status': 'eq.posted',
        'posted_at': 'gte.' + (now - timedelta(days=REEL_DAYS)).isoformat(), 'order': 'posted_at.desc', 'limit': '20'}).json()
    done = {r['id'] for r in requests.get(url + '/rest/v1/x_posts', headers=H, timeout=30,
                                          params={'select': 'id', 'id': 'like.reel-*'}).json()}
    fresh = [r for r in reels if 'reel-' + r['id'] not in done]
    # The newsletter and Monday events Reels always get their X post, even when a newer daily Reel came after them
    # (owner, 2026-12-05: the Dec 4 newsletter got no X post because the Saturday run took the day's exercise Reel)
    if a.newsletter:
        # Owner, 2026-12-05: every newsletter gets its X post the day it goes out, on top of the 4 a week
        fresh = [r for r in fresh if r.get('kind') == 'newsletter']
    if a.events:
        # Owner, 2026-12-07: Monday's events Reel goes to X the same morning, the same lineup, on top of the 4 a week
        fresh = [r for r in fresh if r.get('kind') == 'events' and r.get('posted_at', '')[:10] >= (now - timedelta(days=1)).date().isoformat()]
    reel = next((r for r in fresh if r.get('kind') in ('newsletter', 'events')), None) or (fresh[0] if fresh else None)
    if not reel:
        print(f'No Instagram Reel from the last {REEL_DAYS} days that is not on X yet; nothing posted.'); return
    text = clean(a.text) if a.text else reel_sentences(reel)
    tags = pick_tags(reel_title(reel) + ' ' + (reel.get('caption') or ''))
    link = reel_link(reel)
    post, length = compose(text, tags, link)
    while length > LIMIT and len(tags) > 1:
        tags = tags[:-1]
        post, length = compose(text, tags, link)
    if length > LIMIT:
        sys.exit(f'Too long ({length}); shorten it with --text.')
    d = {'news_id': 'reel-' + reel['id'], 'kind': 'other', 'title': 'From the Reel: ' + reel_title(reel), 'text': text,
         'tags': tags, 'link': link, 'post': post, 'length': length, 'drafted_at': now.isoformat()}
    if a.preview:
        show(d)
        print('Preview only: no draft saved, nothing posted.')
        return
    save(d)
    show(d)
    if a.post_now:
        auto_post(d['news_id']); return
    print('Nothing was posted yet: post it from Admin > X posts.')


def main():
    load_env()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest='cmd', required=True)
    p = sub.add_parser('draft'); p.add_argument('--id'); p.add_argument('--text')
    p.add_argument('--preview', action='store_true', help='print the draft without saving it')
    p.add_argument('--if-new', action='store_true', help='automatic run: skip if already drafted or no issue this week')
    p.add_argument('--post-now', action='store_true', help='post right after drafting (scheduled weekly run, owner rule 2026-11-20)')
    p = sub.add_parser('events'); p.add_argument('--text'); p.add_argument('--preview', action='store_true')
    p.add_argument('--next', action='store_true', help="next week's Monday instead of this week")
    p.add_argument('--if-new', action='store_true', help='automatic run: skip if this week is already drafted')
    p.add_argument('--post-now', action='store_true', help='post right after drafting (scheduled weekly run, owner rule 2026-11-20)')
    p = sub.add_parser('reel'); p.add_argument('--text'); p.add_argument('--preview', action='store_true')
    p.add_argument('--if-new', action='store_true', help='scheduled run: skip if a Reel post was already made today')
    p.add_argument('--post-now', action='store_true', help='post right after drafting (owner rule 2026-12-03)')
    p.add_argument('--newsletter', action='store_true', help="only this week's newsletter Reel, on the day it goes out")
    p.add_argument('--events', action='store_true', help="only Monday's events Reel, the day it goes out")
    sub.add_parser('show')
    p = sub.add_parser('post'); p.add_argument('--id'); p.add_argument('--approved', action='store_true')
    a = ap.parse_args()
    if a.cmd == 'draft':
        cmd_draft(a)
    elif a.cmd == 'events':
        cmd_events(a)
    elif a.cmd == 'reel':
        cmd_reel(a)
    elif a.cmd == 'show':
        show(newest_draft())
    else:
        cmd_post(a)


if __name__ == '__main__':
    main()
