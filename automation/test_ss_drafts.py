"""Run: python3 automation/test_ss_drafts.py   (no network: fixtures only)"""
import json
from datetime import datetime, timezone

from ss_checks import (bare_steiner, check, check_forbidden, check_reddit, in_bank, load_bank, load_context, norm,
                       plain_chars, read, strip_links)
from ss_drafts import (PACIFIC, material_from_rows, month_slots, next_month, next_slots, pick_topics, plan_slots,
                       topics)

BANK = load_bank()
CTX = load_context()
SAT = datetime(2026, 12, 12, 15, 0, tzinfo=timezone.utc)          # Saturday 7:00 am Pacific
WED = datetime(2026, 12, 9, 20, 0, tzinfo=timezone.utc)           # Wednesday noon Pacific (today)
REC = '<a href="https://www.rudolfsteineraudio.com/cycleoftheyear/cycleoftheyearpage.html">the recording</a>'


def page(body, lang='en', slug='a', other='b'):
    me = ('/de' if lang == 'de' else '') + f'/blog/{slug}.html'
    tw = ('/blog/' if lang == 'de' else '/de/blog/') + f'{other}.html'
    ol = 'en' if lang == 'de' else 'de'
    by = 'das Spiritual Science Team' if lang == 'de' else 'the Spiritual Science team'
    return (f'<!doctype html><html><head><meta name="ss-status" content="draft">\n<meta name="robots" content="noindex">'
            f'<link rel="canonical" href="https://spiritualscience.app{me}">'
            f'<link rel="alternate" hreflang="{ol}" href="https://spiritualscience.app{tw}"></head><body>'
            f'<div class="draft-banner">Draft</div><main><p>{by}</p>{body}<h2 id="read-next">Read next</h2>'
            f'<h2 id="sources">Sources</h2><p class="note-line">About this article.</p></main></body></html>')


def fmt(lines):
    return '\n'.join(lines)


# ---------- templates, topics, bank ----------

def test_templates_pass():
    for lang, slug, other in (('en', 'the-cycle-of-the-year', 'der-jahreslauf'), ('de', 'der-jahreslauf', 'the-cycle-of-the-year')):
        errors, notes = check(read(f'template_{lang}.html'), lang, slug, other, CTX)
        assert errors == [], (lang, errors)
        assert notes == [], (lang, notes)


def test_good_page_passes():
    errors, notes = check(page('<p>Rudolf Steiner spoke in Dornach. ' + REC + '</p>'), 'en', 'a', 'b', CTX)
    assert errors == [] and notes == [], (errors, notes)


def test_topics_are_complete_and_use_known_modules():
    mods = json.loads(read('sources.json'))['modules']
    keys = {'pair', 'en_slug', 'de_slug', 'kicker_en', 'kicker_de', 'title_en', 'title_de', 'brief', 'module', 'keywords'}
    ts = topics()
    assert len(ts) >= 16 and len({t['pair'] for t in ts}) == len(ts)
    for t in ts:
        assert keys <= set(t), t['pair']
        assert t['module'] in mods, t['pair']
        assert len(t['kicker_en']) <= 40 and len(t['kicker_de']) <= 40
        assert not bare_steiner(t['title_en'] + t['title_de'] + t['brief']), t['pair']
        for word in ('Waldorf', 'biodynamic', 'Biodynam'):
            assert word.lower() not in t['title_en'].lower() + t['title_de'].lower(), t['pair']


def test_bank_has_german_and_a_cite_and_nothing_forbidden():
    bank = json.loads(read('quotes.json'))['quotes']
    assert len(bank) > 1000
    for q in bank:
        assert q['de'] and q['cite'], q['id']
        assert q['module'] != 'foundation-stone' and q['ga'] != '270' and 'Foundation Stone' not in q['cite'], q['id']
        assert check_forbidden(q['de'] + ' ' + q['en'])[0] == [], q['id']
        assert plain_chars(q['de'] + q['en'] + q['cite']) == q['de'] + q['en'] + q['cite'], q['id']


# ---------- quotes ----------

QUOTE = BANK[0]


def bank_entry(module):
    q = next(q for q in json.loads(read('quotes.json'))['quotes'] if q['module'] == module)
    return q


def test_bank_quote_passes_in_both_languages():
    q = bank_entry('cycle-year')
    en = page(f'<blockquote>{q["en"]}<cite>{q["cite"]}</cite></blockquote><p>Rudolf Steiner said it. {REC}</p>')
    assert check(en, 'en', 'a', 'b', CTX)[0] == []
    de = page(f'<p>Rudolf Steiner sagt: "{q["de"]}" ({q["cite"]}) {REC}</p>', 'de')
    assert check(de, 'de', 'a', 'b', CTX)[0] == []


def test_fragment_and_ellipsis_of_a_bank_quote_pass():
    q = bank_entry('cycle-year')
    words = q['en'].rstrip('.').split()
    frag = ' '.join(words[2:9])
    assert in_bank(frag, 'en', BANK)
    assert in_bank(' '.join(words[:3]) + ' ... ' + ' '.join(words[-3:]), 'en', BANK)


def test_invented_quote_is_rejected():
    body = f'<p>Rudolf Steiner once said: "The soul must always walk the path of light with great courage." GA 9. {REC}</p>'
    errors, _ = check(page(body), 'en', 'a', 'b', CTX)
    assert any('not in the quote bank' in e for e in errors), errors
    errors, _ = check(page(f'<blockquote>Short made up line.</blockquote><p>{REC}</p>'), 'en', 'a', 'b', CTX)
    assert any('not in the quote bank' in e for e in errors), errors


def test_german_article_must_quote_the_german():
    q = bank_entry('cycle-year')
    de = page(f'<p>Rudolf Steiner sagt: "{q["en"]}" ({q["cite"]}) {REC}</p>', 'de')
    errors, _ = check(de, 'de', 'a', 'b', CTX)
    assert any('not in the quote bank (German)' in e for e in errors), errors


def test_bank_quote_without_its_cite_is_an_error():
    q = bank_entry('cycle-year')
    errors, _ = check(page(f'<blockquote>{q["en"]}</blockquote><p>Rudolf Steiner. {REC}</p>'), 'en', 'a', 'b', CTX)
    assert any('without its cite' in e for e in errors), errors


def test_short_quotes_are_notes_not_errors():
    errors, notes = check(page(f'<p>Rudolf Steiner called it "the great breathing" in 1923. {REC}</p>'), 'en', 'a', 'b', CTX)
    assert errors == [] and any('short quotation' in n for n in notes), (errors, notes)


def test_norm_ignores_curly_quotes_and_case():
    assert norm('\u201eDie Erde\u201c ') == norm('die erde')


# ---------- Rudolf Steiner ----------

def test_bare_steiner_is_rejected():
    errors, _ = check(page(f'<p>Rudolf Steiner taught this. Later Steiner said more. {REC}</p>'), 'en', 'a', 'b', CTX)
    assert any('without "Rudolf"' in e for e in errors), errors
    assert bare_steiner('<title>Steiner on karma</title>') == ['Steiner']
    assert bare_steiner('Rudolf Steiner and Rudolf Steiners Werk, Rudolf-Steiner-Schule') == []
    assert bare_steiner('<a href="https://www.rudolfsteineraudio.com/x">listen</a>') == []


# ---------- forbidden content ----------

def test_foundation_stone_verses_are_rejected():
    for verse in ('Menschenseele! Du lebest in den Gliedern', 'Soul of Man! Thou livest in the limbs',
                  'Practise spirit-recalling in depths of soul', 'Übe Geist-Besinnen'):
        errors, _ = check(page(f'<p>Rudolf Steiner. {verse}. {REC}</p>'), 'en', 'a', 'b', CTX)
        assert any('Foundation Stone' in e for e in errors), verse
    errors, _ = check(page(f'<p>Rudolf Steiner laid the Foundation Stone at Christmas 1923. {REC}</p>'), 'en', 'a', 'b', CTX)
    assert errors == []


def test_first_class_is_rejected_and_mentions_are_flagged():
    errors, _ = check(page(f'<p>Rudolf Steiner, GA 270, the class lessons. {REC}</p>'), 'en', 'a', 'b', CTX)
    assert sum('First Class' in e for e in errors) >= 2, errors
    errors, notes = check(page(f'<p>Rudolf Steiner founded the First Class in 1924. {REC}</p>'), 'en', 'a', 'b', CTX)
    assert errors == [] and any('First Class' in n for n in notes)


def test_mma_grand_lodge_and_emblems_are_rejected():
    for ok in ('The Memphis Misraim Rite', 'Der Memphis-Misraim-Ritus'):
        errors, _ = check(page(f'<p>Rudolf Steiner and {ok}. {REC}</p>'), 'en', 'a', 'b', CTX)
        assert not any('rite' in e for e in errors), (ok, errors)
    for bad in ('the Mysteria Mystica Americana', 'the International Misraim Alliance', 'the Misraim order', 'the MMA', 'the Grand Lodge of Scotland', 'die Großloge',
                'a square and compasses', 'the all-seeing eye'):
        errors, _ = check(page(f'<p>Rudolf Steiner and {bad}. {REC}</p>'), 'en', 'a', 'b', CTX)
        assert errors, bad
    errors, _ = check(page(f'<p>Rudolf Steiner. <img src="/img/masonic-square.png" alt=""> {REC}</p>'), 'en', 'a', 'b', CTX)
    assert any('image' in e for e in errors)
    errors, notes = check(page(f'<p>In GA 93 Rudolf Steiner speaks about Freemasonry. {REC}</p>'), 'en', 'a', 'b', CTX)
    assert errors == [] and any('Freemasonry' in n for n in notes)


# ---------- plain characters, links, app ----------

def test_plain_characters():
    assert plain_chars('a \u2014 b \u201cq\u201d it\u2019s\u2026 \u201eZitat\u201c') == 'a ,  b "q" it\'s... "Zitat"'
    errors, _ = check(page(f'<p>Rudolf Steiner \u2014 1923 \U0001F600 {REC}</p>'), 'en', 'a', 'b', CTX)
    assert any('plain keyboard' in e for e in errors)
    errors, _ = check(page(f'<p>Rudolf Steiner sprach über Grüße. {REC}</p>', 'de'), 'de', 'a', 'b', CTX)
    assert errors == [], errors


def test_recording_link_is_required():
    errors, _ = check(page('<p>Rudolf Steiner.</p>'), 'en', 'a', 'b', CTX)
    assert any('free recording' in e for e in errors)
    errors, _ = check(page('<p>Rudolf Steiner. <a href="https://rsarchive.org/Lectures/x.html">text</a></p>'), 'en', 'a', 'b', CTX)
    assert errors == []


def test_unlisted_link_is_an_error_and_gets_stripped():
    html = page(f'<p>Rudolf Steiner. {REC} <a href="https://shop.example.com/buy">buy here</a></p>')
    errors, _ = check(html, 'en', 'a', 'b', CTX)
    assert any('not on the approved lists' in e for e in errors)
    fixed, removed = strip_links(html, CTX)
    assert 'shop.example.com' not in fixed and 'buy here' in fixed and removed == ['https://shop.example.com/buy']


def test_app_mentioned_more_than_once_is_flagged():
    body = (f'<p>The Spiritual Science app is great.</p><p>Rudolf Steiner. {REC}</p>' + '<p>Text.</p>' * 20
            + '<p>If it helps, the Spiritual Science app has a module.</p>')
    _, notes = check(page(body), 'en', 'a', 'b', CTX)
    assert any('2 times' in n for n in notes) and any('first half' in n for n in notes), notes


def test_informal_du_in_german_is_flagged_but_not_inside_a_bank_quote():
    _, notes = check(page(f'<p>Rudolf Steiner. Kannst du das? {REC}</p>', 'de'), 'de', 'a', 'b', CTX)
    assert any('"du"' in n for n in notes)
    q = next(q for q in json.loads(read('quotes.json'))['quotes'] if ' du ' in f" {q['de']} ")
    _, notes = check(page(f'<p>Rudolf Steiner: "{q["de"]}" ({q["cite"]}, GA {q["ga"]}) {REC}</p>', 'de'), 'de', 'a', 'b', CTX)
    assert not any('"du"' in n for n in notes), notes


# ---------- Sophia Commons material ----------

EVENTS = [
    {'id': 'e1', 'title': 'Holy Nights study days', 'title_en': None, 'description_en': '', 'start_date': '2026-12-27',
     'city': 'Dornach', 'country': 'Switzerland', 'is_online': False, 'organizer_name': 'Goetheanum'},
    {'id': 'e2', 'title': 'Holy Nights online', 'start_date': '2026-12-01', 'is_online': True},       # before the slot
    {'id': 'e3', 'title': 'Biodynamic farm day', 'start_date': '2026-12-28', 'is_online': False},     # off topic
]
VIDEOS = [{'video_id': 'v1', 'title': 'The Holy Nights, a talk', 'url': 'https://www.youtube.com/watch?v=v1',
           'channel_slug': 'goetheanum', 'youtube_channels': {'name': 'Goetheanum', 'active': True}}]
NEWS = [{'id': 'n1', 'title': 'Holy Nights at the Goetheanum', 'excerpt': ''}]
POSTS = [{'slug': 'the-holy-nights-at-home', 'title': 'The Holy Nights at home', 'excerpt': ''}]


def holy_nights():
    return next(t for t in topics() if t['pair'] == 'holy-nights')


def test_material_lists_only_matching_future_items_with_site_links():
    when = datetime(2026, 12, 22, 14, 0, tzinfo=timezone.utc)
    text, urls = material_from_rows(holy_nights(), when, EVENTS, VIDEOS, NEWS, POSTS)
    assert 'https://sophiacommons.org/event/e1' in urls
    assert 'https://sophiacommons.org/event/e2' not in urls and 'https://sophiacommons.org/event/e3' not in urls
    assert {'https://sophiacommons.org/channel/goetheanum', 'https://www.youtube.com/watch?v=v1',
            'https://sophiacommons.org/article/n1', 'https://sophiacommons.org/blog/the-holy-nights-at-home'} <= urls
    assert 'EVENT 2026-12-27' in text and 'Dornach' in text


def test_sophia_commons_links_must_be_supplied():
    when = datetime(2026, 12, 22, 14, 0, tzinfo=timezone.utc)
    _, urls = material_from_rows(holy_nights(), when, EVENTS, VIDEOS, NEWS, POSTS)
    ctx = load_context(urls, BANK)
    good = page(f'<p>Rudolf Steiner. {REC} <a href="https://sophiacommons.org/event/e1">study days</a> '
                '<a href="https://sophiacommons.org/events">all events</a></p>')
    assert check(good, 'en', 'a', 'b', ctx)[0] == []
    made_up = page(f'<p>Rudolf Steiner. {REC} <a href="https://sophiacommons.org/event/e999">made up</a></p>')
    errors, _ = check(made_up, 'en', 'a', 'b', ctx)
    assert any('not supplied' in e for e in errors), errors
    assert check(made_up.replace('e999', 'e1'), 'en', 'a', 'b', CTX)[0] != []   # not supplied for this article


# ---------- schedule ----------

def test_december_fills_remaining_slots_24_hours_ahead():
    s = month_slots(2026, 12, WED, set())
    days = [x.astimezone(PACIFIC).strftime('%a %d %H:%M') for x in s]
    assert days == ['Fri 11 06:00', 'Tue 15 06:00', 'Fri 18 06:00', 'Tue 22 06:00', 'Fri 25 06:00', 'Tue 29 06:00'], days
    thu = datetime(2026, 12, 10, 15, 0, tzinfo=timezone.utc)      # Thursday 7:00 am: Friday 6:00 is under 24 h away
    assert month_slots(2026, 12, thu, set())[0].astimezone(PACIFIC).day == 15


def test_december_topics_fit_the_season():
    plan = pick_topics(topics(), set(), month_slots(2026, 12, WED, set()))
    by_day = {w.astimezone(PACIFIC).day: t['pair'] for t, w in plan}
    assert by_day[22] == 'holy-nights' and by_day[25] == 'christmas-and-the-jesus-child', by_day
    assert by_day[11] == 'advent-inner-preparation'


def test_monthly_run_writes_all_of_next_month_and_skips_taken():
    assert next_month(SAT) == (2027, 1)
    first_sat_jan = datetime(2027, 1, 2, 15, 0, tzinfo=timezone.utc)
    s = plan_slots([], first_sat_jan)
    assert len(s) == 8 and s[0].astimezone(PACIFIC).strftime('%a %b %d') == 'Tue Feb 02', s
    taken = [{'pair': 'x', 'status': 'review', 'planned_for': s[0].isoformat()}]
    assert plan_slots(taken, first_sat_jan)[0] == s[1]
    plan = pick_topics(topics(), set(), s)
    assert len(plan) == 8 and len({t['pair'] for t, _ in plan}) == 8


def test_month_option_and_weekly_count():
    assert len(plan_slots([], WED, month=(2026, 12))) == 6
    a, b = next_slots(SAT, set())
    assert (a.astimezone(PACIFIC).strftime('%a %d'), b.astimezone(PACIFIC).strftime('%a %d')) == ('Tue 15', 'Fri 18')


def test_festival_topics_wait_for_their_window():
    s = month_slots(2027, 6, datetime(2027, 5, 1, tzinfo=timezone.utc), set())
    plan = pick_topics(topics(), set(), s)
    june = {t['pair']: w.astimezone(PACIFIC).day for t, w in plan}
    assert 'st-johns-tide' in june and june['st-johns-tide'] >= 10
    assert 'michael-and-michaelmas' not in june and 'holy-nights' not in june


# ---------- Reddit ----------

def test_reddit_post_checks():
    url = 'https://spiritualscience.app/blog/a.html'
    good = (f'Point one about Rudolf Steiner. Point two.\n\nLonger write-up with sources: {url}\n\nWhat do you think?\n\n'
            '(I help run Spiritual Science, the site this comes from.)')
    assert check_reddit('What are the Holy Nights?', good, url, BANK) == []
    bad = good.replace(url, 'https://shop.example.com').replace('Rudolf Steiner', 'Steiner')
    notes = check_reddit('', bad + ' "this is an invented quotation of six words"', url, BANK)
    for part in ('exactly once', 'other links', 'title', 'without "Rudolf"', 'quote bank'):
        assert any(part in n for n in notes), (part, notes)


if __name__ == '__main__':
    import sys
    fails = 0
    for name, fn in list(globals().items()):
        if name.startswith('test_'):
            try:
                fn(); print('ok  ', name)
            except AssertionError as e:
                fails += 1; print('FAIL', name, e)
    sys.exit(1 if fails else 0)
