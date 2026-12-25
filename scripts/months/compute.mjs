// The facts behind the /monthly page: what each system says about a month, and
// where the systems overlap. Each system runs in its own isolated context (as the
// chart pages do), so no system sees another's data. No AI, no birth details.
import { load } from "../astro/load.mjs";
import { MONTH_SYSTEMS, VOICES } from "../../shared/months/systems.js";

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

export function yearFacts(y) {
  const months = {};
  for (let m = 1; m <= 12; m++) months[y + "-" + pad(m)] = monthFacts(y, m);
  return { year: y, events: yearEvents(y), months };
}
