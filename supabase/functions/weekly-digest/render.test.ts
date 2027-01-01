// Shorter, larger-print issue (owner, 2026-12-10: older readers found the text too small and the
// email too long). Run: node --test supabase/functions/weekly-digest/render.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildHtml, oncePerSeries, pickEvents, sentBefore, withoutSent } from "./render.ts";
import type { Digest } from "./render.ts";
import type { Theme } from "./theme.ts";
import { seasonOf } from "./seasons.ts";

const day = (n: number) => new Date(Date.UTC(2026, 11, 12 + n, 18)).toISOString();
const countries = ["USA", "Germany", "UK", "USA", "Germany", "UK", "USA", "Germany", "UK", "Australia"];
const digest = (): Digest => ({
  weekOf: "December 11, 2026",
  season: seasonOf(new Date(Date.UTC(2026, 11, 11))),
  events: [
    ...countries.map((c, i) => ({ id: `e${i}`, title: `Event ${i}`, start_date: day(i), timezone: "UTC", city: "Town", country: c,
      is_online: false, created_at: day(-9), isNew: false })),
    { id: "on1", title: "Online talk", start_date: day(2), timezone: "UTC", is_online: true, created_at: day(-9), isNew: true },
  ],
  videos: Array.from({ length: 8 }, (_, i) => ({ video_id: `v${i}`, channel_slug: `c${i}`, title: `Video ${i}`, url: `https://youtu.be/v${i}`,
    thumbnail_url: "", published_at: day(-2), channel: `Channel ${i}`, summary: "A talk." })),
  news: Array.from({ length: 7 }, (_, i) => ({ id: `n${i}`, title: `News ${i}`, excerpt: "Something happened." })),
  listings: Array.from({ length: 12 }, (_, i) => ({ id: `l${i}`, organization_name: `Place ${i}`, category: "waldorf", city: "City", country: "USA" })),
  placeCount: 4800, countryCount: 80,
});
const count = (html: string, re: RegExp) => (html.match(re) ?? []).length;

test("no text smaller than 16px, main text 20px", () => {
  const html = buildHtml(digest(), "", null);
  const sizes = [...html.matchAll(/font-size:(\d+)px/g)].map((m) => Number(m[1]));
  assert.ok(sizes.every((s) => s >= 16 || s === 0), `small sizes: ${sizes.filter((s) => s < 16 && s !== 0)}`);
  assert.match(html, /font-size:20px;line-height:1\.65/);
});

test("six videos and six news items (owner, 2026-12-17: 6 videos, more news and events)", () => {
  const html = buildHtml(digest(), "", null);
  assert.equal(count(html, /href="https:\/\/youtu\.be\/v\d"/g) / 1, 6);
  assert.equal(count(html, /\/article\/n\d"/g), 6);
});

test("up to six events near the reader in each region, twelve in North America (owner, 2026-12-18)", () => {
  const d = digest();
  const ev = (id: string, i: number, country: string) => ({ id, title: `Talk ${id}`, start_date: day(i), timezone: "UTC", city: "Town",
    country, is_online: false, created_at: day(-9), isNew: false });
  d.events = [...Array.from({ length: 15 }, (_, i) => ev(`u${i}`, i, "USA")), ...Array.from({ length: 9 }, (_, i) => ev(`g${i}`, i, "Germany"))];
  const html = buildHtml(d, "", null);
  const na = html.match(/<!--near:na-->[\s\S]*?<!--\/near:na-->/)![0];
  const eu = html.match(/<!--near:eu-->[\s\S]*?<!--\/near:eu-->/)![0];
  assert.equal(count(na, /\/event\/u\d+"/g), 12);
  assert.equal(count(eu, /\/event\/g\d+"/g), 6);
});

test("pickEvents keeps twelve from North America and six from other regions", () => {
  const ev = (i: number, country: string) => ({ start_date: day(i), country, is_online: false });
  const picked = pickEvents([...Array.from({ length: 15 }, (_, i) => ev(i, "USA")), ...Array.from({ length: 9 }, (_, i) => ev(i, "France"))]);
  assert.equal(picked.filter((e) => e.country === "USA").length, 12);
  assert.equal(picked.filter((e) => e.country === "France").length, 6);
});

test("a series counts once per town, so Holy Nights events in different towns all stay", () => {
  const e = (title: string, city: string) => ({ title, city });
  const kept = oncePerSeries([e("Holy Nights: Candle Making", "New York"), e("Holy Nights: Singing", "New York"),
    e("Holy Nights: Christmas Eve", "Sebastopol"), e("The Oberufer Shepherds Play", "Santa Cruz"),
    e("The Oberufer Shepherds Play", "Santa Cruz"), e("The Oberufer Shepherds Play", "Fair Oaks")]);
  assert.deepEqual(kept.map((x) => x.title + " / " + x.city), ["Holy Nights: Candle Making / New York",
    "Holy Nights: Christmas Eve / Sebastopol", "The Oberufer Shepherds Play / Santa Cruz", "The Oberufer Shepherds Play / Fair Oaks"]);
});

test("news names its source and date; new places get a line about what they are (owner, 2026-12-17: less bare)", () => {
  const d = digest();
  d.news[0] = { ...d.news[0], source_name: "Das Goetheanum (weekly)", published_at: day(0) };
  d.listings[0] = { ...d.listings[0], description: "A Waldorf school with kindergarten and grades 1 to 8. More text here that runs on and on past the cut." };
  const html = buildHtml(d, "", null);
  assert.match(html, /Das Goetheanum &middot; Dec 12/);
  assert.match(html, /A Waldorf school with kindergarten and grades 1 to 8\./);
});

test("new places get their own section: a count, three named, a link to the directory", () => {
  const html = buildHtml(digest(), "", null);
  assert.match(html, /New in the directory<\/h3>/);
  assert.match(html, /12 new places joined the directory this week/);
  assert.equal(count(html, /\/listing\/l\d+"/g), 5);
});

test("in-person events carry their place in the title; online ones do not", () => {
  const html = buildHtml(digest(), "", null);
  assert.match(html, />Event 0 in Town<\/a>/);
  assert.match(html, />Online talk<\/a>/);
  // a title that already names the place is left alone
  const d = digest(); d.events[0].title = "Advent fair in Town";
  assert.match(buildHtml(d, "", null), />Advent fair in Town<\/a>/);
});

test("the week's thought lives in the personal note: no separate box, but its sources stay", () => {
  const html = buildHtml(digest(), "<!--note--><p>Dear Friends,</p><!--/note-->", null);
  assert.doesNotMatch(html, /A thought for the week/);
  const top = html.slice(0, html.indexOf("The season"));
  assert.match(top, /Motto of the Social Ethic/);
  assert.match(top, /href="https:\/\/www\.who\.int\//);
});

test("with no note, the thought shows as its own box", () => {
  const html = buildHtml(digest(), "", null);
  assert.match(html, /A thought for the week/);
  assert.match(html, /href="https:\/\/www\.who\.int\//);
});

test("the season is its own section, note or not, with this week's heading", () => {
  for (const note of ["", "<!--note--><p>Dear Friends,</p><!--/note-->"]) {
    const html = buildHtml(digest(), note, null);
    assert.match(html, /The season/);
    assert.match(html, /Second week of Advent/);
  }
});

test("every section heading stands out as a band", () => {
  const html = buildHtml(digest(), "", null);
  const heads = [...html.matchAll(/<h3 style="([^"]*)"/g)].map((m) => m[1]);
  assert.ok(heads.length >= 4);
  assert.ok(heads.every((st) => /background:/.test(st) && /font-size:28px/.test(st)));
});

test("highlighted events replace the theme box: up to three of the theme's events, no theme name", () => {
  const theme = { label: "Advent", title: "Advent", why: "Why it matters.", pickId: "event:e0", relatedIds: ["event:e1", "event:e2", "event:e3", "video:v0"] } as Theme;
  const html = buildHtml(digest(), "", theme);
  assert.doesNotMatch(html, /This week's theme/);
  assert.doesNotMatch(html, /Why it matters/);
  const box = html.match(/Highlighted events[\s\S]*?<!--\/highlights-->/)![0];
  assert.equal(count(box, /\/event\//g), 3);
  assert.doesNotMatch(box, /youtu\.be/);
  // the theme's video goes back to Worth watching
  assert.match(html, /youtu\.be\/v0/);
});

test("no highlighted events box when the theme has no events", () => {
  const theme = { label: "Video", title: "Video", why: "", pickId: "video:v0", relatedIds: [] } as Theme;
  assert.doesNotMatch(buildHtml(digest(), "", theme), /Highlighted events/);
});

test("the long share box and the repeated social line are gone; one short share line stays", () => {
  const html = buildHtml(digest(), "", null);
  assert.doesNotMatch(html, /Please help us spread the word/);
  assert.doesNotMatch(html, /for a new Reel or post most days/);
  assert.doesNotMatch(html, /This week across the anthroposophical world/);
  assert.match(html, /Forward this email/);
});

test("the personal note sits on top under its own label", () => {
  const html = buildHtml(digest(), "<!--note--><p>Dear Friends,</p><!--/note-->", null);
  assert.ok(html.indexOf("Personal note") < html.indexOf("Dear Friends"));
  assert.ok(html.indexOf("Dear Friends") < html.indexOf("The season"));
  assert.doesNotMatch(buildHtml(digest(), "", null), /Personal note/);
});

test("pictures show when there are any: large for highlights, small for other events, photos for new places", () => {
  const d = digest();
  d.events[0].image_url = "https://img.example/e0.jpg";
  d.events[5].image_url = "https://img.example/e5.jpg";
  d.events[2].image_url = "https://img.example/e2.jpg";   // first in its Near you list
  d.listings[0].photo_url = "https://img.example/l0.png#contain";
  d.listings[1].photo_url = "https://img.example/l1.jpg";
  const theme = { label: "X", title: "X", why: "", pickId: "event:e0", relatedIds: [] } as Theme;
  const html = buildHtml(d, "", theme);
  const box = html.match(/Highlighted events[\s\S]*?<!--\/highlights-->/)![0];
  assert.match(box, /<img[^>]+src="https:\/\/img\.example\/e0\.jpg"[^>]+width="100%"|<img[^>]+width="100%"[^>]+src="https:\/\/img\.example\/e0\.jpg"/);
  assert.match(html, /src="https:\/\/img\.example\/e5\.jpg"/);
  assert.match(html.match(/<!--near:uk-->[\s\S]*?<!--\/near:uk-->/)![0], /e2\.jpg/);
  // the #contain marker means a logo: shown whole, never cropped, and the marker never reaches the email
  assert.match(html, /src="https:\/\/img\.example\/l0\.png"[^>]*object-fit:contain/);
  assert.match(html, /src="https:\/\/img\.example\/l1\.jpg"[^>]*object-fit:cover/);
  assert.doesNotMatch(html, /#contain/);
  // no picture, no empty image tag
  // e2 shows twice: under Near you and in Around the world (each reader sees one of them)
  assert.equal(count(html, /<img /g), 6);
});

test("new places with a photo are named first", () => {
  const d = digest();
  d.listings[7].photo_url = "https://img.example/l7.jpg";
  const html = buildHtml(d, "", null);
  assert.match(html, /\/listing\/l7"/);
});

test("the Calendar of the Soul closes the issue, after the news and before the share line", () => {
  const html = buildHtml(digest(), "", null);
  const verse = html.indexOf("CALENDAR OF THE SOUL");
  assert.ok(verse > html.indexOf(">News</h3>"));
  assert.ok(verse < html.indexOf("Forward this email"));
});

test("news comes right after the personal note, featured stories first", () => {
  const d = digest();
  d.news[3].featured = true;
  const html = buildHtml(d, "<!--note--><p>Dear Friends,</p><!--/note-->", null);
  const news = html.indexOf(">News</h3>");
  assert.ok(news > html.indexOf("Dear Friends") && news < html.indexOf("The season"));
  assert.ok(html.indexOf("/article/n3") < html.indexOf("/article/n0"));
});

test("with a note (which tells the season's story), the season box is short and doesn't repeat it", () => {
  const withNote = buildHtml(digest(), "<!--note--><p>Dear Friends,</p><!--/note-->", null);
  assert.match(withNote, /Second week of Advent/);
  assert.doesNotMatch(withNote, /Advent spiral/);
  assert.match(buildHtml(digest(), "", null), /Advent spiral/);
});

test("near you shows up to six events outside North America (owner, 2026-12-17; five from 2026-12-10)", () => {
  const d = digest();
  d.events.push(...[1, 2, 3, 4, 5, 6, 7, 8].map((i) => ({ id: `de${i}`, title: `DE ${i}`, start_date: day(10 + i), timezone: "UTC", city: "Bonn",
    country: "Germany", is_online: false, created_at: day(-9), isNew: false })));
  const block = buildHtml(d, "", null).match(/<!--near:eu-->([\s\S]*?)<!--\/near:eu-->/)![1];
  assert.equal(count(block, /\/event\//g), 6);
});

test("the week's events are picked per region, so one busy country can't crowd out the rest", () => {
  const ev = (id: string, n: number, country: string | null, online = false) => ({ id, title: id, start_date: day(n), timezone: "UTC",
    country, is_online: online, created_at: day(-9), isNew: false });
  const all = [
    ...Array.from({ length: 20 }, (_, i) => ev(`hu${i}`, 0, "Hungary")),
    ...Array.from({ length: 10 }, (_, i) => ev(`us${i}`, 1 + i, "USA")),
    ...Array.from({ length: 6 }, (_, i) => ev(`on${i}`, 2, null, true)),
    ev("au0", 9, "Australia"),
  ];
  const picked = pickEvents(all);
  const n = (p: string) => picked.filter((e) => e.id.startsWith(p)).length;
  assert.deepEqual([n("hu"), n("us"), n("on"), n("au")], [6, 10, 4, 1]);   // North America keeps up to 12
  assert.ok(picked.every((e, i) => i === 0 || picked[i - 1].start_date <= e.start_date));
});

test("videos on the skip list never appear (owner, 2026-12-10: poor audio)", () => {
  const d = digest();
  d.videos[0] = { ...d.videos[0], video_id: "AzphIcyVqiM", url: "https://www.youtube.com/watch?v=AzphIcyVqiM" };
  const html = buildHtml(d, "", null);
  assert.doesNotMatch(html, /AzphIcyVqiM/);
  assert.equal(count(html, /href="https:\/\/youtu\.be\/v\d"/g), 6);
});

test("the same story published twice shows once", () => {
  const d = digest();
  d.news[0] = { id: "n0", title: "International Working Group for Clowns at the Goetheanum >>> Learning to fail: crossing thresholds" };
  d.news[1] = { id: "n1", title: "Clown working group at the Goetheanum: Learning to fail, crossing thresholds, soul work" };
  const html = buildHtml(d, "", null);
  assert.equal(count(html, /Goetheanum/g), 1);
  assert.equal(count(html, /\/article\/n\d"/g), 6);
});

test("nothing repeats from the last issues: events, places, news and videos already sent are dropped", () => {
  const lastWeek = buildHtml(digest(), "", null);
  const sent = sentBefore([lastWeek]);
  assert.ok(sent.has("event:e0") && sent.has("listing:l0") && sent.has("article:n0") && sent.has("video:v0"));
  const d = digest();
  d.events.push({ id: "fresh", title: "Fresh", start_date: day(3), timezone: "UTC", country: "USA", is_online: false, created_at: day(-1), isNew: true });
  d.videos.push({ ...d.videos[0], video_id: "vNEW", url: "https://youtu.be/vNEW", channel_slug: "cNEW" });
  const next = withoutSent(d, sent);
  assert.deepEqual(next.events.map((e) => e.id).filter((id) => sent.has(`event:${id}`)), []);
  assert.ok(next.events.some((e) => e.id === "fresh"));
  // the four sent last week are gone; the ones never shown, and the new one, stay
  assert.deepEqual(next.videos.map((v) => v.video_id), ["v6", "v7", "vNEW"]);
  assert.ok(next.news.every((n) => !sent.has(`article:${n.id}`)));
  assert.ok(next.listings.every((l) => !sent.has(`listing:${l.id}`)));
  // watch?v= links count too
  assert.ok(sentBefore(['<a href="https://www.youtube.com/watch?v=AzphIcyVqiM">x</a>']).has("video:AzphIcyVqiM"));
});

test("a weekly series doesn't come back with a new date", () => {
  const sent = sentBefore(['<a href="https://sophiacommons.org/event/old1" style="x">Children&#39;s Storytime in London</a>'
    + '<a href="https://sophiacommons.org/event/old2">Mani Webinar: Mani and Parzival</a>']);
  const ev = (id: string, title: string) => ({ id, title, start_date: day(1), timezone: "UTC", country: "UK", is_online: false, created_at: day(-1), isNew: false });
  const d = { ...digest(), events: [ev("new1", "Children's Storytime"), ev("new2", "Mani Webinar: Mani and the Grail"), ev("new3", "Advent Garden"), ev("new4", "Art")] };
  assert.deepEqual(withoutSent(d, sent).events.map((e) => e.id), ["new3", "new4"]);
});

test("Around the world lists its events soonest first, whatever their region (owner, 2026-12-31)", () => {
  const d = digest();
  // North America's next event is later than Europe's and the online one
  d.events = [
    { id: "na", title: "Book club", start_date: day(10), timezone: "UTC", city: "New York", country: "USA", is_online: false, created_at: day(-9), isNew: false },
    { id: "uk", title: "Genesis", start_date: day(12), timezone: "UTC", city: "London", country: "UK", is_online: false, created_at: day(-9), isNew: false },
    { id: "it", title: "Foundation Stone", start_date: day(1), timezone: "UTC", city: "Rovereto", country: "Italy", is_online: false, created_at: day(-9), isNew: false },
    { id: "on", title: "Prayer circle", start_date: day(1), timezone: "UTC", is_online: true, created_at: day(-9), isNew: false },
  ];
  const html = buildHtml(d, "", null);
  const world = html.slice(html.indexOf("Around the world"));
  const at = (t: string) => world.indexOf(t);
  assert.ok(at("Foundation Stone") < at("Book club") && at("Prayer circle") < at("Book club") && at("Book club") < at("Genesis"),
    "expected soonest first");
});

test("Near you lists are soonest first even when the events arrive out of order (owner, 2026-12-31)", () => {
  const d = digest();
  d.events = [
    { id: "a", title: "Later talk", start_date: day(9), timezone: "UTC", city: "Boston", country: "USA", is_online: false, created_at: day(-9), isNew: false },
    { id: "b", title: "Sooner talk", start_date: day(1), timezone: "UTC", city: "Denver", country: "USA", is_online: false, created_at: day(-9), isNew: false },
  ];
  const near = buildHtml(d, "", null).match(/<!--near:na-->[\s\S]*?<!--\/near:na-->/)![0];
  assert.ok(near.indexOf("Sooner talk") < near.indexOf("Later talk"));
});

test("a translated story names its original language and links the original article (owner, 2026-12-31)", () => {
  const d = digest();
  d.news = [
    { id: "n0", title: "Goetheanum opens its new stage", excerpt: "The stage opened.", tags: ["roundup", "de", "translated", "translated:de"],
      source_url: "https://dasgoetheanum.com/neue-buehne" },
    { id: "n1", title: "Older translated story", excerpt: "x", tags: ["roundup", "nl", "translated"], source_url: "https://example.nl/a?b=1&c=2" },
    { id: "n2", title: "English story", excerpt: "y", tags: ["roundup", "en"], source_url: "https://example.org/z" },
  ];
  const html = buildHtml(d, "", null);
  assert.match(html, /Translated from German\. <a href="https:\/\/dasgoetheanum\.com\/neue-buehne"[^>]*>Read the original article<\/a>/);
  assert.match(html, /Translated from Dutch\. <a href="https:\/\/example\.nl\/a\?b=1&amp;c=2"/);
  assert.equal(count(html, /Translated from/g), 2);
});
