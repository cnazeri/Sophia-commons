"""Build the Spiritual Science quote bank and module source list from the app's content.

Reads the SpiritualScience app's module files (app/src/content/*.json). Each module has
parts[].quotes[] with the German original, an English translation and a cite such as
"GA 223, Dornach, 31 March 1923, page 13", checked against the German volumes.

Writes:
  automation/ss/quotes.json   every quote with German text and a cite (the only Rudolf Steiner
                              quotes an article may use, word for word)
  automation/ss/sources.json  replaces only its "modules" key: each module's title, label and
                              source links (rsarchive.org, rudolfsteineraudio.com and others)

Left out on purpose (owner rules, 2026-12-09): the Foundation Stone module and any quote whose
cite names the Foundation Stone, anything from the First Class (GA 270), and the app's
meditation files (verses and mantras).

Run: python3 automation/ss_build_bank.py [--content PATH]
No network, no database. Reads local files and writes two JSON files.
"""
import argparse
import glob
import json
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
SS = os.path.join(HERE, 'ss')
DEFAULT_CONTENT = os.path.expanduser('~/Desktop/Claude_Growth_Agents/SpiritualScience_App/app/src/content')
SKIP_MODULES = {'foundation-stone'}
SWAP = {'\u2014': ', ', '\u2013': '-', '\u201c': '"', '\u201d': '"', '\u201e': '"', '\u2018': "'", '\u2019': "'",
        '\u201a': "'", '\u00ab': '"', '\u00bb': '"', '\u2039': "'", '\u203a': "'", '\u2026': '...', '\u00a0': ' ',
        '\u200b': ''}


def plain(s):
    for bad, good in SWAP.items():
        s = s.replace(bad, good)
    return re.sub(r'\s+', ' ', s).strip()


def excluded(module_id, q):
    cite = q.get('cite', '')
    ga = str(q.get('ga', '')).strip()
    return (module_id in SKIP_MODULES or re.search(r'foundation stone|grundstein', cite, re.I)
            or ga == '270' or ga.startswith('270/') or re.search(r'\bGA 270\b', cite))


def build(content):
    quotes, modules, seen = [], {}, set()
    for path in sorted(glob.glob(os.path.join(content, '*.json'))):
        try:
            with open(path, encoding='utf-8') as f:
                mod = json.load(f)
        except (OSError, ValueError):
            continue
        if not isinstance(mod, dict) or 'parts' not in mod:
            continue
        mid = mod.get('id') or os.path.basename(path)[:-5]
        if mid in SKIP_MODULES:
            continue
        modules[mid] = {'title': plain(mod.get('title', '')), 'label': plain(mod.get('label', '')),
                        'sources': [{'label': plain(s.get('label', '')), 'url': s['url']}
                                    for s in mod.get('sources') or [] if s.get('url', '').startswith('https://')]}
        for part in mod.get('parts') or []:
            for q in part.get('quotes') or []:
                de, cite = q.get('de'), q.get('cite')
                if not isinstance(de, str) or not isinstance(cite, str) or not de.strip() or not cite.strip():
                    continue
                if excluded(mid, q):
                    continue
                key = plain(de)
                if key in seen:
                    continue
                seen.add(key)
                quotes.append({'id': f"{mid}-{part.get('n', 0)}-{len(quotes) + 1}", 'module': mid,
                               'de': key, 'en': plain(q.get('en') or ''), 'cite': plain(cite),
                               'ga': str(q.get('ga', '')), 'page': q.get('page')})
    return quotes, modules


def main():
    p = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    p.add_argument('--content', default=DEFAULT_CONTENT)
    a = p.parse_args()
    quotes, modules = build(a.content)
    if not quotes:
        raise SystemExit('No quotes found in ' + a.content)
    bank = {'_note': 'Rudolf Steiner quotes verified against the German volumes, exported from the SpiritualScience '
                     'app content by automation/ss_build_bank.py. Articles may quote only these, word for word: '
                     'German articles the "de" text, English articles the "en" text, always with the cite. '
                     'Do not edit by hand; rebuild instead.',
            'count': len(quotes), 'quotes': quotes}
    with open(os.path.join(SS, 'quotes.json'), 'w', encoding='utf-8') as f:
        json.dump(bank, f, ensure_ascii=False, indent=0)
        f.write('\n')
    src_path = os.path.join(SS, 'sources.json')
    with open(src_path, encoding='utf-8') as f:
        sources = json.load(f)
    sources = {**sources, 'modules': modules}
    with open(src_path, 'w', encoding='utf-8') as f:
        json.dump(sources, f, ensure_ascii=False, indent=1)
        f.write('\n')
    print(f'{len(quotes)} quotes from {len(modules)} modules')


if __name__ == '__main__':
    main()
