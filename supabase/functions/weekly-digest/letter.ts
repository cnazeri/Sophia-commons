// ══════════════════════════════════════════
//  The personal note at the top of the weekly email ("Dear Friends, ... Warmly, Cameron").
//  Claude drafts it from this week's events, videos, listings and news; the owner can edit it
//  in Admin > Weekly Digest before approving (owner, 2026-10-24). Same markup as the admin note
//  editor (sophia_commons_v9.js _digestNoteHtml), so the editor reads and rewrites it.
//  Without ANTHROPIC_API_KEY, or on any error, the draft simply has no note.
// ══════════════════════════════════════════

export const LETTER_MODEL = "claude-sonnet-5-5";
const API_URL = "https://api.anthropic.com/v1/messages";
const MAX_PARAGRAPHS = 8;
const SITE = "https://sophiacommons.org";

const PROMPT = `You write the short personal note that opens the Sophia Commons weekly email, signed by Cameron, who runs the site. Readers are people in the anthroposophical world: Waldorf teachers and parents, biodynamic farmers, eurythmists, Camphill co-workers, members of the Christian Community and of anthroposophical branches.

You get this week's material as JSON: upcoming events (date, title, place, online or not), new videos, new places in the directory, recent news, the season ("season": where we are in the anthroposophical year and a short checked text about it), the week's main item ("theme") and the week's thought ("thought": a checked Rudolf Steiner quote and a statistic). The note is a personal letter from Cameron, not a summary: the rest of the email lists the events, videos and places, so the note doesn't list them.

Write about 280 to 360 words in all (never under 200), in the shape below. Make the reader want to learn something. Many readers are older, so keep sentences plain, but give them something real to think about:
- Paragraph 1: open with something the reader may not know, taken from "season.text" (for example where a custom comes from, or what a week of Advent is linked to). Tell it like a small story.
- Paragraph 2: unfold it: what it means, why it matters, how it feels to live with it this week, perhaps what you notice yourself. Use only the facts in "season.text"; your own reflection is welcome, new facts are not.
- Paragraph 3: connect the season to the week's thought: the Steiner quote and the statistic, quoted or named exactly as given. Ask a question or offer a small thing readers could do this week.
- Then 2 or 3 little points, each its own short paragraph, sending readers to places in the directory ("places" in the JSON). Each point opens with a bold lead in **double stars**, like "**Check out Meadow Farm in Viroqua.**", then one or two sentences drawn only from that place's "about", then a link written as [a few words](its id), like "[See their page](P2)". Prefer places that fit the season or the week. Use only ids from "places"; skip the points if "places" is empty.
- Last paragraph: one or two sentences pointing to the week's main item (the first theme item) by its own name and date, saying it is highlighted below; never call it a "theme" and never list other events. Then a short, personal thank-you.
Write in the first person ("I", "we"), warm and specific, like a letter to friends. Never invent personal experiences or history for Cameron (no "I recently learned", "when I visited", "years ago I"); reflections and feelings in the present are fine.

Rules:
- Use only facts in the JSON. Never invent events, dates, places, numbers, people or site features.
- Warm, plain and specific, like a friend writing. Contractions are fine. No hype, no exclamation marks.
- Don't write the greeting ("Dear Friends,") or the sign-off; they are added for you.
- Plain keyboard characters only: straight quotes and apostrophes, regular hyphens, no em or en dashes, no emoji.
- Avoid these words: delve, tapestry, landscape, leverage, robust, seamless, vibrant, journey, rich, embark.

Example of the voice (from an earlier week):
"It's a full stretch on the calendar. The Theatre Festival at the Goetheanum runs October 23 to 25, and the Lilly Kolisko Conference meets in London on the 18th. If you can't travel, several talks this week are online, including Andrew Linnell on working with Vulcan beings."

Return JSON: {"paragraphs": ["...", "..."]}.`;

// Structured output: the reply is JSON matching this schema (this model does not take a forced tool call).
const SCHEMA = {
  type: "object",
  properties: { paragraphs: { type: "array", items: { type: "string" } } },
  required: ["paragraphs"],
  additionalProperties: false,
};

export interface LetterInput {
  events: { start_date: string; title: string; is_online?: boolean | null; location_name?: string | null; city?: string | null; country?: string | null }[];
  videos: { title: string; channel: string; summary?: string }[];
  listings: { id?: string; organization_name: string; city?: string | null; country?: string | null; description?: string | null }[];
  news: { title: string; excerpt?: string | null }[];
  theme?: { label: string; blurb: string; items: string[] };
  season?: { name: string; moment: string; text: string };
  thought?: { theme: string; quote: string; quoteSource: string; stat: string };
}

// Directory places the note may point to, under short ids the model can't mistype into a wrong address
export interface Place { id: string; name: string; where: string; about: string }
export function linksOf(d: LetterInput): { places: Place[]; links: Record<string, string> } {
  const places: Place[] = [], links: Record<string, string> = {};
  d.listings.filter((l) => l.id).slice(0, 12).forEach((l, i) => {
    const id = `P${i + 1}`;
    links[id] = `${SITE}/listing/${encodeURIComponent(l.id!)}`;
    places.push({ id, name: l.organization_name, where: [l.city, l.country].filter(Boolean).join(", "),
      about: (l.description || "").replace(/\s+/g, " ").trim().slice(0, 300) });
  });
  return { places, links };
}

function facts(d: LetterInput) {
  return {
    places: linksOf(d).places,
    season: d.season ?? null,
    thought: d.thought ?? null,
    theme: d.theme ? { name: d.theme.label, about: d.theme.blurb, items: d.theme.items.slice(0, 8) } : null,
    events: d.events.slice(0, 10).map((e) => ({
      date: e.start_date, title: e.title,
      where: e.is_online ? "online" : (e.location_name || [e.city, e.country].filter(Boolean).join(", ")),
    })),
    videos: d.videos.slice(0, 6).map((v) => ({ title: v.title, channel: v.channel, summary: (v.summary || "").slice(0, 200) })),
    new_places: d.listings.slice(0, 12).map((l) => [l.organization_name, l.city, l.country].filter(Boolean).join(", ")),
    news: d.news.slice(0, 5).map((n) => ({ title: n.title, excerpt: (n.excerpt || "").slice(0, 200) })),
  };
}

// The JSON text of a Messages API reply ({"paragraphs": [...]}), or null.
export function fromReply(body: unknown): unknown {
  const content = ((body as { content?: unknown[] })?.content ?? []) as { type?: string; text?: string }[];
  const text = content.filter((c) => c.type === "text").map((c) => c.text ?? "").join("");
  try { return (JSON.parse(text) as { paragraphs?: unknown }).paragraphs ?? null; } catch (_) { return null; }
}

// Keep the note to plain characters, whatever the model returns.
export function cleanParagraphs(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((p): p is string => typeof p === "string")
    .map((p) => p.replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"')
      .replace(/\s*[\u2013\u2014]\s*/g, ", ").replace(/\u2026/g, "...").replace(/\s+/g, " ").trim())
    .filter((p) => p && !/^dear friends/i.test(p) && !/^(warmly|best|cameron)\b/i.test(p))
    .slice(0, MAX_PARAGRAPHS);
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const P = `style="margin:0 0 16px;color:#1E1810"`;

// The note's little markup (owner, 2026-12-10): **bold** and [words](id or https link). The admin
// note editor (sophia_commons_v9.js _digestNoteText/_digestNoteHtml) reads and writes the same.
const LINK_STYLE = `style="color:#7A5C12;font-weight:700"`;
export function inline(text: string, links: Record<string, string> = {}): string {
  return esc(text)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\[([^\]]+)\]\(([^()\s]+(?:\([^()\s]*\))?)\)/g, (_m, words: string, target: string) => {
      const raw = target.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
      const url = links[raw] ?? (/^https:\/\//.test(raw) ? raw : "");
      return url ? `<a href="${esc(url)}" ${LINK_STYLE}>${words}</a>` : words;
    });
}

export function noteHtml(paragraphs: string[], links: Record<string, string> = {}): string {
  if (!paragraphs.length) return "";
  return `<!--note--><div style="margin:0 0 28px;padding:0 0 22px;border-bottom:1px solid #ECE5D9">`
    + `<p ${P}>Dear Friends,</p>`
    + paragraphs.map((p) => `<p ${P}>${inline(p, links)}</p>`).join("")
    + `<p style="margin:0;color:#1E1810">Warmly,<br>Cameron</p></div><!--/note-->`;
}

export async function writeLetter(d: LetterInput, apiKey: string | undefined, fetchFn: typeof fetch = fetch): Promise<{ html: string; reason?: string }> {
  if (!apiKey) return { html: "", reason: "no ANTHROPIC_API_KEY" };
  if (!d.events.length && !d.videos.length && !d.listings.length && !d.news.length) return { html: "", reason: "nothing to write about" };
  try {
    const res = await fetchFn(API_URL, {
      method: "POST",
      headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: LETTER_MODEL,
        max_tokens: 4000,
        system: PROMPT,
        output_config: { format: { type: "json_schema", schema: SCHEMA } },
        messages: [{ role: "user", content: JSON.stringify(facts(d)) }],
      }),
    });
    if (!res.ok) return { html: "", reason: `Claude HTTP ${res.status}: ${(await res.text()).slice(0, 200)}` };
    const body = await res.json();
    const paras = cleanParagraphs(fromReply(body));
    return paras.length ? { html: noteHtml(paras, linksOf(d).links) } : { html: "", reason: "empty note" };
  } catch (e) {
    return { html: "", reason: (e as Error).message };
  }
}
