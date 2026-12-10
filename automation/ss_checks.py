"""Editorial checks for the Spiritual Science blog (automation/ss/rules.md).

Pure functions, no network: used by automation/ss_drafts.py on every page the writer returns,
and by automation/test_ss_drafts.py. check() returns (errors, notes): errors make the writer try
again and stay flagged as PROBLEM in the Admin tab; notes are for the owner to read closely.
"""
import html as htmllib
import json
import os
import re
from typing import NamedTuple
from urllib.parse import urlparse

HERE = os.path.dirname(os.path.abspath(__file__))
SS = os.path.join(HERE, 'ss')
SITE = 'https://spiritualscience.app'
SC = 'https://sophiacommons.org'
RECORDING_HOSTS = ('www.rudolfsteineraudio.com', 'rudolfsteineraudio.com', 'rsarchive.org', 'www.rsarchive.org')
LONG_QUOTE = 6           # words: a quotation this long must come from the bank
SWAP = {'\u2014': ', ', '\u2013': '-', '\u201c': '"', '\u201d': '"', '\u201e': '"', '\u2018': "'", '\u2019': "'",
        '\u201a': "'", '\u00ab': '"', '\u00bb': '"', '\u2039': "'", '\u203a': "'", '\u2026': '...', '\u00a0': ' ',
        '\u200b': ''}

# Foundation Stone verse lines (the meeting itself may be described; the verses may not be quoted).
FOUNDATION_STONE = [r'menschenseele\s*!?\s*du lebest', r'soul of man\s*!?,?\s*(thou|you) livest',
                    r'human soul\s*!?,?\s*you live (in|within) the limbs', r'(ü|ue)be\s+geist-?\s*(erinnern|besinnen|erschauen)',
                    r'practi[sc]e\s+spirit[- ]?(recollection|remembering|recalling|mindfulness|sensing|awareness|beholding|vision)',
                    r'in der zeiten wende\s*,?\s*trat', r'at the turning point of time\s*,?\s*the spirit[- ]?light',
                    r'g(ö|oe)ttliches licht\s*,?\s*christus-?\s*sonne', r'divine light\s*,?\s*christ[- ]?sun']
FIRST_CLASS = [r'\bGA\s*270\b', r'klassenstunde', r'\bclass lessons?\b', r'first class (lesson|mantra|meditation|verse)',
               r'klassenmantr', r'mantren der (ersten )?klasse']
FIRST_CLASS_NOTE = [r'\bfirst class\b', r'\berste klasse\b', r'\bblue card\b', r'\bblaue karte\b']
# The path's public title is allowed (owner, 2026-12-05 and 2026-12-09); the order's own name, the
# Grand Lodge and the emblem still wait for written consent.
RITE_TITLE = r'memphis[- ]misraim[- ](rite|ritus)'
LODGE = [r'mysteria mystica', r'misraim alliance', r'american misraim', r'memphis[- ]+misra', r'misra[iï]m', r'grand lodge', r'gro(ß|ss)loge', r'grande loge', r'gran logia',
         r'square and compass', r'winkel und zirkel', r'zirkel und winkel', r'all[- ]seeing eye', r'allsehende[sn]? auge',
         r'eye of providence', r'auge der vorsehung']
MASONIC_NOTE = [r'freemason', r'masonic', r'freimaurer', r'maurerisch', r'\blodge\b', r'\bloge\b']
APP = r'spiritual[ -]?science[ -]app\b|\bapp spiritual science\b'


class Context(NamedTuple):
    hosts: tuple            # any page on these sites
    exact: frozenset        # these exact pages (module sources, listed Sophia Commons pages)
    supplied: frozenset     # pages the job supplied from Sophia Commons data for this article
    bank: tuple             # (norm_de, norm_en, ga, cite) per quote


# ---------- loading ----------

def read(name):
    with open(os.path.join(SS, name), encoding='utf-8') as f:
        return f.read()


def load_bank():
    out = []
    for q in json.loads(read('quotes.json'))['quotes']:
        out.append((norm(q['de']), norm(q['en']), str(q.get('ga', '')), q['cite']))
    return tuple(out)


def load_context(supplied=(), bank=None):
    src = json.loads(read('sources.json'))
    hosts = tuple(h['url'].rstrip('/') for h in src['hosts'])
    exact = {s['url'].rstrip('/') for m in src.get('modules', {}).values() for s in m['sources']}
    exact |= {s['url'].rstrip('/') for s in src.get('sophia_commons', [])}
    return Context(hosts, frozenset(exact), frozenset(u.rstrip('/') for u in supplied),
                   bank if bank is not None else load_bank())


# ---------- text helpers ----------

def plain_chars(s):
    for bad, good in SWAP.items():
        s = s.replace(bad, good)
    return s


def norm(s):
    """Compare quotes on words: plain characters, one space, lower case, no edge punctuation."""
    s = re.sub(r'\s+', ' ', plain_chars(htmllib.unescape(s))).strip().lower()
    return s.strip(' .,;:!?"\'()[]')


def body_of(page):
    """The page without head, scripts and styles."""
    page = re.sub(r'(?is)<head.*?</head>|<script.*?</script>|<style.*?</style>', ' ', page)
    return page


def visible_text(fragment):
    t = re.sub(r'(?i)<(p|li|h\d|div|blockquote|br|td|th|tr|ul|ol|section|header|footer|nav)\b[^>]*>', '\n', fragment)
    t = re.sub(r'<[^>]+>', ' ', t)
    t = plain_chars(htmllib.unescape(t))
    return re.sub(r'[ \t]+', ' ', t)


def non_plain(raw):
    """Characters that are not plain keyboard characters (letters such as umlauts are fine)."""
    import unicodedata
    return sorted({c for c in raw if ord(c) > 127 and not unicodedata.category(c).startswith(('L', 'M'))})


def external_links(page):
    return re.findall(r'href="(https?://[^"]+)"', page)


def link_ok(url, ctx):
    u = url.split('#')[0].rstrip('/')
    if u == SITE or u.startswith(SITE + '/'):
        return True
    host = urlparse(u).netloc.lower()
    if host == 'sophiacommons.org' or host.endswith('.sophiacommons.org'):
        return u in ctx.supplied or u in ctx.exact
    if u in ctx.exact or u in ctx.supplied:
        return True
    return any(u == h or u.startswith(h + '/') for h in ctx.hosts)


def strip_links(page, ctx):
    """Turn links to unlisted sites into plain text; return the page and what was removed."""
    removed = []

    def fix(m):
        if link_ok(m.group(1), ctx):
            return m.group(0)
        removed.append(m.group(1))
        return m.group(2)
    page = re.sub(r'<a\s+href="(https?://[^"]+)"[^>]*>(.*?)</a>', fix, page, flags=re.S)
    return page, removed


# ---------- the individual rules ----------

def bare_steiner(page):
    """Places where "Steiner" is not preceded by "Rudolf" (links and image paths ignored)."""
    text = re.sub(r'(href|src)="[^"]*"', '', page)
    text = re.sub(r'\s+', ' ', plain_chars(htmllib.unescape(text)))
    return [m.group(0) for m in re.finditer(r'(?<!Rudolf )(?<!Rudolf-)\bSteiner\w*', text)]


def in_bank(quote, lang, bank):
    """The bank entry this quotation comes from, word for word (a fragment is fine), or None."""
    pieces = [norm(p) for p in quote.split('...') if norm(p)]
    if not pieces:
        return None
    for de, en, ga, cite in bank:
        texts = (de,) if lang == 'de' else (en, de)
        for t in texts:
            if all(p in t for p in pieces):
                return ga, cite
    return None


def quotations(page):
    """(kind, text) for every blockquote and every inline quotation in the visible body."""
    body = body_of(page)
    out = []
    for m in re.finditer(r'(?is)<blockquote\b[^>]*>(.*?)</blockquote>', body):
        inner = re.sub(r'(?is)<(cite|footer)\b.*?</\1>', ' ', m.group(1))
        out.append(('blockquote', visible_text(inner).strip()))
    rest = re.sub(r'(?is)<blockquote\b.*?</blockquote>', '\n', body)
    for m in re.finditer(r'"([^"\n]{2,800})"', visible_text(rest)):
        out.append(('inline', m.group(1).strip()))
    return out


def check_quotes(page, lang, bank):
    errors, notes, used = [], [], []
    text = visible_text(body_of(page))
    for kind, q in quotations(page):
        words = len(q.split())
        hit = in_bank(q, lang, bank)
        if hit:
            used.append(q)
            ga = hit[0].split('/')[0]
            if ga and not re.search(r'\bGA\s*' + re.escape(ga) + r'\b', text):
                errors.append(f'quote from the bank without its cite (GA {hit[0]}): "{q[:60]}"')
            continue
        if kind == 'blockquote' or words >= LONG_QUOTE:
            errors.append(f'quotation not in the quote bank ({"German" if lang == "de" else "English"}): "{q[:80]}"')
        elif words >= 3:
            notes.append(f'short quotation, check it is a title or term, not a quote: "{q}"')
    return errors, notes, used


def check_forbidden(page):
    errors, notes = [], []
    full = re.sub(r'\s+', ' ', plain_chars(htmllib.unescape(page)))
    for pat in FOUNDATION_STONE:
        if re.search(pat, full, re.I):
            errors.append('Foundation Stone verse quoted or reproduced: ' + pat)
    for pat in FIRST_CLASS:
        if re.search(pat, full, re.I):
            errors.append('First Class (GA 270) content: ' + pat)
    if re.search(r'\bMMA\b', full):
        errors.append('names the MMA')
    lodge_text = re.sub(RITE_TITLE, ' ', full, flags=re.I)
    for pat in LODGE:
        if re.search(pat, lodge_text, re.I):
            errors.append('names a rite or Grand Lodge, or Masonic emblem: ' + pat)
    for m in re.finditer(r'<img\b[^>]*>', page, re.I):
        if re.search(r'mason|maurer|lodge|loge|compass|zirkel', m.group(0), re.I):
            errors.append('image that may show Masonic imagery: ' + m.group(0)[:80])
    text = visible_text(body_of(page))
    for pat in FIRST_CLASS_NOTE:
        if re.search(pat, text, re.I):
            notes.append('mentions the First Class or the blue card; make sure nothing from it is given: ' + pat.replace('\\b', ''))
    for pat in MASONIC_NOTE:
        if re.search(pat, text, re.I):
            notes.append('mentions Freemasonry or a lodge; please read that passage closely: ' + pat.replace('\\b', ''))
            break
    return errors, notes


def check_app(page):
    m = re.search(r'(?is)<main\b.*?</main>', page)
    main = visible_text(m.group(0) if m else body_of(page))
    hits = [x.start() for x in re.finditer(APP, main, re.I)]
    notes = []
    if len(hits) > 1:
        notes.append(f'mentions the app {len(hits)} times; the rules allow one, at the end')
    if hits and hits[0] < len(main) / 2:
        notes.append('mentions the app in the first half; the rules say at the end only')
    return notes


def check_formal_sie(page, used_quotes):
    text = visible_text(body_of(page))
    for q in used_quotes:
        text = text.replace(q, ' ')
    hits = re.findall(r'\b(du|dich|dir|dein\w*)\b', text)
    return ['German uses "du" (' + ', '.join(sorted(set(hits))) + '); the rules ask for formal "Sie"'] if hits else []


# ---------- the whole page ----------

def check(page, lang, slug, other_slug, ctx):
    """Return (errors, notes) for one article page."""
    errors, notes = [], []
    path = ('/de' if lang == 'de' else '') + '/blog/' + slug + '.html'
    other = ('/blog/' if lang == 'de' else '/de/blog/') + other_slug + '.html'
    byline = 'das Spiritual Science Team' if lang == 'de' else 'the Spiritual Science team'
    for need, why in [('<meta name="ss-status" content="draft">', 'draft marker'),
                      ('<meta name="robots" content="noindex">', 'noindex'),
                      ('class="draft-banner"', 'draft banner'),
                      (f'<link rel="canonical" href="{SITE}{path}">', 'canonical link to its own address'),
                      (f'hreflang="{"en" if lang == "de" else "de"}" href="{SITE}{other}"', 'link to its other language'),
                      ('id="sources"', 'Sources section'),
                      ('id="read-next"', 'Read next section'),
                      (byline, 'byline "' + byline + '"'),
                      ('class="note-line"', 'closing note')]:
        if need not in page:
            errors.append('missing ' + why)
    if not page.lstrip().lower().startswith('<!doctype html'):
        errors.append('not a full HTML page')
    bad_chars = non_plain(page)
    if bad_chars:
        errors.append('characters that are not plain keyboard characters: ' + ' '.join(f'U+{ord(c):04X}' for c in bad_chars[:8]))
    links = external_links(page)
    bad = [u for u in links if not link_ok(u, ctx)]
    if bad:
        errors.append('links to pages not on the approved lists or not supplied: ' + ', '.join(sorted(set(bad))[:5]))
    if not any(urlparse(u).netloc.lower() in RECORDING_HOSTS for u in links):
        errors.append('no link to the free recording (rudolfsteineraudio.com) or the text (rsarchive.org)')
    steiner = bare_steiner(page)
    if steiner:
        errors.append(f'"Steiner" without "Rudolf" {len(steiner)} time(s); always write "Rudolf Steiner"')
    q_err, q_notes, used = check_quotes(page, lang, ctx.bank)
    errors += q_err
    notes += q_notes
    f_err, f_notes = check_forbidden(page)
    errors += f_err
    notes += f_notes
    notes += check_app(page)
    if lang == 'de':
        notes += check_formal_sie(page, used)
    if len(page) > 380000:
        errors.append('page too large')
    return errors, notes


def check_reddit(title, body, url, bank):
    notes = []
    if not title or len(title) > 300:
        notes.append('Reddit title missing or over 300 characters')
    links = re.findall(r'https?://[^\s)\]]+', body)
    if links.count(url) != 1:
        notes.append('Reddit post should link the article exactly once')
    others = [u for u in links if u != url]
    if others:
        notes.append('Reddit post has other links: ' + ', '.join(others[:3]))
    if 'Spiritual Science' not in body:
        notes.append('Reddit post is missing the founder line')
    if bare_steiner(title + '\n' + body):
        notes.append('Reddit post says "Steiner" without "Rudolf"')
    for m in re.finditer(r'"([^"\n]{2,800})"', plain_chars(title + '\n' + body)):
        if len(m.group(1).split()) >= LONG_QUOTE and not in_bank(m.group(1), 'en', bank):
            notes.append('Reddit post quotes something not in the quote bank: "' + m.group(1)[:60] + '"')
    f_err, _ = check_forbidden(title + '\n' + body)
    notes += ['Reddit: ' + e for e in f_err]
    if non_plain(title + body):
        notes.append('Reddit post has characters that are not plain keyboard characters')
    if len(body) > 4000:
        notes.append('Reddit post is long; Reddit readers prefer short posts')
    return notes
