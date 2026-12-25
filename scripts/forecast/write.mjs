// Writes the words for a year of the /forecast pages with Claude: twelve months, then the year.
// Usage: npm run forecast:write -- 2028 [--force]   → shared/forecast/<year>.text.json
//
// Each system is written on its own, from its own facts, by a call that never
// sees the others. A last call per month (and one for the year) writes the
// combined parts from the counted agreement. Everything goes through check.mjs
// before it's kept, parts are saved as they're done (so a stopped run picks up
// where it left off), and parts already written are left alone unless --force is given.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SYSTEMS, yearFacts } from "./compute.mjs";
import { checkMonth, checkSummary, checkSystem, checkYear, checkYearSummary, YEAR_SYSTEM_WORDS } from "./check.mjs";
import { AREAS, THEME_LABELS, VOICES, areaMonths, themeStrip } from "../../shared/forecast/systems.js";
import { writeFields } from "../../server/oracle-ai.js";

const TRIES = 3;
const dir = process.env.FORECAST_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), "../../shared/forecast");
const args = process.argv.slice(2), force = args.includes("--force"), years = args.filter(a => a !== "--force").map(Number);
if (!years.length || years.some(y => !Number.isInteger(y) || y < 1901 || y > 2098)) {
  console.error("Give one or more years, e.g. npm run forecast:write -- 2028");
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
  `You write the ${s.label} section of a forecast that is the same for every reader. Use only ${s.label}, and name only what is in the facts you're given. ` + STYLE,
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

// ─── The year ────────────────────────────────────────────────────────────────
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const themeList = shared => shared.map(t => "- " + THEME_LABELS[t.theme] + ": " + t.voices).join("\n") || "- none";

const writeYearSystem = (s, y, facts) => untilClean(
  `You write the ${s.label} section of a yearly forecast that is the same for every reader. Use only ${s.label}, and name only what is in the facts you're given. ` + STYLE,
  `Year: ${y}\nSystem: ${s.label}\nFacts:\n${facts.facts.map(f => "- " + f).join("\n")}\nThemes this points to: ${themes(facts)}\n` +
  "text: 5 to 7 sentences, 70 to 100 words, on what this year asks for in this system. Pick the facts that matter most rather than covering them all.",
  ["text"], out => checkSystem(s.id, facts, out.text, YEAR_SYSTEM_WORDS)).then(out => out.text);

// The reply is a flat set of fields; this puts it in the shape the page reads.
const shapeYear = (f, out) => ({
  lead: f.shared[0].theme, title: out.title, summary: out.summary, try: out.try,
  chapters: f.chapters.map((_, i) => ({ title: out["chapter" + (i + 1) + "_title"], text: out["chapter" + (i + 1)] })),
  turning: f.turning.map((_, i) => out["turning" + (i + 1)]),
  areas: Object.fromEntries(AREAS.map(a => [a.id, out[a.id]])),
  shift: out.shift,
});

function writeYearSummary(y, facts, text, systems) {
  const f = facts.annual, strip = themeStrip(facts.months), span = c => MONTH_NAMES.slice(c.from - 1, c.to);
  return untilClean(
    "You write the combined parts of a yearly forecast drawn from several systems. " + STYLE + " Use no jargon and name no planet, sign, gate or number system. Don't say how many systems agree: the page shows that. If no theme has more than two voices, say plainly that the year is mixed.",
    `Year: ${y}\nThemes with the most support, strongest first (out of ${VOICES.length}):\n${themeList(f.shared)}\n` +
    (f.pull ? `Main tension: ${THEME_LABELS[f.pull[0].theme]} against ${THEME_LABELS[f.pull[1].theme]}\n` : "There is no strong tension this year.\n") +
    `The year before (${f.before.year}):\n${themeList(f.before.shared)}\n` +
    "Year sections already written:\n" + SYSTEMS.map(s => "- " + systems[s.id]).join("\n") + "\n" +
    "Chapters and their months:\n" + f.chapters.map((c, i) => `Chapter ${i + 1}, ${span(c).join(", ")}. Themes: ${c.themes.map(t => THEME_LABELS[t]).join(", ")}\n` +
      span(c).map((m, k) => "  - " + m + ": " + text[y + "-" + String(c.from + k).padStart(2, "0")].summary).join("\n")).join("\n") + "\n" +
    "Turning points:\n" + f.turning.map((t, i) => `${i + 1}. ${t.title} (${(t.at || t.day).slice(0, 10)})`).join("\n") + "\n" +
    "Strongest months per area of life:\n" + AREAS.map(a => "- " + a.id + " (" + a.label + "): " + areaMonths(strip, a).map(m => MONTH_NAMES[m - 1]).join(", ")).join("\n") + "\n\n" +
    "title: 2 to 7 words.\nsummary: 160 to 200 words in four short paragraphs separated by a blank line: the main themes, the tension, how the year unfolds, and how to approach it.\n" +
    "try: one small, concrete thing to do, 6 to 20 words.\n" +
    "chapterN_title: 2 to 5 words. chapterN: 45 to 65 words, naming only that chapter's own months.\n" +
    "turningN: one line of 8 to 18 words on what that turning point brings.\n" +
    AREAS.map(a => a.id).join(", ") + ": 45 to 60 words each, mentioning the strongest months.\n" +
    `shift: 45 to 65 words on what changes from ${f.before.year}.`,
    ["title", "summary", "try", ...f.chapters.flatMap((_, i) => ["chapter" + (i + 1) + "_title", "chapter" + (i + 1)]), ...f.turning.map((_, i) => "turning" + (i + 1)), ...AREAS.map(a => a.id), "shift"],
    out => checkYearSummary(f, shapeYear(f, out))).then(out => shapeYear(f, out));
}

let failures = 0;
for (const y of years) {
  // The facts already on the page are the ones to write from; new years are worked out here.
  const factsFile = path.join(dir, y + ".facts.json"), file = path.join(dir, y + ".text.json");
  fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(factsFile)) fs.writeFileSync(factsFile, JSON.stringify(yearFacts(y), null, 1) + "\n");
  const facts = JSON.parse(fs.readFileSync(factsFile, "utf8"));
  const text = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
  // The year first, then the months in order.
  const save = () => { const { year, ...months } = text; fs.writeFileSync(file, JSON.stringify({ ...(year ? { year } : {}), ...Object.fromEntries(Object.entries(months).sort()) }, null, 1) + "\n"); };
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
      save();
      console.log(key, "written");
    } catch (err) { failures++; console.error(key, "not written:", err.message); }
  }
  // The year draws on its months, so it waits until they're all there.
  if (text.year && !force) { console.log(y, "year page already written, left alone"); continue; }
  if (Object.keys(facts.months).some(k => !text[k])) { failures++; console.error(y, "year page waits until every month is written"); continue; }
  if (!facts.annual.shared.length) { failures++; console.error(y, "has no shared theme to lead with; write the year page by hand"); continue; }
  try {
    const parts = await Promise.all(SYSTEMS.map(s => writeYearSystem(s, y, facts.annual.systems[s.id])));
    const systems = Object.fromEntries(SYSTEMS.map((s, i) => [s.id, parts[i]]));
    const year = { ...await writeYearSummary(y, facts, text, systems), systems }, bad = checkYear(y, facts.annual, year);
    if (bad.length) throw new Error(bad.join("; "));
    text.year = year;
    save();
    console.log(y, "year page written");
  } catch (err) { failures++; console.error(y, "year page not written:", err.message); }
}
if (failures) { console.error(failures + " part(s) not written. Run it again to retry just those."); process.exit(1); }
