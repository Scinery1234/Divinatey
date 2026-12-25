// Writes the words for a year of the /monthly page with Claude.
// Usage: npm run months:write -- 2028 [--force]   → shared/months/<year>.text.json
//
// Each system is written on its own, from its own facts, by a call that never
// sees the others. A last call per month writes the combined summary from the
// counted agreement. Everything goes through check.mjs before it's kept, months
// are saved as they're done (so a stopped run picks up where it left off), and
// months already written are left alone unless --force is given.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SYSTEMS, yearFacts } from "./compute.mjs";
import { checkMonth, checkSummary, checkSystem } from "./check.mjs";
import { THEME_LABELS, VOICES } from "../../shared/months/systems.js";
import { writeFields } from "../../server/oracle-ai.js";

const TRIES = 3;
const dir = process.env.MONTHS_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), "../../shared/months");
const args = process.argv.slice(2), force = args.includes("--force"), years = args.filter(a => a !== "--force").map(Number);
if (!years.length || years.some(y => !Number.isInteger(y) || y < 1901 || y > 2098)) {
  console.error("Give one or more years, e.g. npm run months:write -- 2028");
  process.exit(1);
}

const STYLE = "Write in plain, warm, grounded Australian English, in the second person or neutrally. Offer things to notice or try; never predict events, and never promise outcomes about health, money, love or safety. " +
  "Never state a date: say early, mid or late in the month if timing matters. Use your own words, not phrases from published books or teachers. No headings, lists or emoji.";
const themes = s => s.themes.length ? s.themes.map(t => THEME_LABELS[t.theme] + " (" + t.why.join(", ") + ")").join("; ") : "none: a quiet, open month";

// Asks again, saying what was wrong, until the checks pass.
async function untilClean(system, content, fields, check) {
  let bad = [];
  for (let i = 0; i < TRIES; i++) {
    const out = await writeFields(system, content + (bad.length ? "\n\nYour last attempt had these problems, so fix them: " + bad.join("; ") + "." : ""), fields);
    bad = check(out);
    if (!bad.length) return out;
  }
  throw new Error("still failing the checks after " + TRIES + " tries: " + bad.join("; "));
}

const writeSystem = (s, key, facts, events) => untilClean(
  `You write the ${s.label} section of a monthly forecast that is the same for every reader. Use only ${s.label}, and name only what is in the facts you're given. ` + STYLE,
  `Month: ${key}\nSystem: ${s.label}\nFacts:\n${facts.facts.map(f => "- " + f).join("\n")}\nThemes this points to: ${themes(facts)}\n` +
  (events.length ? "When things happen, for your sense of timing only (don't state the dates):\n" + events.map(e => "- " + (e.at || e.day).slice(0, 10) + " " + e.title).join("\n") + "\n" : "") +
  "text: 3 or 4 sentences, 35 to 60 words, on what this month asks for in this system.",
  ["text"], out => checkSystem(s.id, facts, out.text)).then(out => out.text);

const writeSummary = (key, facts, systems) => untilClean(
  "You write the short combined summary of a monthly forecast drawn from several systems. " + STYLE + " Use no jargon and name no system, planet, sign, gate or number. Don't say how many systems agree: the page shows that.",
  `Month: ${key}\nThemes with the most support, strongest first (out of ${VOICES.length}):\n${facts.shared.map(t => "- " + THEME_LABELS[t.theme] + ": " + t.voices).join("\n")}\n` +
  (facts.pull ? `Main tension: ${THEME_LABELS[facts.pull[0].theme]} against ${THEME_LABELS[facts.pull[1].theme]}\n` : "There is no strong tension this month.\n") +
  "Sections already written:\n" + SYSTEMS.map(s => "- " + systems[s.id]).join("\n") + "\n" +
  "title: 2 to 7 words.\nsummary: 60 to 90 words. Lead with the strongest theme, then the others, then the tension if there is one.\ntry: one small, concrete thing to do, 6 to 18 words.",
  ["title", "summary", "try"], out => checkSummary(facts, { ...out, lead: facts.shared[0].theme }));

let failures = 0;
for (const y of years) {
  // The facts already on the page are the ones to write from; new years are worked out here.
  const factsFile = path.join(dir, y + ".facts.json"), file = path.join(dir, y + ".text.json");
  fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(factsFile)) fs.writeFileSync(factsFile, JSON.stringify(yearFacts(y), null, 1) + "\n");
  const facts = JSON.parse(fs.readFileSync(factsFile, "utf8"));
  const text = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
  for (const [key, f] of Object.entries(facts.months)) {
    if (text[key] && !force) { console.log(key, "already written, left alone"); continue; }
    if (!f.shared.length) { failures++; console.error(key, "has no shared theme to lead with; write this month by hand"); continue; }
    try {
      const inMonth = s => facts.events.filter(e => (e.at || e.day).startsWith(key) && e.notes.some(n => n.system === s.id));
      const parts = await Promise.all(SYSTEMS.map(s => writeSystem(s, key, f.systems[s.id], inMonth(s))));
      const systems = Object.fromEntries(SYSTEMS.map((s, i) => [s.id, parts[i]]));
      const month = { lead: f.shared[0].theme, ...await writeSummary(key, f, systems), systems };
      const bad = checkMonth(key, f, month);
      if (bad.length) throw new Error(bad.join("; "));
      text[key] = month;
      fs.writeFileSync(file, JSON.stringify(Object.fromEntries(Object.entries(text).sort()), null, 1) + "\n");
      console.log(key, "written");
    } catch (err) { failures++; console.error(key, "not written:", err.message); }
  }
}
if (failures) { console.error(failures + " month(s) not written. Run it again to retry just those."); process.exit(1); }
