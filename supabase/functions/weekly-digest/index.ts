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
import { writeLetter } from "./letter.ts";
import { thoughtOf } from "./thought.ts";
import { chooseTheme } from "./theme.ts";
import { seasonOf } from "./seasons.ts";
import { buildHtml, candidatesOf, dayLabel, longDate, oncePerSeries, pickEvents, sentBefore, shortDescription, SKIP_VIDEOS, withoutSent } from "./render.ts";
import type { Digest } from "./render.ts";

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

async function gather(sb: SupabaseClient): Promise<Digest> {
  const now = new Date();
  const weekAgo = new Date(now.getTime() - 7 * DAY).toISOString();
  const threeWeeks = new Date(now.getTime() + 21 * DAY).toISOString();
  // Only events still to come when readers open it: the draft is built Thursday and sent Friday, so
  // nothing that starts within a day of the draft (owner, 2026-12-03: "only upcoming events").
  const from = new Date(now.getTime() + DAY).toISOString();

  const sixMonths = new Date(now.getTime() + 183 * DAY).toISOString();
  const monthAgo = new Date(now.getTime() - 30 * DAY).toISOString();
  const [videos, channels, events, listings, news, places, added, past] = await Promise.all([
    sb.from("youtube_videos").select("video_id, channel_slug, title, url, thumbnail_url, published_at, description")
      .gte("published_at", weekAgo).order("published_at", { ascending: false }).limit(40),
    sb.from("youtube_channels").select("slug, name").eq("active", true),
    sb.from("events").select("id, title, start_date, timezone, location_name, city, country, is_online, featured, created_at, description, image_url")
      .in("status", ["upcoming", "ongoing"]).gte("start_date", from).lte("start_date", threeWeeks)
      .order("start_date", { ascending: true }).limit(200),
    sb.from("directory_entries").select("id, organization_name, category, city, country, photo_url, description")
      .eq("status", "approved").gte("created_at", weekAgo).order("created_at", { ascending: false }).limit(12),
    sb.from("news").select("id, title, excerpt, tags, published_at, featured, source_name, source_url")
      // a month back, so there are still stories once those already sent are dropped
      .eq("status", "published").gte("published_at", monthAgo).order("published_at", { ascending: false }).limit(30),
    approvedCountries(sb),
    // events added or approved this week, even when they are months away (owner plan, Phase C, 2026-11-02)
    sb.from("events").select("id, title, start_date, timezone, location_name, city, country, is_online, featured, created_at, description, image_url")
      .in("status", ["upcoming", "ongoing"]).gte("created_at", weekAgo).gte("start_date", from)
      .lte("start_date", sixMonths).order("start_date", { ascending: true }).limit(20),
    // the last four issues sent, so nothing repeats week to week (owner, 2026-12-10)
    sb.from("news").select("body").contains("tags", ["weekly-digest"]).not("emailed_at", "is", null)
      .order("emailed_at", { ascending: false }).limit(4),
  ]);
  for (const r of [videos, channels, events, listings, news, added, past]) if (r.error) throw new Error(r.error.message);
  const sent = sentBefore((past.data ?? []).map((p) => p.body ?? ""));
  const fresh = withoutSent({ events: events.data ?? [], videos: videos.data ?? [], news: news.data ?? [], listings: listings.data ?? [] }, sent);
  const freshAdded = withoutSent({ events: added.data ?? [], videos: [], news: [], listings: [] }, sent).events;

  const names: Record<string, string> = {};
  for (const c of channels.data ?? []) names[c.slug] = c.name;
  // one video per channel, so a channel that uploaded ten clips does not crowd out the others
  const seen = new Set<string>();
  const vids = fresh.videos.filter((v) => !SKIP_VIDEOS.has(v.video_id) && names[v.channel_slug] && !seen.has(v.channel_slug) && seen.add(v.channel_slug)).slice(0, 8);
  // the same series (e.g. a weekly webinar) appears once per town, with its next date
  const soon = fresh.events;
  const soonIds = new Set(soon.map((e) => e.id));
  const all = soon.concat(freshAdded.filter((e) => !soonIds.has(e.id)))
    .map((e) => ({ ...e, isNew: e.created_at >= weekAgo }));
  const evs0 = oncePerSeries(all);
  // up to six per region and four online, soonest first (pickEvents in render.ts), plus this week's additions
  const picked = pickEvents(evs0);
  return {
    weekOf: longDate(now),
    season: seasonOf(new Date(now.getTime() + DAY)),
    videos: vids.map((v) => ({ ...v, channel: names[v.channel_slug], summary: shortDescription(v.description) })),
    events: picked,
    listings: fresh.listings,
    news: fresh.news.filter((n) => !(n.tags ?? []).includes("weekly-digest")).slice(0, 10),
    placeCount: places.length,
    countryCount: new Set(places.filter(Boolean)).size,
  };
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
      season: data.season, thought: thoughtOf(new Date(Date.now() + DAY)) },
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
      // a rebuilt draft counts as new, so send-newsletter's 3-day age limit starts again (2026-12-28: a Dec 24 draft
      // rebuilt on Dec 28 was refused as too old)
      const now = new Date().toISOString();
      const { error } = await sb.from("news").update({ title, body: html, email_subject: title, excerpt, updated_at: now, created_at: now })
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
