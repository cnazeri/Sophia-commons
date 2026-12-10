"""Spiritual Science monthly article batch (owner, 2026-12-09: "one weekend a month").

On the first Saturday of each month (.github/workflows/ss-drafts.yml) this job:
  1. revises articles the owner sent back, using the owner's note, and returns them to review;
  2. writes every free Tuesday and Friday slot of next month (6:00 am Pacific, 3:00 pm in Germany),
     one English + German pair per slot from automation/ss/topics.json, festivals in their season,
     each with a Reddit draft (r/anthroposophy or r/Waldorf) that is due when its article goes live;
  3. reads matching public Sophia Commons content (upcoming events, recorded talks, news and blog
     posts; select only, never writes there) and offers it to the writer as optional material;
  4. checks every page against the editorial rules (automation/ss/rules.md, automation/ss_checks.py)
     and stores the result in the row's `checks` column, shown next to each draft in the Admin tab.

Nothing is published here. Drafts arrive in ss_articles as 'review'. The owner approves the month in
Sophia Commons > Admin > Spiritual Science articles; approval sets publish_at = planned_for, and
spiritualscience.app shows each article from its planned time on.

Run: python3 automation/ss_drafts.py [--dry-run] [--month 2026-12] [--count N] [--self-check]
     --month YYYY-MM  fill that month's free slots (at least 24 hours ahead) instead of next month's
     --count N        old weekly mode: keep N planned articles waiting
     --dry-run        write the pages to automation/ss/out/ and change nothing in the database
     --self-check     no network at all: check the templates, the topics and the plan for next month
"""
import argparse
import json
import os
import re
import sys
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import requests

from ss_checks import (SC, SITE, check, check_reddit, load_bank, load_context, plain_chars, read, strip_links)

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SS = os.path.join(HERE, 'ss')
TABLE = 'ss_articles'
MODEL = os.environ.get('SS_MODEL', 'claude-opus-5-5')
PACIFIC = ZoneInfo('America/Los_Angeles')
SLOTS = ((1, 6), (4, 6))        # (weekday, hour Pacific): Tuesday and Friday, 6:00 am
PER_WEEK = len(SLOTS)
LEAD = timedelta(hours=24)      # a slot must be at least this far ahead
SUBREDDITS = ('anthroposophy', 'Waldorf')
FOUNDER = '(I help run Spiritual Science, the site this comes from.)'


# ---------- inputs ----------

def load_env():
    for p in (os.path.join(ROOT, '.env'), os.path.join(ROOT, '..', '.env')):
        if os.path.exists(p):
            for line in open(p):
                if '=' in line and not line.lstrip().startswith('#'):
                    k, v = line.strip().split('=', 1)
                    os.environ.setdefault(k, v.strip('"\''))


def topics():
    return json.loads(read('topics.json'))['topics']


def module_info(module_id):
    return json.loads(read('sources.json')).get('modules', {}).get(module_id)


def bank_for(module_id, limit=40):
    """The bank quotes of the topic's module, for the writer to choose from."""
    qs = [q for q in json.loads(read('quotes.json'))['quotes'] if q['module'] == module_id]
    return qs[:limit]


# ---------- schedule ----------

def _slot(d):
    return datetime(d.year, d.month, d.day, SLOTS[[wd for wd, _ in SLOTS].index(d.weekday())][1],
                    tzinfo=PACIFIC).astimezone(timezone.utc)


def month_slots(year, month, now, taken):
    """Every free Tuesday/Friday 6:00 am Pacific slot of that month, at least 24 hours after `now`."""
    d, out = date(year, month, 1), []
    while d.month == month:
        if d.weekday() in [wd for wd, _ in SLOTS]:
            t = _slot(d)
            if t >= now + LEAD and t.isoformat() not in taken:
                out.append(t)
        d += timedelta(days=1)
    return out


def next_month(now):
    local = now.astimezone(PACIFIC)
    return (local.year + 1, 1) if local.month == 12 else (local.year, local.month + 1)


def next_slots(now, taken, n=PER_WEEK):
    """The next n free slots after `now` (weekly mode, --count)."""
    local = now.astimezone(PACIFIC)
    out, day = [], 1
    while len(out) < n and day < 400:
        d = (local + timedelta(days=day)).date()
        if d.weekday() in [wd for wd, _ in SLOTS]:
            t = _slot(d)
            if t >= now + LEAD and t.isoformat() not in taken:
                out.append(t)
        day += 1
    return out[:n]


def in_window(topic, when):
    w = topic.get('window')
    if not w:
        return True
    md = when.astimezone(PACIFIC).strftime('%m-%d')
    start, end = w
    return start <= md <= end if start <= end else (md >= start or md <= end)


def pick_topics(all_topics, done, slots):
    """For each slot, the first unused topic whose season window holds it; else the first unused
    topic without a window. Returns [(topic, slot)]; slots with no topic left are skipped."""
    used, plan = set(done), []
    for when in slots:
        free = [t for t in all_topics if t['pair'] not in used]
        seasonal = [t for t in free if t.get('window') and in_window(t, when)]
        evergreen = [t for t in free if not t.get('window')]
        pick = (seasonal or evergreen or [None])[0]
        if pick:
            used.add(pick['pair'])
            plan.append((pick, when))
    return plan


# ---------- Sophia Commons material (read only) ----------

def sb_headers():
    key = os.environ.get('SUPABASE_SERVICE_ROLE_KEY') or os.environ['SUPABASE_SERVICE_KEY']
    return os.environ['SUPABASE_URL'] + '/rest/v1/', {'apikey': key, 'Authorization': 'Bearer ' + key}


def _get(table, params):
    base, h = sb_headers()
    r = requests.get(base + table, headers=h, params=params, timeout=60)
    r.raise_for_status()
    data = r.json()
    return data if isinstance(data, list) else []


def _ilike_any(cols, words):
    words = [w.replace('"', '').replace(',', ' ') for w in words if w.strip()]
    return '(' + ','.join(f'{c}.ilike."*{w}*"' for c in cols for w in words) + ')'


def keyword_rx(topic):
    words = topic.get('keywords') or [topic['title_en']]
    return re.compile('|'.join(re.escape(w) for w in words), re.I)


def material_from_rows(topic, planned, events, videos, news, posts):
    """Turn Sophia Commons rows into (text for the writer, set of URLs the article may link).
    Pure: tests call it with fixture rows."""
    rx, lines, urls = keyword_rx(topic), [], set()
    day = planned.astimezone(PACIFIC).date().isoformat() if planned else '0000'
    evs = [e for e in events if str(e.get('start_date') or '')[:10] >= day
           and rx.search(' '.join(str(e.get(k) or '') for k in ('title', 'title_en', 'description_en', 'organizer_name')))]
    for e in evs[:8]:
        url = f"{SC}/event/{e['id']}"
        urls.add(url)
        place = 'online' if e.get('is_online') else ', '.join(x for x in (e.get('city'), e.get('country')) if x)
        lines.append(f"- EVENT {str(e.get('start_date'))[:10]}: {e.get('title_en') or e.get('title')} ({place}) {url}")
    for v in [v for v in videos if rx.search(str(v.get('title') or ''))][:6]:
        ch = v.get('youtube_channels') or {}
        page = f"{SC}/channel/{v['channel_slug']}"
        urls.update({page, str(v.get('url') or '').rstrip('/')} - {''})
        lines.append(f"- RECORDED TALK: {v.get('title')} ({ch.get('name') or v['channel_slug']}) video {v.get('url')} ; "
                     f"channel page on Sophia Commons {page}")
    for n in [n for n in news if rx.search(f"{n.get('title')} {n.get('excerpt')}")][:4]:
        url = f"{SC}/article/{n['id']}"
        urls.add(url)
        lines.append(f"- NEWS: {n.get('title')} {url}")
    for p in [p for p in posts if rx.search(f"{p.get('title')} {p.get('excerpt')}")][:4]:
        url = f"{SC}/blog/{p['slug']}"
        urls.add(url)
        lines.append(f"- SOPHIA COMMONS BLOG: {p.get('title')} {url}")
    return '\n'.join(lines), urls


def sophia_material(topic, planned):
    """Read matching public Sophia Commons content. Never writes. Returns (text, urls, note)."""
    words = topic.get('keywords') or [topic['title_en']]
    day = planned.astimezone(PACIFIC).date().isoformat() if planned else date.today().isoformat()
    try:
        events = _get('events', {'select': 'id,title,title_en,description_en,start_date,city,country,is_online,organizer_name',
                                 'status': 'in.(upcoming,ongoing)', 'start_date': f'gte.{day}',
                                 'or': '(needs_review.is.null,needs_review.is.false)',
                                 'order': 'start_date.asc', 'limit': '1000'})
        videos = _get('youtube_videos', {'select': 'video_id,title,url,published_at,channel_slug,youtube_channels!inner(name,active)',
                                         'youtube_channels.active': 'eq.true', 'or': _ilike_any(['title'], words),
                                         'order': 'published_at.desc', 'limit': '20'})
        news = _get('news', {'select': 'id,title,excerpt,published_at', 'status': 'eq.published',
                             'or': _ilike_any(['title', 'excerpt'], words), 'order': 'published_at.desc', 'limit': '10'})
        posts = _get('blog_posts', {'select': 'slug,title,excerpt,published_at', 'status': 'eq.published',
                                    'or': _ilike_any(['title', 'excerpt'], words), 'order': 'published_at.desc', 'limit': '10'})
    except (requests.RequestException, KeyError, ValueError) as e:
        return '', set(), f'Sophia Commons material not read ({type(e).__name__})'
    text, urls = material_from_rows(topic, planned, events, videos, news, posts)
    return text, urls, None


# ---------- writing ----------

def claude(prompt, max_tokens=16000):
    key = os.environ['ANTHROPIC_API_KEY']
    r = requests.post('https://api.anthropic.com/v1/messages', timeout=600,
                      headers={'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json'},
                      json={'model': MODEL, 'max_tokens': max_tokens, 'messages': [{'role': 'user', 'content': prompt}]})
    r.raise_for_status()
    out = ''.join(b.get('text', '') for b in r.json().get('content', []) if b.get('type') == 'text').strip()
    return re.sub(r'^```(?:html)?\s*|\s*```$', '', out)


def brief(topic, lang, planned, material, extra=''):
    en_path, de_path = f"/blog/{topic['en_slug']}.html", f"/de/blog/{topic['de_slug']}.html"
    mod = module_info(topic.get('module', '')) or {}
    quotes = json.dumps(bank_for(topic.get('module', '')), ensure_ascii=False, indent=0)
    src = json.loads(read('sources.json'))
    day = planned.astimezone(PACIFIC).strftime('%B %-d, %Y') if planned else 'today'
    lang_line = ('Write in English.' if lang == 'en' else
                 'Write in German, formal "Sie", natural German as a German writer on anthroposophy would write it, '
                 'with correct umlauts.')
    q_line = ('Quote the "en" text word for word, with its "cite".' if lang == 'en' else
              'Quote the German original ("de") word for word, with its "cite".')
    return f"""You write articles for spiritualscience.app, a calm, plain-language site about the esoteric, spiritual-scientific
side of Rudolf Steiner's work. Follow the editorial rules exactly.

EDITORIAL RULES:
{read('rules.md')}

THE STUDY MODULE THIS ARTICLE DRAWS ON: {mod.get('title', '')} ({mod.get('label', '')})
Its source links (link the recording and the rsarchive.org text from here):
{json.dumps(mod.get('sources', []), ensure_ascii=False, indent=0)}
Other allowed sites: {', '.join(h['url'] for h in src['hosts'])}

VERIFIED RUDOLF STEINER QUOTES (the only quotations allowed; {q_line} Use 1 to 3, or none):
{quotes}

SOPHIA COMMONS MATERIAL (optional; real items read from sophiacommons.org for this article. You may add a short
"Events and talks" section near the end with 1 to 4 of them, each linked to the Sophia Commons URL given. Use only
these sophiacommons.org links, plus https://sophiacommons.org/events. Never invent an event or a talk.):
{material or '(none found; leave the section out or link https://sophiacommons.org/events only)'}

THE ARTICLE:
- Title: {topic['title_en'] if lang == 'en' else topic['title_de']}
- Kicker: {topic['kicker_en'] if lang == 'en' else topic['kicker_de']}
- What it covers: {topic['brief']}
- Its address: {SITE}{en_path if lang == 'en' else de_path}
- Its other language: {SITE}{de_path if lang == 'en' else en_path}
- Date in the byline and datePublished: {day}
{lang_line}
{extra}
FORMAT: Return one complete HTML page and nothing else. Use the TEMPLATE below as the exact model: keep its head
structure, header, footer, styles, draft markers (ss-status meta, robots noindex, draft-banner), byline, hashtags,
table of contents, the Read next list with id="read-next", the Sources list with id="sources", the app-line paragraph
(at most once, at the end, "if it helps") and the closing note-line paragraph. Replace the title, description,
canonical and hreflang links, og tags, JSON-LD and all body content for this article. Write "Rudolf Steiner" every
time, never "Steiner" alone. Plain keyboard characters only: no em or en dashes, no curly quotes, no emoji. Never
invent quotes, facts, events or people. If something is not in the module, the quotes or general well-known history,
leave it out.

TEMPLATE:
{read('template_en.html' if lang == 'en' else 'template_de.html')}
"""


def write_page(topic, lang, planned, ctx, material, extra=''):
    slug, other = (topic['en_slug'], topic['de_slug']) if lang == 'en' else (topic['de_slug'], topic['en_slug'])
    prompt = brief(topic, lang, planned, material, extra)
    page, errors, notes = '', ['not written'], []
    for _ in range(2):
        page = plain_chars(claude(prompt))
        errors, notes = check(page, lang, slug, other, ctx)
        if not errors:
            break
        prompt += '\n\nYOUR LAST VERSION HAD THESE PROBLEMS. Fix all of them:\n- ' + '\n- '.join(errors)
    page, removed = strip_links(page, ctx)
    if removed:
        notes.append('removed links to unlisted sites: ' + ', '.join(sorted(set(removed))[:5]))
    errors = check(page, lang, slug, other, ctx)[0]
    return page, errors, notes


def write_reddit(topic, en_html, bank, extra=''):
    """A Reddit text post for r/anthroposophy (or r/Waldorf) from the English article: (title, body, notes)."""
    url = f"{SITE}/blog/{topic['en_slug']}.html"
    text = re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', re.sub(r'(?s)<(script|style|head|header|footer)[^>]*>.*?</\1>', ' ', en_html)))
    prompt = f"""Write a Reddit text post for r/{SUBREDDITS[0]} from this article. The community is people who study
anthroposophy and Rudolf Steiner's work. The post must be useful even if nobody clicks.

FORMAT (Reddit markdown):
- Title: a real question people ask, plain, at most 120 characters. Not the article headline word for word.
- Body: 3 to 5 short sentences with the main points in plain words, then a blank line, then exactly:
  "Longer write-up with sources: {url}"
  then a blank line and one open question inviting discussion,
  then a blank line and exactly: "{FOUNDER}"
RULES: always "Rudolf Steiner", never "Steiner" alone; no quotations except word for word from the article's own
quotes; nothing from the First Class, no Foundation Stone verses, never name the Memphis Misraim Rite or a Grand
Lodge; no hype, no emoji, no hashtags, no em or en dashes, no curly quotes; no other links.
{extra}
Return JSON only: {{"title": "...", "body": "..."}}

ARTICLE:
{text[:14000]}"""
    try:
        raw = claude(prompt, max_tokens=1500)
        data = json.loads(raw[raw.find('{'):raw.rfind('}') + 1])
        title, body = plain_chars(data['title']).strip(), plain_chars(data['body']).strip()
    except (requests.RequestException, ValueError, KeyError) as e:
        return None, None, [f'Reddit draft not written ({e})']
    return title[:300], body[:9000], check_reddit(title, body, url, bank)


def summary(errors, notes, revised_from=None):
    lines = ['Revised from your note: ' + revised_from[:300]] if revised_from else []
    lines += ['PROBLEM: ' + e for e in errors] + ['Check: ' + n for n in notes]
    if not errors:
        lines.append('Automated checks passed: draft markers, approved links only, recording linked, "Rudolf Steiner" '
                     'in full, quotes from the verified bank, nothing from the First Class or the Foundation Stone '
                     'verses, no rite or Grand Lodge named. Still read it for accuracy and tone.')
    return '\n'.join(lines)[:3900]


# ---------- database (ss_articles only) ----------

def sb():
    base, h = sb_headers()
    return base + TABLE, {**h, 'Content-Type': 'application/json'}


def rows():
    url, h = sb()
    r = requests.get(url, headers=h, timeout=60,
                     params={'select': 'id,pair,lang,slug,status,review_note,planned_for,publish_at,reddit_body,reddit_planned_for'})
    r.raise_for_status()
    return r.json()


def insert(row):
    url, h = sb()
    r = requests.post(url, headers={**h, 'Prefer': 'resolution=merge-duplicates,return=minimal'},
                      params={'on_conflict': 'lang,slug'}, json=row, timeout=60)
    r.raise_for_status()


def update(row_id, patch):
    url, h = sb()
    r = requests.patch(url, headers={**h, 'Prefer': 'return=minimal'}, params={'id': f'eq.{row_id}'}, json=patch, timeout=60)
    r.raise_for_status()


def row_html(row_id):
    url, h = sb()
    r = requests.get(url, headers=h, timeout=60, params={'select': 'html', 'id': f'eq.{row_id}'})
    r.raise_for_status()
    data = r.json()
    return data[0]['html'] if data else ''


def excerpt_of(page):
    m = re.search(r'<p class="lead">(.*?)</p>', page, re.S)
    text = re.sub(r'<[^>]+>', '', m.group(1)).strip() if m else ''
    return text[:290] or None


# ---------- main ----------

def save_dry(lang, slug, page, note):
    out = os.path.join(SS, 'out')
    os.makedirs(out, exist_ok=True)
    with open(os.path.join(out, f'{lang}-{slug}.html'), 'w', encoding='utf-8') as f:
        f.write(page)
    with open(os.path.join(out, f'{lang}-{slug}.checks.txt'), 'w', encoding='utf-8') as f:
        f.write(note)


def plan_slots(existing, now, count=None, month=None):
    taken = {datetime.fromisoformat(r['planned_for']).astimezone(timezone.utc).isoformat()
             for r in existing if r.get('planned_for')}
    if count is not None:
        waiting = {r['pair'] for r in existing if r['status'] == 'review' and r.get('planned_for')
                   and datetime.fromisoformat(r['planned_for']) > now}
        return next_slots(now, taken, max(0, count - len(waiting)))
    year, mon = month or next_month(now)
    return month_slots(year, mon, now, taken)


def revise_returned(existing, all_topics, ctx_for, bank, dry):
    for r in [r for r in existing if r['status'] == 'returned']:
        t = next((x for x in all_topics if x['pair'] == r['pair']), None)
        if not t:
            print(f"Sent back but not in topics.json, skipped: {r['pair']} ({r['lang']})")
            continue
        planned = datetime.fromisoformat(r['planned_for']) if r.get('planned_for') else None
        extra = f"\nTHE OWNER SENT THE LAST VERSION BACK WITH THIS NOTE. Make these changes:\n{r['review_note']}\n"
        material, ctx, mnote = ctx_for(t, planned)
        page, errors, notes = write_page(t, r['lang'], planned, ctx, material, extra)
        note = summary(errors, notes + ([mnote] if mnote else []), r['review_note'])
        print(f"Revised {r['lang']} {r['slug']}: {len(errors)} problems")
        patch = {'html': page, 'excerpt': excerpt_of(page), 'status': 'review', 'review_note': None, 'checks': note}
        if r['lang'] == 'en':
            rt, rb, rn = write_reddit(t, page, bank, extra)
            if rb:
                patch.update({'reddit_title': rt, 'reddit_body': rb})
            if rn:
                patch['checks'] = (note + '\n' + '\n'.join('Reddit: ' + n for n in rn))[:3900]
        if dry:
            save_dry(r['lang'], r['slug'], page, patch['checks'] + '\n\nREDDIT\n' + str(patch.get('reddit_body')))
        else:
            update(r['id'], patch)


def reddit_backfill(existing, all_topics, bank, dry):
    """Every English article gets a Reddit draft (owner, 2026-12-09), also hand-made ones."""
    for r in [r for r in existing if r['lang'] == 'en' and not r.get('reddit_body') and r['status'] != 'returned']:
        if dry:
            continue
        t = next((x for x in all_topics if x['pair'] == r['pair']), None) or {'en_slug': r['slug']}
        page = row_html(r['id'])
        if not page:
            continue
        rt, rb, rn = write_reddit(t, page, bank)
        if not rb:
            print(f"Reddit draft failed for {r['slug']}: {rn}")
            continue
        print(f"Reddit draft for {r['slug']}, due with the article")
        update(r['id'], {'reddit_title': rt, 'reddit_body': rb, 'reddit_planned_for': r.get('publish_at') or r.get('planned_for')})


def run(dry, count=None, month=None):
    all_topics = topics()
    bank = load_bank()
    existing = [] if dry and not os.environ.get('SUPABASE_URL') else rows()
    done = {r['pair'] for r in existing}

    def ctx_for(topic, planned):
        if os.environ.get('SUPABASE_URL'):
            material, urls, mnote = sophia_material(topic, planned)
        else:
            material, urls, mnote = '', set(), 'Sophia Commons material not read (no SUPABASE_URL)'
        return material, load_context(urls, bank), mnote

    revise_returned(existing, all_topics, ctx_for, bank, dry)
    reddit_backfill(existing, all_topics, bank, dry)

    now = datetime.now(timezone.utc)
    plan = pick_topics(all_topics, done, plan_slots(existing, now, count, month))
    if not plan:
        print('Nothing new to write: every slot is planned or topics.json has no unused topics.')
    for t, when in plan:
        material, ctx, mnote = ctx_for(t, when)
        for lang in ('en', 'de'):
            page, errors, notes = write_page(t, lang, when, ctx, material)
            slug = t['en_slug'] if lang == 'en' else t['de_slug']
            note = summary(errors, notes + ([mnote] if mnote else []))
            print(f"Wrote {lang} {slug} for {when.astimezone(PACIFIC):%a %b %-d %H:%M} Pacific: {len(errors)} problems")
            row = {'pair': t['pair'], 'lang': lang, 'slug': slug,
                   'kicker': t['kicker_en'] if lang == 'en' else t['kicker_de'],
                   'title': t['title_en'] if lang == 'en' else t['title_de'],
                   'excerpt': excerpt_of(page), 'html': page, 'status': 'review',
                   'planned_for': when.isoformat(), 'checks': note}
            if lang == 'en':
                rt, rb, rn = write_reddit(t, page, bank)
                if rb:
                    row.update({'reddit_title': rt, 'reddit_body': rb, 'reddit_planned_for': when.isoformat()})
                else:
                    print(f"Reddit draft failed for {slug}; the next run fills it in: {rn}")
                if rn:
                    row['checks'] = (note + '\n' + '\n'.join('Reddit: ' + n for n in rn))[:3900]
            if dry:
                save_dry(lang, slug, page, row['checks'] + '\n\nREDDIT\n' + str(row.get('reddit_title')) + '\n' + str(row.get('reddit_body')))
                continue
            insert(row)


def self_check(month=None):
    """No network: check both templates and print the plan for next month (or --month)."""
    ctx = load_context()
    ok = True
    for lang, slug, other in (('en', 'the-cycle-of-the-year', 'der-jahreslauf'), ('de', 'der-jahreslauf', 'the-cycle-of-the-year')):
        errors, notes = check(read(f'template_{lang}.html'), lang, slug, other, ctx)
        print(f'template_{lang}.html: {len(errors)} problems, {len(notes)} notes')
        for e in errors:
            print('  PROBLEM:', e)
        ok = ok and not errors
    mods = json.loads(read('sources.json')).get('modules', {})
    for t in topics():
        if t.get('module') not in mods:
            print('  PROBLEM: topic', t['pair'], 'names an unknown module', t.get('module'))
            ok = False
    now = datetime.now(timezone.utc)
    year, mon = month or next_month(now)
    for t, when in pick_topics(topics(), set(), month_slots(year, mon, now, set())):
        print(f"  {when.astimezone(PACIFIC):%a %b %-d %H:%M} Pacific: {t['pair']}")
    print(f"Quote bank: {len(ctx.bank)} quotes")
    return ok


def parse_month(s):
    m = re.fullmatch(r'(\d{4})-(\d{2})', s or '')
    if not m or not 1 <= int(m.group(2)) <= 12:
        raise argparse.ArgumentTypeError('use YYYY-MM, for example 2026-12')
    return int(m.group(1)), int(m.group(2))


def main():
    p = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    p.add_argument('--dry-run', action='store_true', help='write pages to automation/ss/out/, change nothing')
    p.add_argument('--month', type=parse_month, help="fill this month's free slots (YYYY-MM), at least 24 hours ahead")
    p.add_argument('--count', type=int, help='weekly mode: how many planned articles should be waiting')
    p.add_argument('--self-check', action='store_true', help='no network: check templates, topics and the plan')
    a = p.parse_args()
    if a.self_check:
        sys.exit(0 if self_check(a.month) else 1)
    load_env()
    if not os.environ.get('ANTHROPIC_API_KEY'):
        sys.exit('ANTHROPIC_API_KEY is not set.')
    run(a.dry_run, a.count, a.month)


if __name__ == '__main__':
    main()
