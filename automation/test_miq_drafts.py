"""Run: python3 automation/test_miq_drafts.py"""
from datetime import datetime, timezone

from miq_drafts import (PACIFIC, allowed_urls, check, check_reddit, month_slots, next_month, next_slots, org_urls,
                        plain_chars, plan_slots, read, strip_links)

ALLOWED = allowed_urls()
ORGS = org_urls(read('organizations.md').split('## Manufacturers')[0])


def page(body, lang='en', slug='a', other='b'):
    me = ('/de' if lang == 'de' else '') + f'/learn/{slug}.html'
    tw = ('/learn/' if lang == 'de' else '/de/learn/') + f'{other}.html'
    ol = 'en' if lang == 'de' else 'de'
    return (f'<!doctype html><html><head><meta name="mq-status" content="draft">\n<meta name="robots" content="noindex">'
            f'<link rel="canonical" href="https://mistletoeiq.com{me}">'
            f'<link rel="alternate" hreflang="{ol}" href="https://mistletoeiq.com{tw}"></head><body>'
            f'<div class="draft-banner">Draft</div>{body}<h2 id="sources">Sources</h2>'
            f'<p class="note-line">This explains.</p></body></html>')


GOOD = ('<p><a href="https://www.gaed.de" target="_blank">GAAeD</a> and '
        '<a href="https://www.klinik-arlesheim.ch">Klinik Arlesheim</a>. '
        '<a href="https://pubmed.ncbi.nlm.nih.gov/23890767/">MAPAC</a></p>')


def test_good_page_passes():
    errors, notes = check(page(GOOD), 'en', 'a', 'b', ALLOWED, ORGS)
    assert errors == [], errors
    assert notes == []


def test_the_first_article_passes():
    html = read('template_en.html')
    errors, _ = check(html, 'en', 'what-is-mistletoe-therapy', 'was-ist-misteltherapie', ALLOWED, ORGS)
    assert errors == [], errors
    errors, _ = check(read('template_de.html'), 'de', 'was-ist-misteltherapie', 'what-is-mistletoe-therapy', ALLOWED, ORGS)
    assert errors == [], errors


def test_unlisted_link_is_an_error_and_gets_stripped():
    html = page(GOOD + '<a href="https://shop.example.com/buy">buy here</a>')
    errors, _ = check(html, 'en', 'a', 'b', ALLOWED, ORGS)
    assert any('not on the approved lists' in e for e in errors)
    fixed, removed = strip_links(html, ALLOWED)
    assert 'shop.example.com' not in fixed and 'buy here' in fixed
    assert removed == ['https://shop.example.com/buy']


def test_makers_do_not_count_as_organizations():
    body = '<a href="https://iscador.com">Iscador</a> <a href="https://www.abnoba.de">Abnoba</a>'
    errors, _ = check(page(body), 'en', 'a', 'b', ALLOWED, ORGS)
    assert any('organizations' in e for e in errors)


def test_missing_draft_marker_and_banned_words():
    html = page(GOOD + '<p>Mistletoe cures cancer.</p>').replace('<meta name="robots" content="noindex">', '')
    errors, _ = check(html, 'en', 'a', 'b', ALLOWED, ORGS)
    assert 'missing noindex' in errors
    assert any('banned' in e for e in errors)


def test_advice_and_other_temperatures_are_flagged_for_the_owner():
    html = page(GOOD + '<p>You should inject in the morning. Call at 39 &deg;C.</p><p>Fever over 38.0 &deg;C.</p>')
    _, notes = check(html, 'en', 'a', 'b', ALLOWED, ORGS)
    assert any('advice' in n for n in notes)
    assert any('39' in n for n in notes) and not any('38.0 &deg;C' in n for n in notes)


def test_wrong_twin_link_is_an_error():
    errors, _ = check(page(GOOD, other='zzz'), 'en', 'a', 'b', ALLOWED, ORGS)
    assert 'missing link to its other language' in errors


def test_plain_characters():
    assert plain_chars('a — b “q” it’s…') == 'a ,  b "q" it\'s...'


def test_slots_are_next_tuesday_and_friday_at_six_pacific():
    sat = datetime(2026, 12, 12, 15, 0, tzinfo=timezone.utc)      # Saturday 7:00 am Pacific
    a, b = next_slots(sat, set())
    assert (a.astimezone(PACIFIC).strftime('%a %d %H:%M'), b.astimezone(PACIFIC).strftime('%a %d %H:%M')) == \
        ('Tue 15 06:00', 'Fri 18 06:00')
    c, d = next_slots(sat, {a.isoformat()})                         # Tuesday already planned
    assert c == b and d.astimezone(PACIFIC).strftime('%a %d') == 'Tue 22'


def test_ten_slots_cover_five_weeks():
    sat = datetime(2026, 12, 12, 15, 0, tzinfo=timezone.utc)
    s = next_slots(sat, set(), 10)
    days = [x.astimezone(PACIFIC).strftime('%a %b %d') for x in s]
    assert len(s) == 10 and days[0] == 'Tue Dec 15' and days[-1] == 'Fri Jan 15', days


def test_monthly_run_fills_all_of_next_month():
    first_sat = datetime(2027, 1, 2, 15, 0, tzinfo=timezone.utc)   # first Saturday of January
    assert next_month(first_sat) == (2027, 2)
    s = plan_slots([], first_sat)
    days = [x.astimezone(PACIFIC).strftime('%a %b %d %H:%M') for x in s]
    assert len(s) == 8 and days[0] == 'Tue Feb 02 06:00' and days[-1] == 'Fri Feb 26 06:00', days
    taken = [{'pair': 'x', 'status': 'review', 'planned_for': s[0].isoformat()}]
    assert plan_slots(taken, first_sat) == s[1:]


def test_month_option_skips_slots_under_24_hours_ahead():
    wed = datetime(2026, 12, 9, 20, 0, tzinfo=timezone.utc)
    days = [x.astimezone(PACIFIC).strftime('%a %d') for x in plan_slots([], wed, month=(2026, 12))]
    assert days == ['Fri 11', 'Tue 15', 'Fri 18', 'Tue 22', 'Fri 25', 'Tue 29'], days
    thu = datetime(2026, 12, 10, 15, 0, tzinfo=timezone.utc)
    assert month_slots(2026, 12, thu, set())[0].astimezone(PACIFIC).day == 15


def test_weekly_count_mode_still_works():
    sat = datetime(2026, 12, 12, 15, 0, tzinfo=timezone.utc)
    assert len(plan_slots([], sat, count=2)) == 2


def test_listing_links_are_allowed():
    assert any(u.startswith('https://sophiacommons.org/listing/klinik-arlesheim') for u in ALLOWED)
    assert 'https://www.helixor.de' in ALLOWED


def test_reddit_post_checks():
    url = 'https://mistletoeiq.com/learn/a.html'
    good = f'Point one. Point two.\n\nLonger write-up with sources: {url}\n\nWhat did you notice?\n\n(I run Mistletoe IQ, the site this comes from.)'
    assert check_reddit('What is it?', good, url) == []
    bad = good.replace(url, 'https://shop.example.com') + ' Mistletoe IQ'
    notes = check_reddit('', bad, url)
    assert any('exactly once' in n for n in notes) and any('other links' in n for n in notes) and any('title' in n for n in notes)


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
