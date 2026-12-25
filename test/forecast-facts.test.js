// The stored facts behind /forecast match a fresh calculation. In its own file, with
// a process per year, because it's several seconds of astronomy.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

test("stored facts match a fresh calculation", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "facts-"));
  try {
    await Promise.all([2026, 2027].map(async y => {
      await promisify(execFile)(process.execPath, ["scripts/forecast/build.mjs", String(y)], { env: { ...process.env, FORECAST_DIR: dir } });
      const read = f => JSON.parse(fs.readFileSync(f));
      assert.deepEqual(read(new URL(`../shared/forecast/${y}.facts.json`, import.meta.url)), read(path.join(dir, y + ".facts.json")), "run npm run forecast:facts -- " + y);
    }));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
