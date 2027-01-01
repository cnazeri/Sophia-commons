"""Run: python3 automation/test_news_pages.py"""
from datetime import datetime, timezone
from news_pages import news_link, article_links, page_date, read_news_page

HOME = '''<nav><a href="/about">About Us</a><a href="/newsletter">Newsletter</a>
<a href="https://facebook.com/x/news">News</a><a href="/whats-on/latest-news">Latest News</a>
<a href="/admissions">Admissions</a></nav>'''


def test_news_link():
    assert news_link('https://www.greenmeadow.org/', HOME) == 'https://www.greenmeadow.org/whats-on/latest-news'
    # the newsletter sign-up and other sites never count
    assert news_link('https://a.org/', '<a href="/newsletter">Newsletter</a><a href="https://b.org/news">News</a>') == ''
    # a blog found by its path when the label says something else
    assert news_link('https://farm.com', '<a href="/blog/">From the Farm</a>') == 'https://farm.com/blog/'
    assert news_link('https://a.org/', '') == ''


NEWS = '''<a href="/news/page/2">Older posts</a>
<a href="/news/michaelmas-festival-brings-families-together">Michaelmas festival brings families together</a>
<a href="/news/michaelmas-festival-brings-families-together">Read more</a>
<a href="https://www.school.org/2026/12/new-barn-opens-for-the-farm-program/">New barn opens for the farm program</a>
<a href="/contact">Contact the school office today</a>
<a href="https://other.org/news/big-story-elsewhere">A big story on another site</a>'''


def test_article_links():
    got = article_links('https://school.org/news', NEWS)
    assert got == [('Michaelmas festival brings families together', 'https://school.org/news/michaelmas-festival-brings-families-together'),
                   ('New barn opens for the farm program', 'https://www.school.org/2026/12/new-barn-opens-for-the-farm-program/')]


def test_page_date():
    d = datetime(2026, 12, 20, tzinfo=timezone.utc)
    assert page_date('https://a.org/x', '<meta property="article:published_time" content="2026-12-20T09:00:00+00:00">').date() == d.date()
    assert page_date('https://a.org/x', '{"@type":"NewsArticle","datePublished":"2026-12-20"}') == d
    assert page_date('https://a.org/x', '<time class="date" datetime="2026-12-20">Dec 20</time>') == d
    assert page_date('https://a.org/2026/12/20/fair/') == d
    assert page_date('https://a.org/2026/12/fair/') is None      # month only: not enough to trust
    assert page_date('https://a.org/news/fair', '<p>no date</p>') is None


class R:
    def __init__(self, url, text, ok=True):
        self.url, self.text, self.ok, self.status_code = url, text, ok, 200 if ok else 404


def test_read_news_page():
    pages = {
        'https://school.org/news': R('https://school.org/news', NEWS),
        'https://school.org/news/michaelmas-festival-brings-families-together': R('', '<meta name="description" content="Over three hundred families came to the Michaelmas festival on the school farm.">'
                                                                                   '<time datetime="2026-12-28">'),
        'https://www.school.org/2026/12/new-barn-opens-for-the-farm-program/': R('', '', ok=False),
    }
    items = read_news_page('https://school.org/news', get=lambda u: pages[u])
    assert len(items) == 2
    assert items[0]['date'] == datetime(2026, 12, 28, tzinfo=timezone.utc)
    assert items[0]['summary'].startswith('Over three hundred families')
    assert items[1]['date'] is None       # unreadable post and no full date: news_roundup skips it


if __name__ == '__main__':
    test_news_link(); test_article_links(); test_page_date(); test_read_news_page()
    print('All news page checks passed')
