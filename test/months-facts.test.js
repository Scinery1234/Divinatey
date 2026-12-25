// The stored facts behind /monthly match a fresh calculation. On its own so it
// runs alongside the other test files: it's a few seconds of astronomy.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { yearFacts } from "../scripts/months/compute.mjs";

for (const y of [2026, 2027]) test("stored facts for " + y + " match a fresh calculation", () => {
  const stored = JSON.parse(fs.readFileSync(new URL(`../shared/months/${y}.facts.json`, import.meta.url)));
  assert.deepEqual(stored, JSON.parse(JSON.stringify(yearFacts(y))), "run npm run months:facts -- " + y);
});
