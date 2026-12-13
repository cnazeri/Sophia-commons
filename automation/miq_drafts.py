"""Mistletoe IQ monthly article batch (owner, 2026-12-09: "batch mode with a timer", then "one weekend a month").

On the first Saturday of each month (.github/workflows/miq-drafts.yml) this job:
  1. revises articles the owner sent back, using the owner's note, and returns them to review;
  2. writes all of next month's articles (English and German) from automation/miq/topics.json,
     one per free slot: Tuesday and Friday at 6:00 am Pacific (3:00 pm in Germany),
     each with a Reddit draft that is due when its article goes live;
  3. checks every page against the editorial rules (automation/miq/rules.md) and stores the
     result in the row's `checks` column, which the Admin panel shows next to each draft.

Nothing is published here. Drafts arrive as 'review'. The owner approves the month in
Sophia Commons > Admin > Mistletoe IQ articles; approval sets publish_at = planned_for, and
mistletoeiq.com shows each article from its planned time on.

Run: python3 automation/miq_drafts.py [--dry-run] [--month 2027-01] [--count 2]
     default: fill every free slot of next month (at least 24 hours ahead)
     --month YYYY-MM fills that month's free slots instead; --count N keeps N planned articles waiting (old weekly mode)
     --dry-run writes the pages to automation/miq/out/ and changes nothing in the database.
"""
import argparse
import json
import os
import re
import sys
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import requests

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
MIQ = os.path.join(HERE, 'miq')
SITE = 'https://mistletoeiq.com'
MODEL = os.environ.get('MIQ_MODEL', 'claude-opus-5-5')
PACIFIC = ZoneInfo('America/Los_Angeles')
SLOTS = ((1, 6), (4, 6))        # (weekday, hour Pacific): Tuesday and Friday, 6:00 am
PER_WEEK = len(SLOTS)
LEAD = timedelta(hours=24)      # monthly mode: a slot must be at least this far ahead
SUBREDDIT = 'MistletoeTherapies'

BANNED = [r'\bcures?\b', r'\bcured\b', r'\bheals? cancer\b', r'\bproven to\b', r'\bmiracle',
          r'natural,? so it\'?s safe', r'\bheilt\b', r'\bWunder', r'nachweislich wirksam']
ADVICE = [r'\byou should (inject|take|use|stop|start|apply)', r'\bwe recommend\b', r'\btry (a|an) (compress|wrap)',
          r'\bSie sollten (spritzen|einnehmen|absetzen|anwenden)', r'\bwir empfehlen\b']
SWAP = {'—': ', ', '–': '-', '“': '"', '”': '"', '„': '"', '‘': "'", '’': "'",
        '…': '...', ' ': ' ', '​': ''}


# ---------- inputs ----------

def load_env():
    for p in (os.path.join(ROOT, '.env'), os.path.join(ROOT, '..', '.env')):
        if os.path.exists(p):
            for line in open(p):
                if '=' in line and not line.lstrip().startswith('#'):
                    k, v = line.strip().split('=', 1)
                    os.environ.setdefault(k, v.strip('"\''))


def read(name):
    with open(os.path.join(MIQ, name), encoding='utf-8') as f:
        return f.read()


def org_urls(org_md):
    """Websites from the organizations table (first https:// link on each row)."""
    return [m.group(0).rstrip('/') for m in re.finditer(r'https://[^\s|)]+', org_md)]


def allowed_urls():
    sources = json.loads(read('sources.json'))['sources']
    return [s['url'] for s in sources] + org_urls(read('organizations.md'))


# ---------- schedule ----------

def next_slots(now, taken, n=PER_WEEK):
    """The next n free Tuesday/Friday slots after `now`, skipping times already planned."""
    local = now.astimezone(PACIFIC)
    out, day = [], 1
    while len(out) < n and day < 400:
        d = (local + timedelta(days=day)).date()
        for wd, hour in SLOTS:
            if d.weekday() == wd:
                t = datetime(d.year, d.month, d.day, hour, tzinfo=PACIFIC).astimezone(timezone.utc)
                if t.isoformat() not in taken:
                    out.append(t)
        day += 1
    return out[:n]


def month_slots(year, month, now, taken):
    """Every free Tuesday/Friday 6:00 am Pacific slot of that month, at least 24 hours after `now`."""
    hours = dict(SLOTS)
    d, out = date(year, month, 1), []
    while d.month == month:
        if d.weekday() in hours:
            t = datetime(d.year, d.month, d.day, hours[d.weekday()], tzinfo=PACIFIC).astimezone(timezone.utc)
            if t >= now + LEAD and t.isoformat() not in taken:
                out.append(t)
        d += timedelta(days=1)
    return out


def next_month(now):
    local = now.astimezone(PACIFIC)
    return (local.year + 1, 1) if local.month == 12 else (local.year, local.month + 1)


def plan_slots(existing, now, count=None, month=None):
    """Monthly (default): next month's free slots, or `month`'s. Weekly (--count): keep `count` waiting."""
    taken = {datetime.fromisoformat(r['planned_for']).astimezone(timezone.utc).isoformat()
             for r in existing if r.get('planned_for')}
    if count is not None:
        waiting = {r['pair'] for r in existing if r['status'] == 'review' and r.get('planned_for')
                   and datetime.fromisoformat(r['planned_for']) > now}
        return next_slots(now, taken, max(0, count - len(waiting)))
    year, mon = month or next_month(now)
    return month_slots(year, mon, now, taken)


# ---------- checks ----------

def plain_chars(html):
    for bad, good in SWAP.items():
        html = html.replace(bad, good)
    return html


def external_links(html):
    return re.findall(r'href="(https?://[^"]+)"', html)


def link_ok(url, allowed):
    u = url.rstrip('/')
    if u.startswith(SITE):
        return True
    return any(u == a or u.startswith(a + '/') or u.startswith(a + '?') for a in (x.rstrip('/') for x in allowed))


def strip_links(html, allowed):
    """Turn links to unlisted sites into plain text; return the page and what was removed."""
    removed = []

    def fix(m):
        if link_ok(m.group(1), allowed):
            return m.group(0)
        removed.append(m.group(1))
        return m.group(2)
    html = re.sub(r'<a\s+href="(https?://[^"]+)"[^>]*>(.*?)</a>', fix, html, flags=re.S)
    return html, removed


def check(html, lang, slug, other_slug, allowed, orgs):
    """Return (errors, notes). Errors make the writer try again; notes go to the owner."""
    errors, notes = [], []
    path = ('/de' if lang == 'de' else '') + '/learn/' + slug + '.html'
    other = ('/learn/' if lang == 'de' else '/de/learn/') + other_slug + '.html'
    for need, why in [('<meta name="mq-status" content="draft">', 'draft marker'),
                      ('<meta name="robots" content="noindex">', 'noindex'),
                      ('class="draft-banner"', 'draft banner'),
                      (f'<link rel="canonical" href="{SITE}{path}">', 'canonical link to its own address'),
                      (f'hreflang="{"en" if lang == "de" else "de"}" href="{SITE}{other}"', 'link to its other language'),
                      ('id="sources"', 'Sources section'),
                      ('class="note-line"', 'closing note (explains, does not advise)')]:
        if need not in html:
            errors.append('missing ' + why)
    if not html.lstrip().lower().startswith('<!doctype html'):
        errors.append('not a full HTML page')
    bad = [u for u in external_links(html) if not link_ok(u, allowed)]
    if bad:
        errors.append('links to sites not on the approved lists: ' + ', '.join(sorted(set(bad))[:5]))
    linked_orgs = {o for o in orgs if any(u.rstrip('/').startswith(o) for u in external_links(html))}
    if len(linked_orgs) < 2:
        errors.append(f'links {len(linked_orgs)} organizations; rule 4a asks for at least 2')
    text = re.sub(r'<[^>]+>', ' ', html)
    for pat in BANNED:
        if re.search(pat, text, re.I):
            errors.append('banned wording: ' + pat.strip('\\b'))
    for pat in ADVICE:
        if re.search(pat, text, re.I):
            notes.append('possible advice wording, please read closely: ' + pat.replace('\\b', ''))
    for m in re.finditer(r'(\d{2}(?:[.,]\d)?)\s*(?:&deg;|°)\s*C', text):
        if m.group(1).replace(',', '.') not in ('38.0', '38'):
            notes.append(f'names a temperature other than 38.0 C: {m.group(0)}')
    app = len(re.findall(r'href="/(?:de/)?"[^>]*>Mistletoe IQ', html))
    if app > 1:
        notes.append(f'mentions the app {app} times; rule 4 allows one')
    if len(html) > 380000:
        errors.append('page too large')
    return errors, notes


# ---------- writing ----------

def claude(prompt, max_tokens=16000):
    key = os.environ['ANTHROPIC_API_KEY']
    r = requests.post('https://api.anthropic.com/v1/messages', timeout=600,
                      headers={'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json'},
                      json={'model': MODEL, 'max_tokens': max_tokens, 'messages': [{'role': 'user', 'content': prompt}]})
    r.raise_for_status()
    out = ''.join(b.get('text', '') for b in r.json().get('content', []) if b.get('type') == 'text').strip()
    out = re.sub(r'^```(?:html)?\s*|\s*```$', '', out)
    return out


def brief(topic, lang, planned, extra=''):
    en_path, de_path = f"/learn/{topic['en_slug']}.html", f"/de/learn/{topic['de_slug']}.html"
    sources = json.dumps(json.loads(read('sources.json'))['sources'], indent=1, ensure_ascii=False)
    day = planned.astimezone(PACIFIC).strftime('%B %-d, %Y') if planned else 'today'
    lang_line = ('Write in English.' if lang == 'en' else
                 'Write in German, formal "Sie", natural German as a German health journalist would write it, '
                 'with correct umlauts. Prefer German organizations where they fit (GAAeD, DAMiD, German clinics).')
    return f"""You write articles for mistletoeiq.com, a calm, plain-language site for people having mistletoe therapy
and their families. Many readers are in cancer treatment. Follow the editorial rules exactly.

EDITORIAL RULES:
{read('rules.md')}

ORGANIZATIONS (link at least two, each on first mention, to the website given here):
{read('organizations.md')}

APPROVED SOURCES (the only other outside links allowed; cite only what their "about" supports):
{sources}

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
structure, header, footer, styles, draft markers (mq-status meta, robots noindex, draft-banner), byline with
"Medical review pending", hashtags list, table of contents, the "Read next" list, the Sources list with id="sources",
and the closing note-line paragraph including its sentence about organizations. Replace the title, description,
canonical and hreflang links, og tags, JSON-LD and all body content for this article. Link "Read next" to
{'/learn/' if lang == 'en' else '/de/learn/'} and the Sophia Commons directory. Plain keyboard characters only:
no em or en dashes, no curly quotes, no emoji. Never invent studies, numbers, quotes or patients. If a fact is not
supported by an approved source or general, well-known history, leave it out.

TEMPLATE:
{read('template_en.html' if lang == 'en' else 'template_de.html')}
"""


def write_page(topic, lang, planned, allowed, orgs, extra=''):
    slug, other = (topic['en_slug'], topic['de_slug']) if lang == 'en' else (topic['de_slug'], topic['en_slug'])
    prompt = brief(topic, lang, planned, extra)
    html, errors, notes = '', ['not written'], []
    for attempt in range(2):
        html = plain_chars(claude(prompt))
        errors, notes = check(html, lang, slug, other, allowed, orgs)
        if not errors:
            break
        prompt += '\n\nYOUR LAST VERSION HAD THESE PROBLEMS. Fix all of them:\n- ' + '\n- '.join(errors)
    html, removed = strip_links(html, allowed)
    if removed:
        notes.append('removed links to unlisted sites: ' + ', '.join(sorted(set(removed))[:5]))
    errors = check(html, lang, slug, other, allowed, orgs)[0]
    return html, errors, notes


def check_reddit(title, body, url):
    notes = []
    if not title or len(title) > 300:
        notes.append('Reddit title missing or over 300 characters')
    links = re.findall(r'https?://[^\s)\]]+', body)
    if links.count(url) != 1:
        notes.append('Reddit post should link the article exactly once')
    others = [u for u in links if u != url]
    if others:
        notes.append('Reddit post has other links: ' + ', '.join(others[:3]))
    if 'Mistletoe IQ' not in body:
        notes.append('Reddit post is missing the founder line')
    if len(body) > 4000:
        notes.append('Reddit post is long; Reddit readers prefer short posts')
    return notes


def write_reddit(topic, en_html, extra=''):
    """A Reddit text post for r/MistletoeTherapies made from the English article. Returns (title, body, notes)."""
    url = f"{SITE}/learn/{topic['en_slug']}.html"
    text = re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', re.sub(r'(?s)<(script|style|head|header|footer)[^>]*>.*?</\1>', ' ', en_html)))
    prompt = f"""Write a Reddit text post for r/{SUBREDDIT} from this article. The community is patients and families
having mistletoe therapy. The post must be useful even if nobody clicks.

FORMAT (Reddit markdown):
- Title: a real question people ask, plain, at most 120 characters. Not the article headline word for word.
- Body: 3 to 5 short sentences with the main points in plain words, then a blank line, then exactly:
  "Longer write-up with sources: {url}"
  then a blank line and one open question inviting people to share their experience,
  then a blank line and exactly: "(I run Mistletoe IQ, the site this comes from.)"
RULES: explain, never advise; no doses, no remedies, no diagnosis; the only health thresholds allowed are temperature over
38.0 C and redness over 5 cm, each with "tell your doctor, as agreed"; no hype words, no emoji, no hashtags, no em or en
dashes, no curly quotes; no other links.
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
    return title[:300], body[:9000], check_reddit(title, body, url)


def summary(errors, notes, revised_from=None):
    lines = []
    if revised_from:
        lines.append('Revised from your note: ' + revised_from[:300])
    lines += ['PROBLEM: ' + e for e in errors] + ['Check: ' + n for n in notes]
    if not errors:
        lines.append('Automated checks passed: draft markers, approved links only, organizations linked, '
                     'no banned wording. Still read it for accuracy and tone.')
    return '\n'.join(lines)[:3900]


# ---------- database ----------

def sb():
    url = os.environ['SUPABASE_URL']
    key = os.environ.get('SUPABASE_SERVICE_ROLE_KEY') or os.environ['SUPABASE_SERVICE_KEY']
    return url + '/rest/v1/miq_articles', {'apikey': key, 'Authorization': 'Bearer ' + key,
                                           'Content-Type': 'application/json'}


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
    r = requests.patch(url, headers={**h, 'Prefer': 'return=minimal'}, params={'id': f'eq.{row_id}'},
                       json=patch, timeout=60)
    r.raise_for_status()


def row_html(row_id):
    url, h = sb()
    r = requests.get(url, headers=h, timeout=60, params={'select': 'html', 'id': f'eq.{row_id}'})
    r.raise_for_status()
    data = r.json()
    return data[0]['html'] if data else ''


def excerpt_of(html):
    m = re.search(r'<p class="lead">(.*?)</p>', html, re.S)
    text = re.sub(r'<[^>]+>', '', m.group(1)).strip() if m else ''
    return text[:290] or None


# ---------- main ----------

def topic_for(pair, topics):
    return next((t for t in topics if t['pair'] == pair), None)


def save_dry(lang, slug, html, note):
    out = os.path.join(MIQ, 'out')
    os.makedirs(out, exist_ok=True)
    with open(os.path.join(out, f'{lang}-{slug}.html'), 'w', encoding='utf-8') as f:
        f.write(html)
    with open(os.path.join(out, f'{lang}-{slug}.checks.txt'), 'w', encoding='utf-8') as f:
        f.write(note)


def run(dry, count=None, month=None):
    topics = json.loads(read('topics.json'))['topics']
    allowed = allowed_urls()
    orgs = org_urls(read('organizations.md').split('## Manufacturers')[0])   # makers don't count toward rule 4a
    existing = [] if dry and not os.environ.get('SUPABASE_URL') else rows()
    done = {r['pair'] for r in existing}

    # 1. Revise what the owner sent back.
    for r in [r for r in existing if r['status'] == 'returned']:
        t = topic_for(r['pair'], topics)
        if not t:
            print(f"Sent back but not in topics.json, skipped: {r['pair']} ({r['lang']})")
            continue
        planned = datetime.fromisoformat(r['planned_for']) if r.get('planned_for') else None
        extra = f"\nTHE OWNER SENT THE LAST VERSION BACK WITH THIS NOTE. Make these changes:\n{r['review_note']}\n"
        html, errors, notes = write_page(t, r['lang'], planned, allowed, orgs, extra)
        note = summary(errors, notes, r['review_note'])
        print(f"Revised {r['lang']} {r['slug']}: {len(errors)} problems")
        patch = {'html': html, 'excerpt': excerpt_of(html), 'status': 'review', 'review_note': None, 'checks': note}
        if r['lang'] == 'en':
            rt, rb, rn = write_reddit(t, html, extra)
            if rb:
                patch.update({'reddit_title': rt, 'reddit_body': rb})
            if rn:
                patch['checks'] = (note + '\n' + '\n'.join('Reddit: ' + n for n in rn))[:3900]
        if dry:
            save_dry(r['lang'], r['slug'], html, patch['checks'] + '\n\nREDDIT\n' + str(patch.get('reddit_body')))
        else:
            update(r['id'], patch)

    # 1b. Reddit drafts for English articles that have none yet (for example the first, hand-made article).
    for r in [r for r in existing if r['lang'] == 'en' and not r.get('reddit_body') and r['status'] != 'returned']:
        t = topic_for(r['pair'], topics) or {'en_slug': r['slug']}
        page = row_html(r['id']) if not dry else ''
        if not page:
            continue
        rt, rb, rn = write_reddit(t, page)
        if not rb:
            print(f"Reddit draft failed for {r['slug']}: {rn}")
            continue
        # Owner, 2026-12-09: the Reddit post is due when its article goes live.
        when = r.get('publish_at') or r.get('planned_for')
        print(f"Reddit draft for {r['slug']}, due with the article")
        update(r['id'], {'reddit_title': rt, 'reddit_body': rb, 'reddit_planned_for': when})

    # 2. Next month's batch (owner, 2026-12-09: "one weekend a month"), or --month / --count.
    now = datetime.now(timezone.utc)
    slots = plan_slots(existing, now, count, month)
    todo = [t for t in topics if t['pair'] not in done][:len(slots)]
    if not todo:
        print('Nothing new to write: the batch is full or topics.json has no unused topics.')
    for t, when in zip(todo, slots):
        for lang in ('en', 'de'):
            html, errors, notes = write_page(t, lang, when, allowed, orgs)
            slug = t['en_slug'] if lang == 'en' else t['de_slug']
            note = summary(errors, notes)
            print(f"Wrote {lang} {slug} for {when.astimezone(PACIFIC):%a %b %-d %H:%M} Pacific: {len(errors)} problems")
            row = {'pair': t['pair'], 'lang': lang, 'slug': slug,
                   'kicker': t['kicker_en'] if lang == 'en' else t['kicker_de'],
                   'title': t['title_en'] if lang == 'en' else t['title_de'],
                   'excerpt': excerpt_of(html), 'html': html, 'status': 'review',
                   'planned_for': when.isoformat(), 'checks': note}
            if lang == 'en':
                rt, rb, rn = write_reddit(t, html)
                if rb:
                    row.update({'reddit_title': rt, 'reddit_body': rb,
                                'reddit_planned_for': when.isoformat()})   # due when the article goes live
                if rn:
                    row['checks'] = (note + '\n' + '\n'.join('Reddit: ' + n for n in rn))[:3900]
            if dry:
                save_dry(lang, slug, html, row['checks'] + '\n\nREDDIT\n' + str(row.get('reddit_title')) + '\n' + str(row.get('reddit_body')))
                continue
            insert(row)


def parse_month(s):
    m = re.fullmatch(r'(\d{4})-(\d{2})', s or '')
    if not m or not 1 <= int(m.group(2)) <= 12:
        raise argparse.ArgumentTypeError('use YYYY-MM, for example 2027-01')
    return int(m.group(1)), int(m.group(2))


def main():
    p = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    p.add_argument('--dry-run', action='store_true', help='write pages to automation/miq/out/, change nothing')
    p.add_argument('--month', type=parse_month, help="fill this month's free slots (YYYY-MM) instead of next month's")
    p.add_argument('--count', type=int,
                   help='weekly mode: how many planned articles should be waiting (default: monthly, all of next month)')
    a = p.parse_args()
    load_env()
    if not os.environ.get('ANTHROPIC_API_KEY'):
        sys.exit('ANTHROPIC_API_KEY is not set.')
    run(a.dry_run, a.count, a.month)


if __name__ == '__main__':
    main()
