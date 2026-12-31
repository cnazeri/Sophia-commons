// Run: node --test supabase/functions/weekly-digest/local_day.test.ts (was a Deno test; Node like the rest, 2026-12-31)
import { test } from "node:test";
import assert from "node:assert/strict";
import { localDay } from "./local_day.ts";

test("evening Pacific event keeps its local date", () => {
  assert.deepEqual(localDay("2026-11-15T02:30:00Z", "America/Los_Angeles"), { month: "NOV", day: 14 });
});
test("Sydney event moves to the next local day", () => {
  assert.deepEqual(localDay("2026-12-26T07:00:00Z", "Australia/Sydney"), { month: "DEC", day: 26 });
  assert.deepEqual(localDay("2026-12-25T20:00:00Z", "Australia/Sydney"), { month: "DEC", day: 26 });
});
test("missing or bad time zone falls back to UTC", () => {
  assert.deepEqual(localDay("2026-11-15T02:30:00Z", null), { month: "NOV", day: 15 });
  assert.deepEqual(localDay("2026-11-15T02:30:00Z", "Not/AZone"), { month: "NOV", day: 15 });
});
