// The facts behind the /forecast pages: what each system says about a year and its
// months, and where the systems overlap. Each system runs in its own isolated context (as the
// chart pages do), so no system sees another's data. No AI, no birth details.
import { load } from "../astro/load.mjs";
import { MONTH_SYSTEMS, VOICES, themeStrip } from "../../shared/forecast/systems.js";
import { compare, chapters } from "../../shared/forecast/compare.js";

const MODULES = { western: "natal", vedic: "vedic", chinese: "chinese", "human-design": "humandesign", "gene-keys": "genekeys", numerology: "numerology" };
export const SYSTEMS = MONTH_SYSTEMS.map(s => ({ ...s, module: MODULES[s.id] }));
export { VOICES, compare };

const engines = {};
const monthOf = s => (engines[s.module] ||= load(s.module).SYSTEM.month);
const HOUR = 3600e3;
const pad = n => String(n).padStart(2, "0");

export function monthFacts(y, m) {
  const systems = {};
  for (const s of SYSTEMS) systems[s.id] = JSON.parse(JSON.stringify(monthOf(s).read(y, m)));
  return { systems, ...compare(systems) };
}

// Key dates for a year, merged across systems (one New Moon, several readings of it).
// Times are UTC instants; festivals are calendar days. Includes the hours either
// side of the year that fall inside it somewhere in the world (UTC+14 to UTC−12).
export function yearEvents(y) {
  const start = new Date(Date.UTC(y, 0, 1) - 14 * HOUR), end = new Date(Date.UTC(y + 1, 0, 1) + 12 * HOUR), out = [];
  for (const s of SYSTEMS) for (const e of monthOf(s).events(start, end)) {
    const at = e.day ? null : new Date(+e.at).toISOString().slice(0, 16) + "Z";
    let row = out.find(r => r.key === e.key && (e.day ? r.day === e.day : r.at && Math.abs(Date.parse(r.at) - Date.parse(at)) <= 2 * 60e3));
    if (!row) out.push(row = { ...(e.day ? { day: e.day } : { at }), key: e.key, title: e.title, ...(e.big ? { big: true } : {}), notes: [] });
    row.notes.push({ system: s.id, text: e.note || "" });
  }
  const when = r => r.at ? Date.parse(r.at) : Date.parse(r.day + "T04:00:00Z");
  return out.sort((a, b) => when(a) - when(b));
}

// How much each kind of event shapes a year. Used to pick the turning points and
// to split the year into chapters.
function weigh(e) {
  const t = e.title;
  if (/^(slow|gochara)-/.test(e.key)) return /moves back/.test(t) ? 1.5 : e.key.startsWith("slow") ? 3 : 2.5;
  if (e.key.startsWith("aspect-")) return / conjunction /.test(t) ? 4 : / (square|opposition) /.test(t) ? 2.5 : 1;
  if (/solar eclipse/.test(t)) return /total/.test(t) ? 4 : 3;
  if (/lunar eclipse/.test(t)) return /total/.test(t) ? 2.5 : /partial/.test(t) ? 2 : 1;
  if (/^station-(Venus|Mars)$/.test(e.key)) return /retrograde/.test(t) ? 2.5 : 1.5;
  if (e.key === "Lunar New Year") return 3;
  return 0;
}
const TURNING = 8;
const whenOf = e => e.at || e.day + "T04:00Z";

const annualOf = {};
const readYear = y => (annualOf[y] ||= Object.fromEntries(SYSTEMS.map(s => [s.id, JSON.parse(JSON.stringify(monthOf(s).year(y)))])));

// The year page: each system's own reading of the year from its slow cycles (not
// a sum of the months, which fast movers would swamp), counted the same way.
function annual(y, events, months) {
  const systems = readYear(y), before = readYear(y - 1);
  const inYear = events.filter(e => whenOf(e).startsWith(y + "-"));
  const turning = inYear.map((e, i) => ({ e, i, w: weigh(e) })).filter(x => x.w > 1).sort((a, b) => b.w - a.w || a.i - b.i).slice(0, TURNING).sort((a, b) => a.i - b.i)
    .map(({ e }) => ({ ...(e.day ? { day: e.day } : { at: e.at }), title: e.title }));
  return { systems, ...compare(systems), turning, chapters: chapters(y, inYear.map(e => ({ at: whenOf(e), w: weigh(e) })), themeStrip(months)), before: { year: y - 1, shared: compare(before).shared.map(({ theme, voices }) => ({ theme, voices })) } };
}

export function yearFacts(y) {
  const months = {};
  for (let m = 1; m <= 12; m++) months[y + "-" + pad(m)] = monthFacts(y, m);
  const events = yearEvents(y);
  return { year: y, annual: annual(y, events, months), events, months };
}
