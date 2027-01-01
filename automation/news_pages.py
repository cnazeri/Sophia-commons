"""Read a listing's news page when its website has no feed (owner, 2026-12-31: "check the websites in the
directory for any other news that can be added").

Plain HTML, no browser: many school and farm sites have a "News" or "Blog" page but no RSS feed.
  news_link(home_url, html)      -> the site's news/blog page, found from the home page's links
  article_links(page_url, html)  -> (title, url) for posts listed on that page, same site only
  page_date(url, html)           -> a post's publish date from its URL or its page
  read_news_page(page_url)       -> items in the same shape as news_roundup.read_feed()
Used by find_news_pages.py (finds the pages) and news_roundup.py (reads them every day).
"""
import html as htmlmod
import re
from datetime import datetime, timezone
from urllib.parse import urljoin, urlparse

import requests

UA = {'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36'}
ANCHOR = re.compile(r'<a\b([^>]*)>(.*?)</a>', re.I | re.S)
# words for a news page, in a link's text or its path (English first; a few German/Dutch ones cost nothing)
NEWS_WORDS = re.compile(r'\b(news|blog|stories|updates|announcements|happenings|journal|aktuelles|neuigkeiten|nieuws)\b', re.I)
NOT_NEWS = re.compile(r'newsletter|/(tag|category|author|feed|wp-json|login|cart|shop)/|\.(pdf|jpg|png|docx?)$|mailto:|tel:', re.I)
URL_DATE = re.compile(r'/(20\d\d)/(0[1-9]|1[0-2])(?:/(0[1-9]|[12]\d|3[01]))?/')
META_DATE = re.compile(r'<meta[^>]+(?:property|name|itemprop)=["\'](?:article:published_time|datePublished|date|pubdate|og:published_time)["\'][^>]*>', re.I)
TIME_TAG = re.compile(r'<time\b[^>]*datetime=["\']([^"\']+)["\']', re.I)
JSONLD_DATE = re.compile(r'"datePublished"\s*:\s*"([^"]+)"')
OG_DESC = re.compile(r'<meta[^>]+(?:property|name)=["\'](?:og:description|description)["\'][^>]*>', re.I)
MAX_ARTICLES = 3   # posts read per page per run: the newest few are all we need


def _attr(tag, name):
    m = re.search(r'\b%s\s*=\s*["\']([^"\']*)["\']' % name, tag, re.I)
    return m.group(1).strip() if m else ''


def _text(fragment):
    return re.sub(r'\s+', ' ', htmlmod.unescape(re.sub(r'<[^>]+>', ' ', fragment or ''))).strip()


def _same_site(a, b):
    strip = lambda u: urlparse(u).netloc.lower().removeprefix('www.')
    return strip(a) == strip(b)


def news_link(home_url, page):
    """The home page's link to its news or blog page, or '' when there is none."""
    best = ''
    for attrs, inner in ANCHOR.findall(page or ''):
        href = _attr(attrs, 'href')
        if not href or href.startswith('#') or NOT_NEWS.search(href):
            continue
        url = urljoin(home_url, href).split('#')[0]
        if not url.startswith('http') or not _same_site(url, home_url):
            continue
        text, path = _text(inner), urlparse(url).path.lower()
        path_hit = NEWS_WORDS.search(path.replace('-', ' ').replace('_', ' '))
        if len(text) <= 30 and NEWS_WORDS.search(text) and 'newsletter' not in text.lower():
            # a short menu label ("News", "Latest News", "Our Blog") is the surest sign
            if path_hit or not best:
                best = url
            if path_hit:
                return url
        elif path_hit and not best and path.count('/') <= 3:
            best = url
    return best


def article_links(page_url, page):
    """(title, url) for posts linked from a news page: same site, below or beside the page, with a real headline."""
    base = urlparse(page_url).path.rstrip('/')
    out, seen = [], {page_url.rstrip('/')}
    for attrs, inner in ANCHOR.findall(page or ''):
        href = _attr(attrs, 'href')
        if not href or href.startswith('#') or NOT_NEWS.search(href):
            continue
        url = urljoin(page_url, href).split('#')[0]
        if not url.startswith('http') or not _same_site(url, page_url) or url.rstrip('/') in seen:
            continue
        path = urlparse(url).path.rstrip('/')
        title = _text(inner)
        if len(title) < 12 or len(title.split()) < 3 or re.fullmatch(r'(read|learn|see|view) (more|all|the rest).*', title, re.I):
            continue
        # a post lives under the news page (/news/our-fair) or has a date in its path (/2026/12/our-fair)
        if not ((base and path.startswith(base + '/')) or URL_DATE.search(path + '/')):
            continue
        if re.search(r'/page/\d+$', path):
            continue
        seen.add(url.rstrip('/'))
        out.append((title[:200], url))
    return out


def _parse(s):
    s = (s or '').strip()
    for fmt in ('%Y-%m-%dT%H:%M:%S%z', '%Y-%m-%dT%H:%M:%S.%f%z', '%Y-%m-%dT%H:%M%z', '%Y-%m-%d'):
        try:
            d = datetime.strptime(s.replace('Z', '+00:00')[:32], fmt)
            return d if d.tzinfo else d.replace(tzinfo=timezone.utc)
        except ValueError:
            continue
    m = re.match(r'(20\d\d)-(\d\d)-(\d\d)', s)
    if m:
        try:
            return datetime(int(m[1]), int(m[2]), int(m[3]), tzinfo=timezone.utc)
        except ValueError:
            return None
    return None


def page_date(url, page=''):
    """A post's publish date: the page's own metadata first, then a full date in its URL."""
    for tag in META_DATE.findall(page or ''):
        d = _parse(_attr(tag, 'content'))
        if d:
            return d
    for s in JSONLD_DATE.findall(page or '') + TIME_TAG.findall(page or '')[:1]:
        d = _parse(s)
        if d:
            return d
    m = URL_DATE.search(urlparse(url).path + '/')
    if m and m.group(3):
        return datetime(int(m[1]), int(m[2]), int(m[3]), tzinfo=timezone.utc)
    return None


def description(page):
    for tag in OG_DESC.findall(page or ''):
        text = _text(_attr(tag, 'content'))
        if len(text) > 30:
            return text
    return ''


def read_news_page(page_url, get=None):
    """Newest posts on a listing's news page, each with its date read from the post itself."""
    get = get or (lambda u: requests.get(u, headers=UA, timeout=12))
    r = get(page_url)
    if not r.ok:
        raise RuntimeError('news page %s' % r.status_code)
    items = []
    for title, url in article_links(r.url or page_url, r.text[:600000])[:MAX_ARTICLES]:
        try:
            a = get(url)
            body = a.text[:400000] if a.ok else ''
        except requests.RequestException:
            body = ''
        items.append({'title': title, 'link': url, 'summary': description(body), 'date': page_date(url, body)})
    return items
