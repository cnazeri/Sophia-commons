// Run: node --test letter.test.ts   (Node 23.6+ strips the types)
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanParagraphs, linksOf, noteHtml, writeLetter } from "./letter.ts";

const week = {
  events: [{ start_date: "2026-10-31", title: "Mani webinar", is_online: true }],
  videos: [], listings: [], news: [],
};

test("cleanParagraphs keeps plain characters and drops greeting and sign-off", () => {
  const out = cleanParagraphs(["Dear Friends,", "It’s a full week — three talks…", "Warmly, Cameron", 42]);
  assert.deepEqual(out, ["It's a full week, three talks..."]);
});

test("noteHtml uses the admin note markers and escapes text", () => {
  const h = noteHtml(["A <b>bold</b> week"]);
  assert.ok(h.startsWith("<!--note-->") && h.endsWith("<!--/note-->"));
  assert.ok(h.includes("Dear Friends,") && h.includes("Warmly,<br>Cameron"));
  assert.ok(h.includes("A &lt;b&gt;bold&lt;/b&gt; week"));
  assert.equal(noteHtml([]), "");
});

test("writeLetter returns no note without a key or on an API error", async () => {
  assert.equal((await writeLetter(week, undefined)).html, "");
  const fail = (async () => new Response("x", { status: 500 })) as typeof fetch;
  const r = await writeLetter(week, "k", fail);
  assert.equal(r.html, "");
  assert.match(r.reason ?? "", /500/);
});

test("writeLetter builds the note from the JSON reply", async () => {
  const ok = (async () => Response.json({ content: [{ type: "text", text: JSON.stringify({ paragraphs: ["The Mani webinar is online on October 31.", "Thanks for reading."] }) }] })) as typeof fetch;
  const r = await writeLetter(week, "k", ok);
  assert.ok(r.html.includes("The Mani webinar is online on October 31."));
});

test("little points: **bold** leads and [words](id) links to directory places (owner, 2026-12-10)", () => {
  const links = { P1: "https://sophiacommons.org/listing/abc" };
  const h = noteHtml(["**Check out Meadow Farm.** Their winter market is open. [See their page](P1)."], links);
  assert.match(h, /<strong>Check out Meadow Farm\.<\/strong>/);
  assert.match(h, /<a href="https:\/\/sophiacommons\.org\/listing\/abc"[^>]*>See their page<\/a>/);
  // an id we never gave becomes plain words, never a made-up link
  assert.match(noteHtml(["[Made up](P9) and [bad](javascript:alert(1))"], links), /<p[^>]*>Made up and bad<\/p>/);
  // a full https link (as the admin editor writes it) is kept, escaped
  assert.match(noteHtml(['[Site](https://sophiacommons.org/events?a=1&b="2")'], {}), /href="https:\/\/sophiacommons\.org\/events\?a=1&amp;b=&quot;2&quot;"/);
  // markup can't smuggle HTML
  assert.match(noteHtml(["**<b>x</b>**"], {}), /<strong>&lt;b&gt;x&lt;\/b&gt;<\/strong>/);
});

test("the model gets directory places with ids and what they say about themselves", () => {
  const places = linksOf({ ...week, listings: [{ id: "abc", organization_name: "Meadow Farm", description: "A biodynamic farm.", city: "Viroqua", country: "USA" }] });
  assert.equal(places.links.P1, "https://sophiacommons.org/listing/abc");
  assert.deepEqual(places.places[0], { id: "P1", name: "Meadow Farm", where: "Viroqua, USA", about: "A biodynamic farm." });
});
