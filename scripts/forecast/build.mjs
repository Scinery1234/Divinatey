// Writes the calculated facts for one or more years of the /forecast pages.
// Usage: npm run forecast:facts -- 2026 2027   → shared/forecast/<year>.facts.json
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { yearFacts } from "./compute.mjs";

const dir = process.env.FORECAST_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), "../../shared/forecast");
const years = process.argv.slice(2).map(Number);
if (!years.length || years.some(y => !Number.isInteger(y) || y < 1901 || y > 2098)) {
  console.error("Give one or more years, e.g. npm run forecast:facts -- 2026 2027");
  process.exit(1);
}
fs.mkdirSync(dir, { recursive: true });
for (const y of years) {
  const file = path.join(dir, y + ".facts.json");
  fs.writeFileSync(file, JSON.stringify(yearFacts(y), null, 1) + "\n");
  console.log("wrote", path.relative(process.cwd(), file), (fs.statSync(file).size / 1024).toFixed(0) + " KB");
}
