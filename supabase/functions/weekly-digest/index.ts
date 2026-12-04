// ══════════════════════════════════════════
//  Sophia Commons - Weekly Digest Draft
//  POST /functions/v1/weekly-digest
//  Body: { preview?: boolean, replace?: boolean }  (replace rebuilds the waiting draft in place)
//  Auth: an admin's session token (the "Generate draft" button), or a server secret key
//        (the Thursday-night GitHub Action). Deploy with --no-verify-jwt; auth is checked here.
//
//  Builds an email-safe digest (new videos with short descriptions, upcoming events, new
//  listings, news) and saves it as a pending News item tagged weekly-digest. Nothing is
//  emailed until an admin approves it; send-newsletter does the sending.
// ══════════════════════════════════════════

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient, SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { englishOnly } from "./translate.ts";
import { soulVerseHtml } from "./soul_calendar.ts";
import { writeLetter } from "./letter.ts";
import { localDay } from "./local_day.ts";
import { chooseTheme, fallbackTheme } from "./theme.ts";
import { seasonOf } from "./seasons.ts";
import type { Season } from "./seasons.ts";
import type { Candidate, Theme } from "./theme.ts";
import { REGION_LABEL, regionOfCountry } from "../_shared/regions.ts";

const SITE = "https://sophiacommons.org";
const FROM_ADDRESS = "Sophia Commons <newsletter@sophiacommons.org>";
const REPLY_TO = "hello@sophiacommons.org";   // forwarded to the owner's inbox (Namecheap email forwarding)
const DAY = 86400000;

const corsHeaders = {
  "Access-Control-Allow-Origin": SITE,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

// Every server secret key Supabase injects (JSON by key name), plus the legacy service_role key.
function secretKeys(): string[] {
  const keys: string[] = [];
  try {
    const parsed = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    for (const v of Object.values(parsed)) if (typeof v === "string" && v) keys.push(v);
  } catch (_) { /* none */ }
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) keys.push(legacy);
  const cron = Deno.env.get("DIGEST_CRON_KEY");
  if (cron) keys.push(cron);
  return keys;
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function esc(s: unknown): string {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// A one or two sentence summary of a YouTube description: drop links, hashtags, timestamps
// and promo lines, then cut at a sentence or word boundary.
export function shortDescription(text: string | null, max = 180): string {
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
function longDate(d: Date) { return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`; }
function shortDate(iso: string) { const d = new Date(iso); return `${MONTHS[d.getUTCMonth()].slice(0, 3)} ${d.getUTCDate()}`; }

// Country of every approved listing, read 1,000 rows at a time (the API's page limit)
// deno-lint-ignore no-explicit-any
async function approvedCountries(sb: any): Promise<string[]> {
  const out: string[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from("directory_entries").select("country").eq("status", "approved")
      .order("id").range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []).map((r: { country: string | null }) => r.country ?? ""));
    if (!data || data.length < 1000) return out;
  }
}

async function gather(sb: SupabaseClient) {
  const now = new Date();
  const weekAgo = new Date(now.getTime() - 7 * DAY).toISOString();
  const threeWeeks = new Date(now.getTime() + 21 * DAY).toISOString();
  // Only events still to come when readers open it: the draft is built Thursday and sent Friday, so
  // nothing that starts within a day of the draft (owner, 2026-12-03: "only upcoming events").
  const from = new Date(now.getTime() + DAY).toISOString();

  const sixMonths = new Date(now.getTime() + 183 * DAY).toISOString();
  const [videos, channels, events, listings, news, places, added] = await Promise.all([
    sb.from("youtube_videos").select("video_id, channel_slug, title, url, thumbnail_url, published_at, description")
      .gte("published_at", weekAgo).order("published_at", { ascending: false }).limit(40),
    sb.from("youtube_channels").select("slug, name").eq("active", true),
    sb.from("events").select("id, title, start_date, timezone, location_name, city, country, is_online, featured, created_at, description")
      .in("status", ["upcoming", "ongoing"]).gte("start_date", from).lte("start_date", threeWeeks)
      .order("start_date", { ascending: true }).limit(40),
    sb.from("directory_entries").select("id, organization_name, category, city, country")
      .eq("status", "approved").gte("created_at", weekAgo).order("created_at", { ascending: false }).limit(12),
    sb.from("news").select("id, title, excerpt, tags, published_at")
      .eq("status", "published").gte("published_at", weekAgo).order("published_at", { ascending: false }).limit(10),
    approvedCountries(sb),
    // events added or approved this week, even when they are months away (owner plan, Phase C, 2026-11-02)
    sb.from("events").select("id, title, start_date, timezone, location_name, city, country, is_online, featured, created_at, description")
      .in("status", ["upcoming", "ongoing"]).gte("created_at", weekAgo).gte("start_date", from)
      .lte("start_date", sixMonths).order("start_date", { ascending: true }).limit(20),
  ]);
  for (const r of [videos, channels, events, listings, news, added]) if (r.error) throw new Error(r.error.message);

  const names: Record<string, string> = {};
  for (const c of channels.data ?? []) names[c.slug] = c.name;
  // one video per channel, so a channel that uploaded ten clips does not crowd out the others
  const seen = new Set<string>();
  const vids = (videos.data ?? []).filter((v) => names[v.channel_slug] && !seen.has(v.channel_slug) && seen.add(v.channel_slug)).slice(0, 8);
  // the same series (e.g. a weekly webinar) appears once, with its next date
  const evSeen = new Set<string>();
  const soon = events.data ?? [];
  const soonIds = new Set(soon.map((e) => e.id));
  const all = soon.concat((added.data ?? []).filter((e) => !soonIds.has(e.id)))
    .map((e) => ({ ...e, isNew: e.created_at >= weekAgo }));
  const evs = all.filter((e) => {
    const key = e.title.replace(/\s*[:(-].*$/, "").toLowerCase();
    if (evSeen.has(key)) return false;
    evSeen.add(key);
    return true;
  }).slice(0, 16)   // the soonest, plus this week's additions even when months away
    .sort((a, b) => a.start_date.localeCompare(b.start_date));   // every list in the email runs by date, soonest first
  return {
    weekOf: longDate(now),
    season: seasonOf(new Date(now.getTime() + DAY)),
    videos: vids.map((v) => ({ ...v, channel: names[v.channel_slug], summary: shortDescription(v.description) })),
    events: evs,
    listings: listings.data ?? [],
    news: (news.data ?? []).filter((n) => !(n.tags ?? []).includes("weekly-digest")).slice(0, 5),
    placeCount: places.length,
    countryCount: new Set(places.filter(Boolean)).size,
  };
}

type Digest = Awaited<ReturnType<typeof gather>>;

// Email-safe HTML: inline styles and absolute links, built only from tags the site's News view
// keeps (h3, p, div, span, a, strong, br; images just drop out there), so the same body reads well
// on the site and in the inbox. send-newsletter wraps it in the email frame (logo, footer).
// Same layout as before, touched up to the site's redesign (owner, 2026-11-27): its colors, Baar Zeitgeist
// headings (the email frame loads it; mail apps without web fonts fall back to Georgia), Nunito Sans text,
// softer date tiles and rounder corners.
const INK = "#1E1810", INK2 = "#5A4E42", MUTED_C = "#6F665B", GOLD = "#7F6116", GOLD_FILL = "#C9A035", RULE = "#ECE5D9";
const GOLD_LIGHT = "#FBF3DE", SURFACE = "#F7F3EC";
const HEAD = "'Baar Zeitgeist',Georgia,serif", TEXT = "'Nunito Sans',Arial,Helvetica,sans-serif";
const H3 = `style="font-family:${HEAD};font-size:22px;font-weight:normal;line-height:1.25;color:${INK};margin:34px 0 16px;padding-bottom:10px;border-bottom:1px solid ${RULE}"`;
const ITEM = `style="margin:0 0 18px"`;
const LINK = `style="color:${GOLD};font-weight:bold;text-decoration:none"`;
const MUTED = `style="color:${MUTED_C};font-size:13px"`;
const BODY = `style="font-size:14px;color:${INK2};margin-top:2px"`;
const EMAIL_EVENTS = 4;
const EMAIL_NEW_EVENTS = 5;   // events added this week that are not already in "Coming up"   // the next four; "See the full calendar" links to the rest (owner, 2026-10-24)
const CATEGORY_LABEL: Record<string, string> = {
  waldorf: "Waldorf education", biodynamic: "Biodynamic farming", camphill: "Camphill",
  christian_community: "The Christian Community", medicine: "Anthroposophic medicine",
  eurythmy: "Eurythmy", eldercare: "Eldercare", societies: "Anthroposophical society",
};

function plural(n: number, one: string, many: string) { return `${n} ${n === 1 ? one : many}`; }

function videoHtml(v: Digest["videos"][number]): string {
  // mqdefault is YouTube's 16:9 thumbnail; hqdefault is 4:3 with black bars top and bottom
  const src = (v.thumbnail_url || "").replace(/\/(hq|sd|)default\.jpg$/, "/mqdefault.jpg");
  const thumb = src
    ? `<a href="${esc(v.url)}"><img class="vthumb" src="${esc(src)}" width="160" height="90" align="left" alt="" style="display:block;float:left;width:160px;height:90px;object-fit:cover;border:0;border-radius:10px;margin:0 16px 0 0"></a>`
    : "";
  // the text keeps its own column beside the picture instead of wrapping under it
  return `<div ${ITEM}>${thumb}<div style="overflow:hidden"><a href="${esc(v.url)}" ${LINK}>${esc(v.title)}</a>`
    + `<div ${MUTED}>${esc(v.channel)} &middot; ${esc(shortDate(v.published_at))}</div>`
    + (v.summary ? `<div ${BODY}>${esc(v.summary)}</div>` : "") + `</div>`
    + `<div style="clear:both;font-size:0;line-height:0">&nbsp;</div></div>`;
}

function eventHtml(e: Digest["events"][number]): string {
  const { month, day } = localDay(e.start_date, e.timezone);
  const where = e.is_online ? "Online" : (e.location_name || [e.city, e.country].filter(Boolean).join(", "));
  return `<div ${ITEM}>`
    + `<span style="display:block;float:left;width:52px;margin-right:14px;padding:7px 0;text-align:center;border-radius:10px;background:${GOLD_LIGHT}">`
    + `<span style="display:block;font-size:11px;letter-spacing:.06em;color:${GOLD};font-weight:bold">${month}</span>`
    + `<span style="display:block;font-family:${HEAD};font-size:21px;line-height:1.1;color:${INK}">${day}</span></span>`
    + `<span style="display:block;overflow:hidden">`
    + `<a href="${SITE}/event/${esc(e.id)}" ${LINK}>${esc(e.title)}</a>`
    + (where ? `<br><span ${MUTED}>${esc(where)}</span>` : "")
    + `</span><span style="display:block;clear:both;font-size:0;line-height:0"></span></div>`;
}

function listingHtml(l: Digest["listings"][number]): string {
  const where = [l.city, l.country].filter(Boolean).join(", ");
  const meta = [CATEGORY_LABEL[l.category] ?? "", where].filter(Boolean).join(" \u00b7 ");
  return `<div style="margin:0 0 14px"><a href="${SITE}/listing/${esc(l.id)}" ${LINK}>${esc(l.organization_name)}</a>`
    + (meta ? `<br><span ${MUTED}>${esc(meta)}</span>` : "") + `</div>`;
}

// Every issue ends by saying what Sophia Commons is and asking readers to pass it on (owner, 2026-10-29)
function shareHtml(d: Digest): string {
  const places = d.placeCount >= 1000 ? `over ${(Math.floor(d.placeCount / 100) * 100).toLocaleString("en-US")}` : String(d.placeCount);
  const mail = `mailto:?subject=${encodeURIComponent("Sophia Commons: anthroposophy around the world")}`
    + `&body=${encodeURIComponent(`I thought you'd like this: a free directory of Waldorf schools, biodynamic farms, Camphill communities and other anthroposophical work around the world. ${SITE}`)}`;
  const fb = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(SITE)}`;
  return `<div style="margin:36px 0 0;padding:20px 22px;background:${SURFACE};border:1px solid ${RULE};border-radius:14px">`
    + `<p style="font-family:${HEAD};font-size:21px;margin:0 0 8px;color:${INK}">Please help us spread the word</p>`
    + `<p style="margin:0 0 10px;color:${INK2}">Sophia Commons is a free directory of anthroposophical life around the world: ${places} Waldorf schools, biodynamic farms, Camphill communities, clinics, study groups and more in ${d.countryCount} countries, along with events, videos and books. It's the largest online directory of anthroposophical resources, and we need your help to get the word out. If this email was useful, please forward it to a friend or share Sophia Commons with your school, farm or study group.</p>`
    + `<p style="margin:0;font-size:14px"><a href="${mail}" ${LINK}>Share by email</a> &nbsp;&middot;&nbsp; <a href="${fb}" ${LINK}>Share on Facebook</a></p>`
    + `</div>`;
}

// One "Near you" block per region; send-newsletter keeps only the reader's (owner, 2026-11-13)
const NEAR_EVENTS = 5;
function nearHtml(d: Digest): string {
  const by: Record<string, Digest["events"]> = {};
  for (const e of d.events) {
    const r = e.is_online ? null : regionOfCountry(e.country);
    if (r) (by[r] = by[r] || []).push(e);
  }
  // North America first: the primary audience (owner, 2026-12-03); the rest in REGION_LABEL's order
  const order = Object.keys(REGION_LABEL);
  return Object.keys(by).sort((a, b) => order.indexOf(a) - order.indexOf(b)).map((r) => `<!--near:${r}-->`
    + `<h3 ${H3}>Near you: ${esc(REGION_LABEL[r])}</h3>` + by[r].slice(0, NEAR_EVENTS).map(eventHtml).join("")
    + `<!--/near:${r}-->`).join("");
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
    ...d.videos.map((v): Candidate => ({ id: `video:${v.video_id}`, kind: "video", title: v.title, summary: v.summary, where: v.channel })),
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

// The seasonal opening: where we are in the year, with checked Steiner and festival text (seasons.ts)
export function seasonHtml(s: Season): string {
  return `<div style="margin:26px 0 0;padding:18px 22px;background:${SURFACE};border:1px solid ${RULE};border-radius:12px">`
    + `<p style="margin:0 0 2px;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:${GOLD};font-weight:bold">The season</p>`
    + `<p style="font-family:${HEAD};font-size:22px;line-height:1.25;margin:2px 0 4px;color:${INK}">${esc(s.name)}</p>`
    + `<p style="margin:0 0 10px;color:${MUTED_C};font-size:13px">We're in ${esc(s.moment)}.</p>`
    + `<p style="margin:0;color:${INK2};font-size:15px">${esc(s.text)}</p></div>`;
}

// Follow us, at the bottom of every issue (owner, 2026-12-03)
const INSTAGRAM = "https://www.instagram.com/sophiacommons7";
const X_URL = "https://x.com/SophiaCommons7";
export function socialHtml(): string {
  return `<p style="margin:22px 0 0;text-align:center;font-size:14px;color:${INK2}">Follow Sophia Commons on `
    + `<a href="${INSTAGRAM}" ${LINK}>Instagram</a> and <a href="${X_URL}" ${LINK}>X</a> for a new Reel or post most days.</p>`;
}

function newsHtml(n: Digest["news"][number]): string {
  return `<div ${ITEM}><a href="${SITE}/article/${esc(n.id)}" ${LINK}>${esc(n.title)}</a>`
    + (n.excerpt ? `<div ${BODY}>${esc(shortDescription(n.excerpt, 160))}</div>` : "") + `</div>`;
}

function themeHtml(theme: Theme | null, d: Digest, t: ReturnType<typeof themedItems>): string {
  if (!theme) return "";
  const html: Record<string, string> = {};
  for (const e of t.events) html[`event:${e.id}`] = eventHtml(e);
  for (const v of t.videos) html[`video:${v.video_id}`] = videoHtml(v);
  for (const l of t.listings) html[`listing:${l.id}`] = listingHtml(l);
  for (const n of t.news) html[`news:${n.id}`] = newsHtml(n);
  // events in date order, soonest first (owner, 2026-12-03), then any video, listing or news item
  const start: Record<string, string> = {};
  for (const e of t.events) start[`event:${e.id}`] = e.start_date;
  const ids = [theme.pickId, ...theme.relatedIds];
  const evIds = ids.filter((id) => start[id]).sort((a, b) => start[a].localeCompare(start[b]));
  const items = [...evIds, ...ids.filter((id) => !start[id])].map((id) => html[id] ?? "").join("");
  return `<div style="margin:26px 0 0;padding:18px 22px 6px;background:${GOLD_LIGHT};border-left:4px solid ${GOLD_FILL};border-radius:12px">`
    + `<p style="margin:0 0 2px;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:${GOLD};font-weight:bold">This week's theme</p>`
    + `<p style="font-family:${HEAD};font-size:22px;line-height:1.25;margin:2px 0 6px;color:${INK}">${esc(theme.label)}</p>`
    + (theme.why ? `<p style="margin:0 0 14px;color:${INK2};font-size:14px">${esc(theme.why)}</p>` : `<div style="height:10px"></div>`)
    + items + `</div>`;
}

export function buildHtml(d: Digest, note = "", theme: Theme | null = fallbackTheme(candidatesOf(d))): string {
  const t = themedItems(d, theme);
  const used = new Set<string>([...t.events.map((e) => e.id), ...t.videos.map((v) => v.video_id),
    ...t.listings.map((l) => l.id), ...t.news.map((n) => n.id)]);
  const rest = {
    events: d.events.filter((e) => !used.has(e.id)), videos: d.videos.filter((v) => !used.has(v.video_id)),
    listings: d.listings.filter((l) => !used.has(l.id)), news: d.news.filter((n) => !used.has(n.id)),
  };
  const parts = [
    d.videos.length ? plural(d.videos.length, "new video", "new videos") : "",
    d.events.length ? plural(d.events.length, "event coming up", "events coming up") : "",
    d.listings.length ? plural(d.listings.length, "new place in the directory", "new places in the directory") : "",
  ].filter(Boolean);
  let h = `<div style="font-family:${TEXT};font-size:15px;line-height:1.6;color:${INK}">` + note;
  h += `<p style="font-family:${HEAD};font-size:24px;line-height:1.25;margin:0 0 8px;color:${INK}">This week across the anthroposophical world</p>`;
  h += `<p style="margin:0;color:${INK2}">${parts.length ? `Here's what's new: ${parts.join(", ").replace(/, ([^,]*)$/, " and $1")}. Videos in other languages are marked; their titles and summaries are translated.` : "A quiet week."}</p>`;

  h += seasonHtml(d.season);
  h += themeHtml(theme, d, t);
  h += soulVerseHtml(new Date());
  h += nearHtml(d);
  if (rest.events.length) {
    h += `<h3 ${H3}>Coming up</h3>` + rest.events.slice(0, EMAIL_EVENTS).map(eventHtml).join("");
    h += `<p style="margin:4px 0 0;font-size:14px"><a href="${SITE}/events" ${LINK}>See the full calendar &rarr;</a></p>`;
    const shown = new Set(rest.events.slice(0, EMAIL_EVENTS).map((e) => e.id));
    const fresh = rest.events.filter((e) => e.isNew && !shown.has(e.id)).slice(0, EMAIL_NEW_EVENTS);
    if (fresh.length) h += `<h3 ${H3}>Newly added events</h3>` + fresh.map(eventHtml).join("");
  }
  if (rest.videos.length) h += `<h3 ${H3}>New videos</h3>` + rest.videos.map(videoHtml).join("");
  // News before New in the directory (owner, 2026-12-03)
  if (rest.news.length) h += `<h3 ${H3}>News</h3>` + rest.news.map(newsHtml).join("");
  if (rest.listings.length) {
    h += `<h3 ${H3}>New in the directory</h3>` + rest.listings.map(listingHtml).join("");
  }
  if (!d.videos.length && !d.events.length && !d.listings.length && !d.news.length) {
    h += `<p>Browse the <a href="${SITE}/directory" ${LINK}>directory</a> or the <a href="${SITE}/events" ${LINK}>calendar</a>.</p>`;
  }
  h += shareHtml(d);
  h += `<div style="margin:32px 0 4px;text-align:center"><a href="${SITE}" style="display:inline-block;background:${GOLD_FILL};color:${INK};font-weight:bold;font-size:15px;text-decoration:none;padding:13px 28px;border-radius:999px">Explore Sophia Commons</a></div>`;
  h += socialHtml();
  h += `</div>`;
  return h;
}

async function adminUserId(sb: SupabaseClient): Promise<string | null> {
  const { data } = await sb.auth.admin.listUsers({ perPage: 200 });
  const u = (data?.users ?? []).find((x) => x.app_metadata?.role === "admin");
  return u?.id ?? null;
}

async function notifyAdmins(title: string, counts: string) {
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) return;
  await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "Authorization": `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: FROM_ADDRESS, reply_to: REPLY_TO,
      to: [REPLY_TO],   // hello@ forwards to the owner; no personal address in this public repo (2026-11-30)
      subject: `Ready for your approval: ${title}`,
      html: `<p>This week's digest draft is ready (${esc(counts)}).</p>
<p>Open <a href="${SITE}">sophiacommons.org</a>, sign in, then Admin &gt; Weekly Digest to preview it.
Click <b>Approve &amp; email</b> to send it to subscribers, or Delete to skip this week.</p>`,
    }),
  }).catch(() => { /* a missed notice must not fail the draft */ });
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return jsonResponse({ error: "Missing authorization header" }, 401);

  const keys = secretKeys();
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, keys[0]);
  const isCron = keys.some((k) => timingSafeEqual(token, k));
  let callerId: string | null = null;
  if (!isCron) {
    const { data: { user }, error } = await sb.auth.getUser(token);
    if (error || !user) return jsonResponse({ error: "Invalid or expired token" }, 401);
    // Role only: an admin-looking email is not proof while sign-ups can be auto-confirmed.
    const ok = user.app_metadata?.role === "admin";
    if (!ok) return jsonResponse({ error: "Forbidden: admin access required" }, 403);
    callerId = user.id;
  }

  let preview = false, replace = false;
  try { const b = await req.json(); preview = !!b.preview; replace = !!b.replace; } catch (_) { /* empty body */ }

  try {
    const { digest: data, translated, reason } = await englishOnly(await gather(sb), Deno.env.get("ANTHROPIC_API_KEY"));
    // the personal "Dear Friends" note on top, written from this week's items (editable in Admin)
    const cands = candidatesOf(data);
    const theme = await chooseTheme(cands, Deno.env.get("ANTHROPIC_API_KEY"), fetch, data.season);
    const byId = new Map(cands.map((c) => [c.id, c]));
    const describe = (id: string) => { const c = byId.get(id)!; return [c.kind, c.title, c.date, c.where, c.summary].filter(Boolean).join(" | "); };
    const letter = await writeLetter({ ...data, events: data.events.map((e) => ({ ...e, start_date: dayLabel(e) })), theme: theme
      ? { label: theme.label, blurb: theme.why, items: [theme.pickId, ...theme.relatedIds].map(describe) } : undefined,
      season: data.season },
      Deno.env.get("ANTHROPIC_API_KEY"));
    const html = buildHtml(data, letter.html, theme);
    const counts = `${data.videos.length} videos, ${data.events.length} events, ${data.listings.length} new listings`
      + (translated ? "" : `; NOT translated to English (${reason})`)
      + (letter.html ? "" : `; no personal note (${letter.reason})`);
    // "Sophia Commons weekly: December 4, 2026: Second Week of Advent and the Last Mani Lecture" (send-newsletter's format)
    const title = `Sophia Commons weekly: ${data.weekOf}` + (theme?.title ? `: ${theme.title}` : `: ${data.season.name}`);
    if (preview) return jsonResponse({ title, html, counts, translated });

    // one draft per week: the Thursday-night run and a manual click do not stack up drafts
    const { data: existing } = await sb.from("news").select("id, title").eq("status", "pending")
      .contains("tags", ["weekly-digest"]).gte("created_at", new Date(Date.now() - 5 * DAY).toISOString()).limit(1);
    if (existing && existing.length && isCron && !replace) return jsonResponse({ message: "Draft already waiting", id: existing[0].id });
    const excerpt = theme?.why ? `${theme.label}. ${theme.why}`.slice(0, 400) : `This week: ${counts}.`;
    // { replace: true } rebuilds the waiting draft in place instead of adding a second one
    if (existing && existing.length && replace) {
      const { error } = await sb.from("news").update({ title, body: html, email_subject: title, excerpt, updated_at: new Date().toISOString() })
        .eq("id", existing[0].id).eq("status", "pending");
      if (error) throw new Error(error.message);
      return jsonResponse({ message: "Draft rebuilt", id: existing[0].id, title, counts });
    }

    const userId = callerId ?? await adminUserId(sb);
    if (!userId) return jsonResponse({ error: "No admin account found to own the draft" }, 500);
    const { data: row, error } = await sb.from("news").insert({
      title, body: html, email_subject: title,
      // shown on the Blog card and used for the social post (owner, 2026-11-18)
      excerpt,
      source_name: "Sophia Commons", tags: ["weekly-digest"], featured: false,
      user_id: userId, status: "pending", published_at: null,
    }).select("id").single();
    if (error) throw new Error(error.message);
    if (isCron) await notifyAdmins(title, counts);
    return jsonResponse({ message: "Draft created", id: row.id, title, counts });
  } catch (e) {
    return jsonResponse({ error: (e as Error).message }, 500);
  }
});
