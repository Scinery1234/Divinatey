// The facts behind the /forecast pages: what each system says about a year and its
// months, and where the systems overlap. Each system runs in its own isolated context (as the
// chart pages do), so no system sees another's data. No AI, no birth details.
import { load } from "../astro/load.mjs";
import { MONTH_SYSTEMS, VOICES, themeStrip } from "../../shared/forecast/systems.js";

const MODULES = { western: "natal", vedic: "vedic", chinese: "chinese", "human-design": "humandesign", "gene-keys": "genekeys", numerology: "numerology" };
export const SYSTEMS = MONTH_SYSTEMS.map(s => ({ ...s, module: MODULES[s.id] }));
export { VOICES };

// Themes that pull in different directions.
export const OPPOSITES = [["beginnings", "completion"], ["change", "foundations"], ["expression", "reflection"], ["power", "care"], ["growth", "completion"]];

const engines = {};
const monthOf = s => (engines[s.module] ||= load(s.module).SYSTEM.month);
const HOUR = 3600e3;
const pad = n => String(n).padStart(2, "0");

export function monthFacts(y, m) {
  const systems = {};
  for (const s of SYSTEMS) systems[s.id] = JSON.parse(JSON.stringify(monthOf(s).read(y, m)));
  return { systems, ...compare(systems) };
}

// Counts the voices behind each theme. shared: themes with two or more voices,
// strongest first. pull: the strongest pair of opposing themes held by different voices.
export function compare(systems) {
  const held = {};
  for (const s of SYSTEMS) for (const t of systems[s.id].themes) {
    const h = (held[t.theme] ||= { theme: t.theme, voices: new Set(), systems: [], score: 0 });
    h.voices.add(s.voice); h.systems.push(s.id); h.score += t.score;
  }
  const all = Object.values(held);
  const shared = all.filter(h => h.voices.size > 1).sort((a, b) => b.voices.size - a.voices.size || b.score - a.score)
    .map(h => ({ theme: h.theme, voices: h.voices.size, systems: h.systems }));
  const pulls = OPPOSITES.map(([a, b]) => [held[a], held[b]]).filter(([a, b]) => a && b && new Set([...a.voices, ...b.voices]).size > 1)
    .sort((p, q) => (q[0].voices.size + q[1].voices.size) - (p[0].voices.size + p[1].voices.size) || (q[0].score + q[1].score) - (p[0].score + p[1].score));
  const pull = pulls.length ? pulls[0].map(h => ({ theme: h.theme, systems: h.systems })) : null;
  return { shared, pull };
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
const TURNING = 8, CHAPTERS = 4;
const whenOf = e => e.at || e.day + "T04:00Z";

// Splits the year where the most weight falls near a month's start. Chapters are
// two to five months long. Ties go to the more even split.
function chapters(y, events, strip) {
  const pull = Array(14).fill(0);                              // pull[m]: weight near the start of month m
  for (const e of events) {
    const d = new Date(whenOf(e)), len = new Date(Date.UTC(y, d.getUTCMonth() + 1, 0)).getUTCDate();
    pull[d.getUTCMonth() + 1 + (d.getUTCDate() > len / 2 ? 1 : 0)] += weigh(e);
  }
  let best = null;
  const walk = cuts => {
    const from = cuts[cuts.length - 1];
    if (cuts.length === CHAPTERS) {
      const lens = [...cuts, 13].slice(1).map((c, i) => c - cuts[i]);
      if (lens[CHAPTERS - 1] < 2 || lens[CHAPTERS - 1] > 5) return;
      const score = cuts.slice(1).reduce((n, c) => n + pull[c], 0), spread = Math.max(...lens) - Math.min(...lens);
      if (!best || score > best.score || (score === best.score && spread < best.spread)) best = { cuts, score, spread };
      return;
    }
    for (let c = from + 2; c <= Math.min(from + 5, 11); c++) walk([...cuts, c]);
  };
  walk([1]);
  return best.cuts.map((from, i) => {
    const to = (best.cuts[i + 1] || 13) - 1, sum = Object.entries(strip).map(([theme, n]) => ({ theme, n: n.slice(from - 1, to).reduce((a, b) => a + b, 0) }));
    return { from, to, themes: sum.sort((a, b) => b.n - a.n).slice(0, 2).map(t => t.theme) };
  });
}

const annualOf = {};
const readYear = y => (annualOf[y] ||= Object.fromEntries(SYSTEMS.map(s => [s.id, JSON.parse(JSON.stringify(monthOf(s).year(y)))])));

// The year page: each system's own reading of the year from its slow cycles (not
// a sum of the months, which fast movers would swamp), counted the same way.
function annual(y, events, months) {
  const systems = readYear(y), before = readYear(y - 1);
  const inYear = events.filter(e => whenOf(e).startsWith(y + "-"));
  const turning = inYear.map((e, i) => ({ e, i, w: weigh(e) })).filter(x => x.w > 1).sort((a, b) => b.w - a.w || a.i - b.i).slice(0, TURNING).sort((a, b) => a.i - b.i)
    .map(({ e }) => ({ ...(e.day ? { day: e.day } : { at: e.at }), title: e.title }));
  return { systems, ...compare(systems), turning, chapters: chapters(y, inYear, themeStrip(months)), before: { year: y - 1, shared: compare(before).shared.map(({ theme, voices }) => ({ theme, voices })) } };
}

export function yearFacts(y) {
  const months = {};
  for (let m = 1; m <= 12; m++) months[y + "-" + pad(m)] = monthFacts(y, m);
  const events = yearEvents(y);
  return { year: y, annual: annual(y, events, months), events, months };
}
