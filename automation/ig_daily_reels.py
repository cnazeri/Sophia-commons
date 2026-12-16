"""
At least one Instagram Reel every day (owner, 2026-11-25). Runs every evening (Pacific time); if no Reel went out
that day (Monday events, Friday newsletter or a festival), it posts one of these, with music and the usual end card.
Weekly plan (owner, 2026-12-07):

  Tuesday    Two biodynamic or Demeter farms from the directory, picture and description, never repeated.
  Wednesday  Three online resources from the Resources page (index.html), never repeated until all are shown.
  Thursday   Two Waldorf schools from the directory, picture and description, never repeated.
  Saturday   Two anthroposophic medicine practices or clinics from the directory, never repeated.
  Sunday     A launch or new product from automation/ig_launches.json (the next ready one not yet posted).
  Any other day, and whenever the above has nothing to show: that day's exercise from Rudolf Steiner's
            "For the days of the week" (GA 245), in Sophia Commons' own English (mobile/src/data/day-exercises.json).
  Still available by hand: --as spotlight (one listing), --as weekend (this weekend's gatherings).

  python3 automation/instagram_post.py preview --daily [--as farms|resources|schools|medicine|launches|spotlight|weekend|exercise]   # builds it; posts nothing
  python3 automation/instagram_post.py post --daily                                       # posts once, only if needed
"""
import json
import os
import re
import sys
from datetime import datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

import requests
from PIL import Image, ImageDraw

from instagram_post import (CALENDAR_URL, CAPTION_MAX, H, HASHTAG_MAX, MAX_SLIDES, SITE, W, _pic_key, centered,
                            claim_check, clean, event_line, events_reel_pictures, frame_jpeg, ship, supabase)
from ig_more_reels import BG, CATEGORY_WORDS, GOLD, INK, SOFT, anthro, jpeg, listing_frame, wrap

PACIFIC = ZoneInfo('America/Los_Angeles')   # the owner's day: "one Reel a day" is counted in Pacific time
EXERCISES = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                         'mobile', 'src', 'data', 'day-exercises.json')
WEEKEND_MIN = 2          # fewer new weekend pictures than this: the exercise instead
CHUNK_WORDS = 34         # words of text on one card (each card stays up twice as long, about 5.5 s)
SPOTLIGHT_WORDS = 70     # description words shown on the spotlight's cards
SITE_HOST = SITE.replace('https://', '')
KIND_LABEL = {'waldorf': 'Waldorf education', 'biodynamic': 'Biodynamic farming', 'camphill': 'Camphill community',
              'community': 'Community', 'christian_community': 'The Christian Community',
              'medicine': 'Anthroposophic medicine', 'eurythmy': 'Eurythmy and the arts',
              'societies': 'Anthroposophical society', 'eldercare': 'Eldercare'}


def today_pacific():
    return datetime.now(PACIFIC).date()


def posted_today(day):
    """True when a Reel was posted (or is being posted) on this Pacific day."""
    url, hd = supabase()
    start = datetime.combine(day, time(0), PACIFIC).astimezone(timezone.utc).isoformat()
    rows = requests.get(url + '/rest/v1/instagram_posts', headers=hd, timeout=30, params={
        'select': 'id', 'status': 'in.(posted,posting)', 'drafted_at': f'gte.{start}', 'limit': '1'}).json()
    if not isinstance(rows, list):
        sys.exit(f'Could not read instagram_posts: {rows}')
    return bool(rows)


def tags(*extra):
    return ' '.join(list(dict.fromkeys(['#Anthroposophy', *extra, '#AnthroposophyWorld']))[:HASHTAG_MAX])


def text_card(lines, head=None, foot=None):
    """Lines of text centered on the site's ivory, with an optional gold heading and a small footer."""
    out = Image.new('RGB', (W, H), BG)
    draw = ImageDraw.Draw(out)
    font, step = anthro(60), 86
    block = len(lines) * step + (130 if head else 0)
    y = (H - block) // 2 - 60
    if head:
        centered(draw, y, head, anthro(46, True), GOLD)
        draw.line((W // 2 - 60, y + 84, W // 2 + 60, y + 84), fill=GOLD, width=3)
        y += 130
    for i, line in enumerate(lines):
        centered(draw, y + i * step, line, font, INK)
    if foot:
        centered(draw, H - 330, foot, anthro(36), SOFT)
    return jpeg(out)


def chunks(text, words=CHUNK_WORDS):
    """Splits text into card-sized pieces, breaking after a sentence where it can."""
    sentences = re.split(r'(?<=[.;:!?])\s+', text.strip())
    out, cur = [], ''
    for s in sentences:
        trial = (cur + ' ' + s).strip()
        if cur and len(trial.split()) > words:
            out.append(cur)
            cur = s
        else:
            cur = trial
    if cur:
        out.append(cur)
    # a single sentence longer than a card is cut by words
    final = []
    for c in out:
        w = c.split()
        final += [' '.join(w[i:i + words + 8]) for i in range(0, len(w), words + 8)]
    return final


def card_lines(text):
    draw = ImageDraw.Draw(Image.new('RGB', (W, 10)))
    return wrap(draw, text, anthro(60), W - 190)


# ---------- the day's exercise ----------

def exercise_reel(day):
    data = json.load(open(EXERCISES, encoding='utf-8'))
    wd = (day.weekday() + 1) % 7        # the file counts Sunday as 0
    ex = next(x for x in data['days'] if x['day'] == wd)
    weekday = f'{day:%A}'
    out = Image.new('RGB', (W, H), BG)
    draw = ImageDraw.Draw(out)
    centered(draw, 520, 'For the days of the week', anthro(52), SOFT)
    centered(draw, 650, weekday, anthro(120, True), INK)
    for i, line in enumerate(wrap(draw, ex['name'], anthro(78, True), W - 160)):
        centered(draw, 860 + i * 96, line, anthro(78, True), GOLD)
    centered(draw, 1080, ex['theme'], anthro(50), SOFT)
    centered(draw, H - 360, 'Rudolf Steiner, GA 245', anthro(40), SOFT)
    title = jpeg(out)
    frames = [title, title]
    for piece in chunks(' '.join(ex['text'])):
        card = text_card(card_lines(piece), head=ex['name'])
        frames += [card, card]
        if len(frames) >= MAX_SLIDES:
            break
    daily = data['daily']
    caption = '\n\n'.join([
        f"{weekday}: {ex['name'].lower()} ({ex['theme'].lower()})",
        *ex['text'],
        f"And every day, {daily['name'].lower()}: {daily['text'][0]}",
        f"From Rudolf Steiner's exercises for the days of the week (GA 245), in Anthroposophy.world's own English. "
        f"All eight are on {SITE_HOST}.",
        tags('#RudolfSteiner', '#Meditation', '#InnerWork'),
    ])
    row = {'kind': 'other', 'title': f'Day exercise: {weekday}, {ex["name"]}'}
    return row, frames[:MAX_SLIDES], caption


# ---------- listing spotlight ----------

def spotlighted():
    """Listing ids already in a spotlight (kept in the post titles)."""
    url, hd = supabase()
    rows = requests.get(url + '/rest/v1/instagram_posts', headers=hd, timeout=30, params={
        'select': 'title', 'id': 'like.daily-*',
        'or': '(title.like.Listing spotlight*,title.like.Farm spotlight*,title.like.School spotlight*,title.like.Medicine spotlight*)'}).json()
    return {m for r in (rows if isinstance(rows, list) else []) for m in re.findall(r'\[([0-9a-f-]{36})\]', r['title'] or '')}


def readable(r):
    """The Reel font has plain Latin letters only (accents and Cyrillic show as boxes, 2026-12-07), and the
    cards should read in English: plain-letter name, place and description with everyday English words."""
    text = ' '.join(str(r.get(k) or '') for k in ('organization_name', 'location', 'country', 'description'))
    return text.isascii() and len(re.findall(r'\b(the|and|of|for|with|our|is)\b', ' ' + text.lower())) >= 3


def short_name(name):
    """Drop a bracketed second name so the title fits: 'School X (Shkola X)' -> 'School X'."""
    return re.sub(r'\s*\(.*$', '', name).strip() or name


def pick_listing(category=None, count=1):
    """Verified listings first, with a real picture (not a logo) and a description, never shown before.
    count > 1 returns a list (Tuesday's farms); count 1 returns one listing or None."""
    url, hd = supabase()
    used = spotlighted()
    found = []
    for verified in ('true', None):
        params = {'select': 'id,organization_name,location,country,category,photo_url,description,website_url',
                  'status': 'eq.approved', 'photo_url': 'not.is.null', 'description': 'not.is.null',
                  'category': ('eq.' + category) if category else 'neq.online',   # a real place
                  'order': 'id', 'limit': '300'}
        if verified:
            params['is_verified'] = 'is.true'
        rows = requests.get(url + '/rest/v1/directory_entries', headers=hd, timeout=30, params=params).json()
        if not isinstance(rows, list):
            sys.exit(f'Could not read directory_entries: {rows}')
        for r in rows:
            desc = clean(r.get('description') or '')
            if r['id'] not in used and r['id'] not in {f['id'] for f in found} \
                    and not r['photo_url'].endswith('#contain') and len(desc.split()) >= 15 and readable(r):
                found.append(r)
                if len(found) == count:
                    return found if count > 1 else r
    return None


def spotlight_reel(day):
    r = pick_listing()
    if not r:
        return None
    name = clean(r['organization_name'])
    place = clean(r.get('location') or r.get('country') or '')
    kind = KIND_LABEL.get(r.get('category') or '', '')
    out = Image.new('RGB', (W, H), BG)
    draw = ImageDraw.Draw(out)
    centered(draw, 560, 'Listing spotlight', anthro(56), SOFT)
    lines = wrap(draw, name, anthro(92, True), W - 150)[:3]
    for i, line in enumerate(lines):
        centered(draw, 690 + i * 112, line, anthro(92, True), INK)
    y = 690 + len(lines) * 112 + 40
    if place:
        centered(draw, y, place[:46], anthro(54), GOLD)
    if kind:
        centered(draw, y + 100, kind, anthro(44), SOFT)
    title = jpeg(out)
    try:
        photo = listing_frame(r)
    except Exception as err:
        print(f'spotlight picture unreadable ({err}); trying the exercise instead')
        return None
    frames = [title, title, photo, photo]
    desc = clean(r['description'])
    words = desc.split()
    shown = ' '.join(words[:SPOTLIGHT_WORDS]) + ('...' if len(words) > SPOTLIGHT_WORDS else '')
    for piece in chunks(shown):
        card = text_card(card_lines(piece), head=name if len(name) <= 30 else 'About them')
        frames += [card, card]
    body = desc if len(desc) <= 900 else desc[:880].rsplit(' ', 1)[0] + '...'
    caption = '\n\n'.join(filter(None, [
        f'Listing spotlight: {name}' + (f', {place}' if place else ''),
        body,
        f"sophiacommons.org/listing/{r['id']}",
        f"Their website: {r['website_url']}" if r.get('website_url') else '',
        f'One of thousands of schools, farms, clinics and communities in the free directory at {SITE_HOST}. '
        'Is yours listed?',
        tags(*(['#' + CATEGORY_WORDS[r['category']].title().replace(' ', '')] if CATEGORY_WORDS.get(r.get('category') or '') else []),
             '#RudolfSteiner'),
    ]))
    row = {'kind': 'other', 'title': f"Listing spotlight: {name} [{r['id']}]"}
    return row, frames[:MAX_SLIDES], caption


# ---------- Tuesday farms, Thursday Waldorf schools: two listings from the directory (owner, 2026-12-07) ----------

PAIR_WORDS = 40   # description words on each listing's card
PAIRS = {
    'farms': {'category': 'biodynamic', 'label': 'Biodynamic farm', 'title': 'Farm spotlight',
              'intro': 'Two biodynamic farms from the directory this Tuesday.',
              'outro': 'Hundreds of biodynamic and Demeter farms are in the free directory at {site}. Is yours listed?',
              'tags': ('#Biodynamic', '#Demeter', '#RudolfSteiner')},
    'medicine': {'category': 'medicine', 'label': 'Anthroposophic medicine', 'title': 'Medicine spotlight',
                 'intro': 'Two places for anthroposophic medicine from the directory this Saturday.',
                 'outro': 'Doctors, clinics, therapists and pharmacies are in the free directory at {site}. Is yours listed?',
                 'tags': ('#AnthroposophicMedicine', '#IntegrativeMedicine', '#RudolfSteiner')},
    'schools': {'category': 'waldorf', 'label': 'Waldorf school', 'title': 'School spotlight',
                'intro': 'Two Waldorf schools from the directory this Thursday.',
                'outro': 'Thousands of Waldorf schools and kindergartens are in the free directory at {site}. Is yours listed?',
                'tags': ('#WaldorfEducation', '#SteinerSchool', '#RudolfSteiner')},
}


def pair_title(r, label, n):
    name, place = short_name(clean(r['organization_name'])), clean(r.get('location') or r.get('country') or '')
    out = Image.new('RGB', (W, H), BG)
    draw = ImageDraw.Draw(out)
    centered(draw, 560, f'{label} {n} of 2', anthro(56), SOFT)
    lines = wrap(draw, name, anthro(92, True), W - 150)[:3]
    for i, line in enumerate(lines):
        centered(draw, 690 + i * 112, line, anthro(92, True), INK)
    if place:
        centered(draw, 690 + len(lines) * 112 + 40, place[:46], anthro(54), GOLD)
    return jpeg(out)


def pair_reel(kind):
    cfg = PAIRS[kind]
    picked = pick_listing(cfg['category'], 2)
    if not picked:
        return None
    frames, parts = [], []
    for n, r in enumerate(picked, 1):
        try:
            photo = listing_frame({**r, 'organization_name': short_name(clean(r['organization_name']))})
        except Exception as err:
            print(f'picture unreadable ({err}); trying the exercise instead')
            return None
        name = short_name(clean(r['organization_name']))
        desc = clean(r['description'])
        words = desc.split()
        shown = ' '.join(words[:PAIR_WORDS]) + ('...' if len(words) > PAIR_WORDS else '')
        card = text_card(card_lines(shown), head=name if len(name) <= 30 else 'About them')
        frames += [pair_title(r, cfg['label'], n), photo, photo, card]
        place = clean(r.get('location') or r.get('country') or '')
        body = desc if len(desc) <= 400 else desc[:380].rsplit(' ', 1)[0] + '...'
        parts.append('\n'.join(filter(None, [f'{n}. {name}' + (f', {place}' if place else ''), body,
                                             f"sophiacommons.org/listing/{r['id']}"])))
    caption = '\n\n'.join([cfg['intro'], *parts, cfg['outro'].format(site=SITE_HOST), tags(*cfg['tags'])])
    names = ' and '.join(f"{clean(r['organization_name'])} [{r['id']}]" for r in picked)
    return {'kind': 'other', 'title': f"{cfg['title']}: {names}"}, frames[:MAX_SLIDES], caption


def farms_reel(day):
    return pair_reel('farms')


def schools_reel(day):
    return pair_reel('schools')


def medicine_reel(day):
    return pair_reel('medicine')


# ---------- Sunday: launches and new products, from automation/ig_launches.json (owner, 2026-12-07) ----------

LAUNCHES = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'ig_launches.json')


def image_frame(path):
    """A picture from the repository (an app screenshot) fitted onto the ivory card."""
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    img = Image.open(os.path.join(root, path)).convert('RGB')
    img.thumbnail((W - 160, H - 360))
    out = Image.new('RGB', (W, H), BG)
    out.paste(img, ((W - img.width) // 2, (H - img.height) // 2))
    return jpeg(out)


def launches_reel(day):
    url, hd = supabase()
    done = {r['title'].split('[')[-1].rstrip(']') for r in requests.get(url + '/rest/v1/instagram_posts', headers=hd, timeout=30,
            params={'select': 'title', 'id': 'like.daily-*', 'title': 'like.Launch:*'}).json() if '[' in (r.get('title') or '')}
    item = next((x for x in json.load(open(LAUNCHES, encoding='utf-8'))['launches'] if x.get('ready') and x['id'] not in done), None)
    if not item:
        return None
    title = text_card(wrap(ImageDraw.Draw(Image.new('RGB', (W, H))), item['title'], anthro(60), W - 200)[:3],
                      head=item['head'], foot=item['link'])
    frames = [title, title]
    if item.get('image'):
        pic = image_frame(item['image'])
        frames += [pic, pic]
    for line in item['lines']:
        card = text_card(card_lines(line), head=item['title'] if len(item['title']) <= 30 else None, foot=item['link'])
        frames += [card, card]
    caption = '\n\n'.join([f"{item['head']}: {item['title']}", *item['lines'], item['link'], tags(*item.get('tags', []))])
    return {'kind': 'other', 'title': f"Launch: {item['title']} [{item['id']}]"}, frames[:MAX_SLIDES], caption


# ---------- Wednesday: three online resources from the Resources page (owner, 2026-12-07) ----------

INDEX_HTML = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'index.html')
RES_ROW = re.compile(r'<div class="lrow res-row"><a class="ltitle" href="([^"]+)"[^>]*>(.*?)</a>'
                     r'<span class="res-desc"[^>]*>(.*?)</span>', re.S)


def resources_shown():
    """Links already in a resources Reel (kept in the post titles)."""
    url, hd = supabase()
    rows = requests.get(url + '/rest/v1/instagram_posts', headers=hd, timeout=30, params={
        'select': 'title', 'id': 'like.daily-*', 'title': 'like.Online resources*'}).json()
    return {m for r in (rows if isinstance(rows, list) else []) for m in re.findall(r'\[(\S+?)\]', r['title'] or '')}


def resources_reel(day):
    from html import unescape
    used = resources_shown()
    rows = [(href if href.startswith('http') else 'https://' + SITE_HOST + href, clean(unescape(re.sub('<[^>]+>', '', t))),
             clean(unescape(re.sub('<[^>]+>', '', d)))) for href, t, d in RES_ROW.findall(open(INDEX_HTML, encoding='utf-8').read())]
    fresh = [r for r in rows if r[0] not in used and len(r[2].split()) >= 8]
    if len(fresh) < 3:
        used, fresh = set(), [r for r in rows if len(r[2].split()) >= 8]   # every resource shown once: start over
    picked = fresh[:3]
    if len(picked) < 3:
        return None
    title = text_card(['Three places', 'to read and learn', 'online'], head='Online resources',
                      foot='From the Resources page at ' + SITE_HOST)
    frames, parts = [title, title], []
    for n, (link, name, desc) in enumerate(picked, 1):
        words = desc.split()
        shown = ' '.join(words[:PAIR_WORDS]) + ('...' if len(words) > PAIR_WORDS else '')
        host = re.sub(r'^https?://(www\.)?', '', link).split('/')[0]
        card = text_card(card_lines(shown), head=name if len(name) <= 30 else f'Resource {n}', foot=host)
        frames += [card, card]
        parts.append(f'{n}. {name}\n{desc}\n{link}')
    caption = '\n\n'.join(['Three online resources for anthroposophical study and practice.', *parts,
                             f'More than 140 more on the Resources page at {SITE_HOST}.',
                             tags('#Anthroposophy', '#RudolfSteiner')])
    names = ' and '.join(f'{name} [{link}]' for link, name, _ in picked)
    return {'kind': 'other', 'title': f'Online resources: {names}'}, frames[:MAX_SLIDES], caption


# ---------- this weekend ----------

def weekend_reel(day):
    fri = day + timedelta(days=(4 - day.weekday()) % 7)
    sun = fri + timedelta(days=2)
    url, hd = supabase()
    evs = requests.get(url + '/rest/v1/events', headers=hd, timeout=30, params={
        'select': 'id,title,title_en,is_online,city,start_date,image_url',
        'status': 'in.(upcoming,ongoing)', 'order': 'featured.desc,start_date.asc', 'limit': '300',
        'and': f'(start_date.gte.{fri:%Y-%m-%d},start_date.lt.{sun + timedelta(days=1):%Y-%m-%d})'}).json()
    if not isinstance(evs, list):
        print(f'Could not read events: {evs}')
        return None
    shown = events_reel_pictures(day - timedelta(days=day.weekday()))
    pics, seen = [], set()
    for e in evs:
        src = e.get('image_url')
        if not src or 'festivals/' in src or _pic_key(src) in shown or _pic_key(src) in seen:
            continue
        seen.add(_pic_key(src))
        try:
            pics.append(frame_jpeg(src))
        except Exception as err:
            print(f'skip picture for {e["id"][:8]}: {err}')
        if len(pics) == MAX_SLIDES - 2:
            break
    if len(pics) < WEEKEND_MIN:
        print(f'{len(pics)} new weekend pictures (fewer than {WEEKEND_MIN}); the exercise instead.')
        return None
    out = Image.new('RGB', (W, H), BG)
    draw = ImageDraw.Draw(out)
    centered(draw, 640, 'This weekend', anthro(120, True), INK)
    centered(draw, 820, f'{fri:%B} {fri.day} to {sun:%B} {sun.day}' if fri.month != sun.month else f'{fri:%B} {fri.day} to {sun.day}',
             anthro(62, True), GOLD)
    centered(draw, 940, f'{len(evs)} gatherings, in person and online', anthro(50), SOFT)
    title = jpeg(out)
    blocks = [f"{event_line(e)}\nsophiacommons.org/event/{e['id']}" for e in sorted(evs, key=lambda e: e['start_date'])]
    head = f'This weekend on the Anthroposophy.world calendar: {len(evs)} gatherings, in person and online.'
    end = [f'The full calendar: {CALENDAR_URL}', tags('#Events', '#Waldorf', '#RudolfSteiner')]
    while blocks and len('\n\n'.join([head, *blocks, *end])) > CAPTION_MAX:
        blocks.pop()
    row = {'kind': 'other', 'title': f'This weekend, {fri} ({len(evs)} events)', 'event_ids': [e['id'] for e in evs][:20]}
    return row, [title, title] + pics, '\n\n'.join([head, *blocks[:12], *end])


# ---------- the daily run ----------

PLAN = {1: 'farms', 2: 'resources', 3: 'schools', 5: 'medicine', 6: 'launches'}   # Python weekday numbers, Tue to Sun
#   (owner, 2026-12-07); Monday events and Friday newsletter come from instagram.yml; any gap: the exercise
MAKERS = {'medicine': medicine_reel, 'launches': launches_reel, 'farms': farms_reel, 'schools': schools_reel, 'resources': resources_reel, 'spotlight': spotlight_reel, 'weekend': weekend_reel, 'exercise': exercise_reel}


def run_daily(cmd, force=None):
    day = today_pacific()
    post_id = f'daily-{day}'
    if cmd == 'post':
        if posted_today(day):
            print(f'A Reel already went out on {day}; nothing more needed.')
            return
        claim_check(post_id)
    kind = force or PLAN.get(day.weekday(), 'exercise')
    made = MAKERS[kind](day)
    if made is None and kind != 'exercise':
        made = exercise_reel(day)
    row, frames, caption = made
    ship(cmd, {**row, 'id': post_id}, frames, caption, post_id)
