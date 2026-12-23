// Run: node --test seasons.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { adventSunday, easter, seasonOf } from "./seasons.ts";

const d = (s: string) => new Date(s + "T12:00:00Z");

test("Advent Sunday and Easter fall on the right days", () => {
  assert.equal(adventSunday(2026).toISOString().slice(0, 10), "2026-11-29");
  assert.equal(adventSunday(2027).toISOString().slice(0, 10), "2027-11-28");
  assert.equal(easter(2026).toISOString().slice(0, 10), "2026-04-05");
  assert.equal(easter(2027).toISOString().slice(0, 10), "2027-03-28");
});

test("each time of year gets its season", () => {
  const s = seasonOf(d("2026-12-04"));
  assert.equal(s.key, "advent");
  assert.match(s.moment, /first week of Advent, with the second Advent Sunday on December 6/);
  assert.equal(seasonOf(d("2026-12-26")).key, "holynights");
  assert.equal(seasonOf(d("2027-01-03")).key, "holynights");
  assert.equal(seasonOf(d("2027-01-20")).key, "epiphany");
  assert.equal(seasonOf(d("2026-04-10")).key, "easter");
  assert.equal(seasonOf(d("2026-03-06")).key, "lent");
  assert.equal(seasonOf(d("2026-06-24")).key, "stjohn");
  assert.equal(seasonOf(d("2026-09-04")).key, "schoolyear");
  assert.equal(seasonOf(d("2026-10-02")).key, "michaelmas");
  assert.equal(seasonOf(d("2026-11-13")).key, "martinmas");
});

test("season texts use plain characters only", () => {
  for (const day of ["2026-12-04", "2026-12-26", "2027-01-20", "2026-03-06", "2026-04-10", "2026-05-20", "2026-06-24", "2026-08-01", "2026-09-04", "2026-10-02", "2026-11-13", "2026-02-20"]) {
    const s = seasonOf(d(day));
    assert.ok(s.text && s.name, day);
    assert.doesNotMatch(s.text + s.moment, /[–—‘’“”]/, day);
  }
});

test("each Advent week has its own heading and kingdom of nature", () => {
  const s = seasonOf(d("2026-12-11"));
  assert.equal(s.headline, "Second week of Advent");
  assert.match(s.focus ?? "", /plants/);
  assert.match(seasonOf(d("2026-12-18")).focus ?? "", /animals/);
  assert.match(seasonOf(d("2026-11-30")).focus ?? "", /stones/);
});
