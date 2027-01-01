// ══════════════════════════════════════════
//  The weekly digest's HTML: every section of the email body, built from the gathered week (Digest).
//  Kept free of Deno and network code so node --test and the local preview can run it.
// ══════════════════════════════════════════

import { soulVerseHtml } from "./soul_calendar.ts";
import { localDay } from "./local_day.ts";
import { fallbackTheme } from "./theme.ts";
import { thoughtOf } from "./thought.ts";
import type { Season } from "./seasons.ts";
import type { Candidate, Theme } from "./theme.ts";
import { REGION_LABEL, regionOfCountry } from "../_shared/regions.ts";

const SITE = "https://sophiacommons.org";

function esc(s: unknown): string {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export interface DigestEvent { id: string; title: string; start_date: string; timezone?: string | null; location_name?: string | null;
  city?: string | null; country?: string | null; is_online?: boolean | null; featured?: boolean | null; created_at: string;
  description?: string | null; image_url?: string | null; isNew: boolean }
export interface Digest {
  weekOf: string;
  season: Season;
  videos: { video_id: string; channel_slug: string; title: string; url: string; thumbnail_url?: string | null; published_at: string;
    description?: string | null; channel: string; summary: string }[];
  events: DigestEvent[];
  listings: { id: string; organization_name: string; category: string; city?: string | null; country?: string | null; photo_url?: string | null;
    description?: string | null }[];
  news: { id: string; title: string; excerpt?: string | null; tags?: string[] | null; published_at?: string | null; featured?: boolean | null;
    source_name?: string | null; source_url?: string | null }[];
  placeCount: number;
  countryCount: number;
}

// A one or two sentence summary of a YouTube description: drop links, hashtags, timestamps
// and promo lines, then cut at a sentence or word boundary.
export function shortDescription(text: string | null | undefined, max = 180): string {
  if (!text) return "";
  const PROMO = /(subscribe|abonnier|follow us|instagram|facebook|patreon|paypal|donat|spende|unterst(ü|ue)tzen sie|(ü|ue)berweisung|anmeldung|weitere info|more info|register|tickets|sign up|newsletter)/i;
  const lines = text.split(/\n+/).map((l) => l.trim()).filter((l) =>
    l && !/^(https?:\/\/|www\.|#|\d{1,2}:\d{2})/i.test(l)
  );
  // no emoji in the email (owner style)
  const joined = lines.join(" ").replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, "").replace(/https?:\/\/\S+/g, "").replace(/#\w+/g, "")
    .replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g, "").replace(/\s+/g, " ").trim();
  // drop promo sentences and dangling "More:" style endings
  const sentences = (joined.match(/[^.!?]+[.!?]*/g) ?? []).map((x) => x.trim())
    .filter((x) => x && !PROMO.test(x) && !/:\s*$/.test(x));
  const s = sentences.join(" ");
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const stop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! "));
  if (stop > max * 0.5) return cut.slice(0, stop + 1);
  return cut.slice(0, cut.lastIndexOf(" ")).replace(/[,;:\-]$/, "") + "...";
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export function longDate(d: Date) { return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`; }
function shortDate(iso: string) { const d = new Date(iso); return `${MONTHS[d.getUTCMonth()].slice(0, 3)} ${d.getUTCDate()}`; }

// Email-safe HTML: inline styles and absolute links, built only from tags the site's News view
// keeps (h3, p, div, span, a, strong, br; images just drop out there), so the same body reads well
// on the site and in the inbox. send-newsletter wraps it in the email frame (logo, footer).
// Colors and fonts follow the site's redesign (owner, 2026-11-27).
// Larger print and a shorter issue (owner, 2026-12-10: older readers found the text too small and the
// email too long): main text 18px, nothing under 14px, about six short sections.
const INK = "#1E1810", INK2 = "#4A4036", MUTED_C = "#5F574D", GOLD = "#7F6116", GOLD_FILL = "#C9A035", RULE = "#ECE5D9";
const GOLD_LIGHT = "#FBF3DE", SURFACE = "#F7F3EC";
const HEAD = "'Baar Zeitgeist',Georgia,serif", TEXT = "'Nunito Sans',Arial,Helvetica,sans-serif";
// Every section opens with a tinted band so it stands out when scrolling (owner, 2026-12-10: "each section should be prominent")
const H3 = `style="font-family:${HEAD};font-size:28px;font-weight:normal;line-height:1.2;color:${INK};margin:40px 0 18px;padding:14px 18px;background:${GOLD_LIGHT};border-radius:10px"`;
const H4 = `style="margin:0 0 12px;font-size:17px;letter-spacing:.06em;text-transform:uppercase;color:${GOLD};font-weight:bold"`;
const LABEL = `style="margin:0 0 4px;font-size:16px;letter-spacing:.08em;text-transform:uppercase;color:${GOLD};font-weight:bold"`;
const ITEM = `style="margin:0 0 22px"`;
const LINK = `style="color:${GOLD};font-weight:bold;text-decoration:none"`;
const MUTED = `style="color:${MUTED_C};font-size:18px"`;
const BODY = `style="font-size:19px;color:${INK2};margin-top:4px"`;
// owner, 2026-12-17: 6 videos, and more events and news (the issue looked bare)
const NEAR_EVENTS = 6;     // events near the reader (send-newsletter keeps only the reader's region); 5 until 2026-12-17
const NEAR_EVENTS_NA = 12;  // North America, the main audience, gets more (owner, 2026-12-18)
const nearCap = (region: string): number => region === "na" ? NEAR_EVENTS_NA : NEAR_EVENTS;
const EMAIL_VIDEOS = 6;    // one per channel; 4 until 2026-12-17
const EMAIL_NEWS = 6;   // 5 until 2026-12-17
// Light cards around news and videos, so the issue doesn't read as a bare list (owner, 2026-12-17)
const CARD = `style="margin:0 0 14px;padding:14px 16px;background:${SURFACE};border:1px solid ${RULE};border-radius:12px"`;
const NAMED_PLACES = 5;      // new listings named in the one-line "joined the directory" note
const HIGHLIGHTS = 3;     // highlighted events, from the week's theme

// One copy of each story: two titles sharing most of their longer words are the same story
// (importers sometimes publish one story twice, e.g. the Goetheanum clown group, 2026-12-05).
const words = (t: string) => new Set((t.toLowerCase().match(/[a-z\u00c0-\u024f]{4,}/g) ?? []).map((w) => w.replace(/s$/, "")));
export function distinctStories<N extends { title: string }>(news: N[]): N[] {
  const kept: { n: N; w: Set<string> }[] = [];
  for (const n of news) {
    const w = words(n.title);
    const dup = kept.some((k) => { const shared = [...w].filter((x) => k.w.has(x)).length;
      return shared >= 3 && shared / Math.min(w.size, k.w.size) >= 0.6; });
    if (!dup) kept.push({ n, w });
  }
  return kept.map((k) => k.n);
}

// No overlaps week to week (owner, 2026-12-10): everything linked in the last issues, as
// "event:<id>", "listing:<id>", "article:<id>", "video:<youtube id>".
export function sentBefore(bodies: string[]): Set<string> {
  const sent = new Set<string>();
  for (const b of bodies) {
    for (const m of b.matchAll(/\/(event|listing|article)\/([\w-]+)/g)) sent.add(`${m[1]}:${m[2]}`);
    for (const m of b.matchAll(/(?:youtu\.be\/|youtube\.com\/watch\?v=)([\w-]+)/g)) sent.add(`video:${m[1]}`);
    // event titles too, so a weekly series with a new date and id doesn't come back
    for (const m of b.matchAll(/\/event\/[\w-]+"[^>]*>([^<]+)<\/a>/g)) sent.add(`title:${unescapeHtml(m[1]).toLowerCase().trim()}`);
  }
  return sent;
}

const unescapeHtml = (s: string) => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
// the series part of a title: "Mani Webinar: Mani and the Grail" -> "mani webinar" (same key gather() uses)
const seriesKey = (title: string) => title.replace(/\s*[:(-].*$/, "").toLowerCase().trim();
function sentSeries(title: string, sent: Set<string>): boolean {
  const key = seriesKey(title);
  if (key.length < 8) return false;   // too short to tell a series from a coincidence
  for (const s of sent) if (s.startsWith("title:") && s.slice(6).startsWith(key)) return true;
  return false;
}

export function withoutSent<D extends Pick<Digest, "events" | "videos" | "news" | "listings">>(d: D, sent: Set<string>): D {
  return {
    ...d,
    events: d.events.filter((e) => !sent.has(`event:${e.id}`) && !sentSeries(e.title, sent)),
    videos: d.videos.filter((v) => !sent.has(`video:${v.video_id}`)),
    news: d.news.filter((n) => !sent.has(`article:${n.id}`)),
    listings: d.listings.filter((l) => !sent.has(`listing:${l.id}`)),
  };
}

// Videos kept out of the newsletter (they stay on the site). Add a YouTube id with the reason.
export const SKIP_VIDEOS = new Set<string>([
  "AzphIcyVqiM",   // Christmas Eve 1890 (Wisdom Temple of Thalira): poor audio (owner, 2026-12-10)
  "MfdrL-GYiTc",   // Monetization of Sexuality, Bulgarian astrology (18+): taken out by the owner, 2026-12-18
]);

function videoHtml(v: Digest["videos"][number]): string {
  // mqdefault is YouTube's 16:9 thumbnail; hqdefault is 4:3 with black bars top and bottom
  const src = (v.thumbnail_url || "").replace(/\/(hq|sd|)default\.jpg$/, "/mqdefault.jpg");
  const thumb = src
    ? `<a href="${esc(v.url)}"><img class="vthumb" src="${esc(src)}" width="176" height="99" align="left" alt="" style="display:block;float:left;width:176px;height:99px;object-fit:cover;border:0;border-radius:10px;margin:0 16px 0 0"></a>`
    : "";
  // the text keeps its own column beside the picture instead of wrapping under it
  return `<div ${CARD}>${thumb}<div style="overflow:hidden"><a href="${esc(v.url)}" ${LINK}>${esc(v.title)}</a>`
    + `<div ${MUTED}>${esc(v.channel)} &middot; ${esc(shortDate(v.published_at))}</div>`
    + (v.summary ? `<div ${BODY}>${esc(shortDescription(v.summary, 120))}</div>` : "") + `</div>`
    + `<div style="clear:both;font-size:0;line-height:0">&nbsp;</div></div>`;
}

// The week's events, picked per region (owner, 2026-12-10: "a couple more events"; the soonest 16
// worldwide were often all from one busy country). Up to six from each region (twelve from North America), four online, soonest first.
const ONLINE = 4;

// A series (a weekly webinar, "Holy Nights: ..." evenings) appears once per town, with its next date.
// The town is part of the key, so the same festival held in several towns still shows each one.
export function oncePerSeries<E extends { title: string; city?: string | null }>(events: E[]): E[] {
  const seen = new Set<string>();
  return events.filter((e) => {
    const key = e.title.replace(/\s*[:(-].*$/, "").toLowerCase() + "|" + (e.city ?? "").toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
export function pickEvents<E extends { start_date: string; is_online?: boolean | null; country?: string | null }>(all: E[]): E[] {
  const taken: Record<string, number> = {};
  return [...all].sort((a, b) => a.start_date.localeCompare(b.start_date)).filter((e) => {
    const key = e.is_online ? "online" : (regionOfCountry(e.country) ?? "other");
    const cap = key === "online" ? ONLINE : nearCap(key);
    taken[key] = (taken[key] ?? 0) + 1;
    return taken[key] <= cap;
  });
}

// In-person events name their place in the title, "Candlelight Sound Bath in Boulder" (owner, 2026-12-10);
// online events and titles that already name it stay as they are.
export function titleWithPlace(e: Digest["events"][number]): string {
  if (e.is_online) return e.title;
  const place = e.city ? `in ${e.city}` : e.location_name ? `at ${e.location_name}` : e.country ? `in ${e.country}` : "";
  const bare = place.replace(/^(in|at) /, "");
  return !place || e.title.toLowerCase().includes(bare.toLowerCase()) ? e.title : `${e.title} ${place}`;
}

// A picture when there is one (owner, 2026-12-10). photo_url "...#contain" marks a logo: shown whole.
function picture(url: string | null | undefined, w: number, h: number, extra: string): string {
  if (!url || !/^https:\/\//.test(url)) return "";
  const logo = /#contain$/.test(url);
  const src = url.replace(/#contain$/, "");
  return `<img src="${esc(src)}" width="${w}" height="${h}" alt="" style="display:block;width:${w}px;height:${h}px;`
    + `object-fit:${logo ? "contain" : "cover"};background:${logo ? "#FFFFFF" : GOLD_LIGHT};border:0;border-radius:10px;${extra}">`;
}

// Highlighted events lead with a large picture
function bigEventHtml(e: Digest["events"][number]): string {
  const img = e.image_url && /^https:\/\//.test(e.image_url)
    ? `<a href="${SITE}/event/${esc(e.id)}"><img src="${esc(e.image_url)}" width="100%" alt="" style="display:block;width:100%;max-width:520px;height:auto;max-height:300px;object-fit:cover;border:0;border-radius:10px;margin:0 0 14px"></a>`
    : "";
  return img + eventHtml(e, false);
}

function eventHtml(e: Digest["events"][number], thumb = true): string {
  const { month, day } = localDay(e.start_date, e.timezone);
  // the line under the title adds what the title doesn't already say: the venue, else the country
  const title = titleWithPlace(e);
  const has = (x?: string | null) => !!x && title.toLowerCase().includes(x.toLowerCase());
  const where = e.is_online ? "Online"
    : !has(e.location_name) && e.location_name ? e.location_name
    : !has(e.country) && e.country ? [has(e.city) ? "" : e.city, e.country].filter(Boolean).join(", ") : "";
  return `<div ${ITEM}>`
    + `<span style="display:block;float:left;width:64px;margin-right:16px;padding:8px 0;text-align:center;border-radius:10px;background:${GOLD_LIGHT}">`
    + `<span style="display:block;font-size:16px;letter-spacing:.06em;color:${GOLD};font-weight:bold">${month}</span>`
    + `<span style="display:block;font-family:${HEAD};font-size:26px;line-height:1.1;color:${INK}">${day}</span></span>`
    + (thumb ? picture(e.image_url, 84, 84, "float:right;margin:0 0 0 12px") : "")
    + `<span style="display:block;overflow:hidden">`
    + `<a href="${SITE}/event/${esc(e.id)}" ${LINK}>${esc(title)}</a>`
    + (where ? `<br><span ${MUTED}>${esc(where)}</span>` : "")
    + `</span><span style="display:block;clear:both;font-size:0;line-height:0"></span></div>`;
}

function listingHtml(l: Digest["listings"][number]): string {
  const where = [l.city, l.country].filter(Boolean).join(", ");
  return `<div ${ITEM}>` + picture(l.photo_url, 72, 72, "float:left;margin:0 14px 0 0")
    + `<div style="overflow:hidden"><a href="${SITE}/listing/${esc(l.id)}" ${LINK}>${esc(l.organization_name)}</a>`
    + (where ? `<br><span ${MUTED}>${esc(where)}</span>` : "")
    + (l.description ? `<div ${BODY}>${esc(shortDescription(l.description, 110))}</div>` : "") + `</div><div style="clear:both;font-size:0;line-height:0"></div></div>`;
}

// A story news_review.py translated: its original language, from the tag 'translated:<code>' (older stories:
// 'translated' plus the two-letter code). "" for stories written in English.
export function translatedFrom(tags: string[] | null | undefined): string {
  const t = tags ?? [];
  const code = t.map((x) => /^translated:([a-z]{2})$/.exec(x)?.[1]).find(Boolean)
    ?? (t.includes("translated") ? t.find((x) => /^[a-z]{2}$/.test(x) && x !== "en") : undefined);
  if (!code) return "";
  try { return new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? code.toUpperCase(); } catch { return code.toUpperCase(); }
}

// Each story names where it comes from and when, "Das Goetheanum · Dec 17" (owner, 2026-12-17), and a translated
// one its original language with a link to the original article (owner, 2026-12-31)
function newsHtml(n: Digest["news"][number]): string {
  const source = (n.source_name || "").replace(/\s*\(.*\)\s*$/, "").trim();
  const meta = [source, n.published_at ? shortDate(n.published_at) : ""].filter(Boolean).map(esc).join(" &middot; ");
  return `<div ${CARD}><a href="${SITE}/article/${esc(n.id)}" ${LINK}>${esc(n.title)}</a>`
    + (meta ? `<div ${MUTED}>${meta}</div>` : "")
    + (n.excerpt ? `<div ${BODY}>${esc(shortDescription(n.excerpt, 160))}</div>` : "") + translatedHtml(n) + `</div>`;
}

function translatedHtml(n: Digest["news"][number]): string {
  const lang = translatedFrom(n.tags);
  if (!lang) return "";
  const link = /^https?:\/\//.test(n.source_url ?? "") ? ` <a href="${esc(n.source_url!)}" ${LINK}>Read the original article</a>` : "";
  return `<div ${MUTED}>Translated from ${esc(lang)}.${link}</div>`;
}

// One line asking readers to pass it on (owner, 2026-10-29; shortened 2026-12-10)
function shareHtml(): string {
  const mail = `mailto:?subject=${encodeURIComponent("Sophia Commons: anthroposophy around the world")}`
    + `&body=${encodeURIComponent(`I thought you'd like this: a free directory of Waldorf schools, biodynamic farms, Camphill communities and other anthroposophical work around the world. ${SITE}`)}`;
  return `<p style="margin:34px 0 0;padding:16px 20px;background:${SURFACE};border-radius:12px;text-align:center;font-size:19px;color:${INK2}">`
    + `Enjoyed this? <a href="${mail}" ${LINK}>Forward this email</a> to a friend, your school or your study group.</p>`;
}

// "Coming up" (owner, 2026-12-10: the newsletter is a snapshot of the whole world's week). First up to five
// events near the reader: one block per region, and send-newsletter keeps only the reader's
// (owner, 2026-11-13). Then "Around the world": the next event from every region and the next online
// one. A region's item there is wrapped as "away", so its own readers, who see that region above,
// don't get it twice (forReader in _shared/regions.ts).
function comingUpHtml(events: Digest["events"]): string {
  if (!events.length) return "";
  const by: Record<string, Digest["events"]> = {};
  // every list in Coming up is soonest first, whatever order the events arrive in (owner, 2026-12-31)
  const sorted = [...events].sort((a, b) => a.start_date.localeCompare(b.start_date));
  for (const e of sorted) {
    const r = e.is_online ? null : regionOfCountry(e.country);
    if (r) (by[r] = by[r] || []).push(e);
  }
  // North America first: the primary audience (owner, 2026-12-03); the rest in REGION_LABEL's order
  const order = Object.keys(REGION_LABEL);
  const regions = Object.keys(by).sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const blocks = regions.map((r) => `<!--near:${r}--><p ${H4}>Near you: ${esc(REGION_LABEL[r])}</p>`
    + by[r].slice(0, nearCap(r)).map((e) => eventHtml(e)).join("") + `<!--/near:${r}-->`).join("");
  const online = sorted.find((e) => e.is_online);
  // soonest first, whatever the region (owner, 2026-12-31: Jan 11 and Jan 13 were listed above Jan 2)
  const picks = [...regions.map((r) => ({ e: by[r][0], r })), ...(online ? [{ e: online, r: "" }] : [])]
    .sort((a, b) => a.e.start_date.localeCompare(b.e.start_date));
  const world = picks.map(({ e, r }) => r ? `<!--away:${r}-->${eventHtml(e)}<!--/away:${r}-->` : eventHtml(e)).join("");
  return `<h3 ${H3}>Coming up</h3>` + blocks
    + (world ? `<p ${H4}>Around the world</p>` + world : "")
    + `<p style="margin:4px 0 0;font-size:19px"><a href="${SITE}/events" ${LINK}>See the full calendar &rarr;</a></p>`;
}

// "New in the directory": its own section (owner, 2026-12-10), the count and three of them by name
function newPlacesHtml(listings: Digest["listings"]): string {
  if (!listings.length) return "";
  const lead = listings.length === 1 ? "1 new place joined the directory this week." : `${listings.length} new places joined the directory this week.`;
  return `<h3 ${H3}>New in the directory</h3><p style="margin:0 0 18px">${lead}</p>`
    // places with a photo first, then the newest
    + [...listings.filter((l) => l.photo_url), ...listings.filter((l) => !l.photo_url)].slice(0, NAMED_PLACES).map((l) => listingHtml(l)).join("")
    + `<p style="margin:4px 0 0;font-size:19px"><a href="${SITE}/directory" ${LINK}>Browse the directory &rarr;</a></p>`;
}

// Under the personal note: where its quote and statistic come from
function thoughtSources(day: Date): string {
  const t = thoughtOf(day);
  return `<p style="margin:-12px 0 28px;font-size:17px;color:${MUTED_C}">Quote: ${esc(t.quoteSource)}. `
    + `Statistic: <a href="${esc(t.statUrl)}" style="color:${MUTED_C};text-decoration:underline">${esc(t.statSource)}</a>.</p>`;
}

// A Steiner quote beside a statistic on the same theme, both checked by hand (thought.ts)
function thoughtHtml(day: Date): string {
  const t = thoughtOf(day);
  return `<div style="margin:30px 0 0;padding:22px 22px 20px;background:${SURFACE};border:1px solid ${RULE};border-radius:12px">`
    + `<p ${LABEL}>A thought for the week: ${esc(t.theme)}</p>`
    + `<p style="font-family:Lora,Georgia,serif;font-size:22px;line-height:1.55;margin:10px 0 6px;color:${INK}">"${esc(t.quote)}"</p>`
    + `<p style="margin:0 0 16px;font-size:17px;color:${MUTED_C}">${esc(t.quoteSource)}</p>`
    + `<p style="margin:0 0 8px;color:${INK}"><strong>${esc(t.stat)}</strong> ${esc(t.bridge)}</p>`
    + `<p style="margin:0;font-size:17px;color:${MUTED_C}">Source: <a href="${esc(t.statUrl)}" style="color:${MUTED_C};text-decoration:underline">${esc(t.statSource)}</a></p></div>`;
}

// The event's own calendar day as "Nov 18", so Claude never reads a UTC date that is a day off
export function dayLabel(e: { start_date: string; timezone?: string | null }): string {
  const { month, day } = localDay(e.start_date, e.timezone);
  return `${month.charAt(0)}${month.slice(1).toLowerCase()} ${day}`;
}

// Everything this week that could be the theme (owner, 2026-11-17: the most influential item leads)
export function candidatesOf(d: Digest): Candidate[] {
  return [
    ...d.events.map((e): Candidate => ({ id: `event:${e.id}`, kind: "event", title: e.title, date: dayLabel(e),
      where: e.is_online ? "online" : (e.location_name || [e.city, e.country].filter(Boolean).join(", ")), featured: !!e.featured,
      // e.g. "Closing presentation of the series", so the issue can say it is the last one
      summary: shortDescription(e.description, 220) || undefined })),
    ...d.news.map((n): Candidate => ({ id: `news:${n.id}`, kind: "news", title: n.title, summary: shortDescription(n.excerpt, 200) })),
    ...d.videos.filter((v) => !SKIP_VIDEOS.has(v.video_id)).map((v): Candidate => ({ id: `video:${v.video_id}`, kind: "video", title: v.title, summary: v.summary, where: v.channel })),
    ...d.listings.map((l): Candidate => ({ id: `listing:${l.id}`, kind: "listing", title: l.organization_name,
      where: [l.city, l.country].filter(Boolean).join(", ") })),
  ];
}

// The theme's pick and related items, in that order; shown in the theme box and left out of the
// general sections below, so nothing appears twice.
export function themedItems(d: Digest, theme: Theme | null) {
  const ids = theme ? [theme.pickId, ...theme.relatedIds] : [];
  const has = (kind: string, id: string) => ids.includes(`${kind}:${id}`);
  const order = (kind: string, id: string) => ids.indexOf(`${kind}:${id}`);
  const by = <T,>(kind: string, key: (x: T) => string) => (a: T, b: T) => order(kind, key(a)) - order(kind, key(b));
  return {
    events: d.events.filter((e) => has("event", e.id)).sort(by("event", (e: Digest["events"][number]) => e.id)),
    videos: d.videos.filter((v) => has("video", v.video_id)).sort(by("video", (v: Digest["videos"][number]) => v.video_id)),
    listings: d.listings.filter((l) => has("listing", l.id)).sort(by("listing", (l: Digest["listings"][number]) => l.id)),
    news: d.news.filter((n) => has("news", n.id)).sort(by("news", (n: Digest["news"][number]) => n.id)),
  };
}


// The season, as its own section in every issue (owner, 2026-12-10: "something about Second Advent"):
// this week's heading and line, then the checked Steiner and festival text (seasons.ts)
export function seasonHtml(s: Season, short = false): string {
  return `<div style="margin:30px 0 0;padding:20px 22px;background:${SURFACE};border:1px solid ${RULE};border-radius:12px">`
    + `<p ${LABEL}>The season</p>`
    + `<p style="font-family:${HEAD};font-size:28px;line-height:1.2;margin:2px 0 6px;color:${INK}">${esc(s.headline ?? s.name)}</p>`
    + (s.focus ? `<p style="margin:0 0 10px;font-family:Lora,Georgia,serif;font-size:22px;font-style:italic;color:${GOLD}">${esc(s.focus)}</p>` : "")
    + `<p style="margin:0${short ? "" : " 0 10px"};color:${MUTED_C};font-size:18px">We're in ${esc(s.moment)}.</p>`
    // the personal note tells the season's story, so the box doesn't repeat it (owner, 2026-12-10)
    + (short ? "" : `<p style="margin:0;color:${INK2}">${esc(s.text)}</p>`) + `</div>`;
}

// "Highlighted events" in place of the theme box (owner, 2026-12-10): the theme's events, soonest
// first, up to three. The theme still picks them and the note still names the main one; its videos,
// news and places go back to their own sections.
function highlightsHtml(events: Digest["events"]): string {
  if (!events.length) return "";
  return `<div style="margin:30px 0 0;padding:20px 22px 8px;background:${GOLD_LIGHT};border:1px solid #F0E2BC;border-radius:12px">`
    + `<p style="font-family:${HEAD};font-size:26px;line-height:1.25;margin:0 0 16px;color:${INK}">Highlighted events</p>`
    + events.map((e) => bigEventHtml(e)).join("") + `</div><!--/highlights-->`;
}

export function buildHtml(d: Digest, note = "", theme: Theme | null = fallbackTheme(candidatesOf(d))): string {
  const ids = theme ? [theme.pickId, ...theme.relatedIds] : [];
  const highlights = d.events.filter((e) => ids.includes(`event:${e.id}`))
    .sort((a, b) => a.start_date.localeCompare(b.start_date)).slice(0, HIGHLIGHTS);
  const used = new Set(highlights.map((e) => e.id));
  const rest = { events: d.events.filter((e) => !used.has(e.id)), videos: d.videos.filter((v) => !SKIP_VIDEOS.has(v.video_id)), listings: d.listings, news: d.news };
  // the personal note on top, under its own small label (owner, 2026-12-10: "the top is a personal note"; label "Personal note")
  let h = `<div style="font-family:${TEXT};font-size:20px;line-height:1.65;color:${INK}">`
    + (note ? `<p ${LABEL}>Personal note</p>` + note + thoughtSources(new Date()) : "");
  // high-impact news right under the note (owner, 2026-12-10): featured stories first, then the newest
  const news = distinctStories([...rest.news.filter((n) => n.featured), ...rest.news.filter((n) => !n.featured)]).slice(0, EMAIL_NEWS);
  if (news.length) h += `<h3 ${H3}>News</h3>` + news.map((n) => newsHtml(n)).join("");
  h += seasonHtml(d.season, !!note);
  if (!note) h += thoughtHtml(new Date());   // with a note, the thought is part of it (owner, 2026-12-10)
  h += highlightsHtml(highlights);
  h += comingUpHtml(rest.events);
  if (rest.videos.length) h += `<h3 ${H3}>Worth watching</h3>` + rest.videos.slice(0, EMAIL_VIDEOS).map(videoHtml).join("");
  h += newPlacesHtml(rest.listings);
  if (!d.videos.length && !d.events.length && !d.listings.length && !d.news.length) {
    h += `<p>Browse the <a href="${SITE}/directory" ${LINK}>directory</a> or the <a href="${SITE}/events" ${LINK}>calendar</a>.</p>`;
  }
  h += soulVerseHtml(new Date());   // at the bottom (owner, 2026-12-10)
  h += shareHtml();
  h += `<div style="margin:30px 0 4px;text-align:center"><a href="${SITE}" style="display:inline-block;background:${GOLD_FILL};color:${INK};font-weight:bold;font-size:20px;text-decoration:none;padding:16px 32px;border-radius:999px">Explore Sophia Commons</a></div>`;
  h += `</div>`;
  return h;
}
