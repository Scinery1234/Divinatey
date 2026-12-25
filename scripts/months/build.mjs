// Writes the calculated facts for one or more years of the /monthly page.
// Usage: npm run months:facts -- 2026 2027   → shared/months/<year>.facts.json
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { yearFacts } from "./compute.mjs";

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../shared/months");
const years = process.argv.slice(2).map(Number);
if (!years.length || years.some(y => !Number.isInteger(y) || y < 1901 || y > 2098)) {
  console.error("Give one or more years, e.g. npm run months:facts -- 2026 2027");
  process.exit(1);
}
fs.mkdirSync(dir, { recursive: true });
for (const y of years) {
  const file = path.join(dir, y + ".facts.json");
  fs.writeFileSync(file, JSON.stringify(yearFacts(y), null, 1) + "\n");
  console.log("wrote", path.relative(process.cwd(), file), (fs.statSync(file).size / 1024).toFixed(0) + " KB");
}
