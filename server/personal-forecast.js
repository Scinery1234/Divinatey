// One person's year: the same six systems as the shared /forecast pages, read against
// their own birth details. Everything here is calculated; the words come from
// personal-text.js. Names are never asked for or used.
import fs from "node:fs";
import { MONTH_SYSTEMS, themeStrip } from "../shared/forecast/systems.js";
import { chapters, compare } from "../shared/forecast/compare.js";
import { ChartInputError, parseChartInput, yearEngine } from "./astro.js";

const DIR = new URL("../shared/forecast/", import.meta.url);
// The years with a shared forecast, which a personal one is set against.
export const FORECAST_YEARS = fs.readdirSync(DIR).map(f => /^(\d{4})\.facts\.json$/.exec(f)).filter(Boolean).map(m => +m[1]).sort();
const pad = n => String(n).padStart(2, "0");
const plain = x => JSON.parse(JSON.stringify(x));

const kept = {};
const once = (key, make) => (kept[key] ||= make());
const skyOf = y => once("sky" + y, () => yearEngine("western").yearSky(y));
const sharedYear = y => once("shared" + y, () => JSON.parse(fs.readFileSync(new URL(y + ".facts.json", DIR), "utf8")).annual.shared.map(({ theme, voices }) => ({ theme, voices })));

export function parsePersonInput(body) {
  const b = body || {}, year = Number(b.year), timed = b.timeUnknown !== true;
  if (!FORECAST_YEARS.includes(year)) throw new ChartInputError("invalid year");
  if (timed && !b.time) throw new ChartInputError("invalid time");
  const { date, time, tz, lat, lon } = parseChartInput({ system: "natal", date: b.date, time: timed ? b.time : "12:00", tz: b.tz, lat: b.lat, lon: b.lon });
  const [y, m, d] = date.split("-").map(Number);
  if (new Date(Date.UTC(y, m - 1, d)).getUTCDate() !== d) throw new ChartInputError("invalid date");
  if (y >= year || y < year - 120) throw new ChartInputError("invalid birth year");
  return { year, date, time: timed ? time : null, tz, lat, lon };
}

// With no birth time, the day is read at its start, middle and end, and only what
// comes out the same each time is kept (personalYear in shared/astro/core/month.js).
const DAY = ["00:00", "12:00", "23:59"];
function readSystem(s, p, ctx) {
  const engine = yearEngine(s.id), toUTC = yearEngine("western").toUTC;
  const charts = (p.time ? [p.time] : DAY).map(time => {
    const inp = { date: p.date, time, tz: p.tz, lat: p.lat, lon: p.lon, name: "", utc: toUTC(p.date, time, p.tz) };
    if (!inp.utc) throw new ChartInputError("invalid time");
    return engine.SYSTEM.compute(inp);
  });
  return plain(engine.SYSTEM.month.personal(charts, ctx));
}

// The heaviest moments of the year, in date order. The birthday is always there.
const TURNING = 8, FREE_TURNING = 2;
const whenOf = e => Date.parse(e.at || e.day + "T12:00Z");
function turningPoints(events) {
  const birthday = events.find(e => e.k === "birthday"), seen = {};
  const picked = events.filter(e => e.w >= 2).sort((a, b) => b.w - a.w || whenOf(a) - whenOf(b)).filter(e => {
    const n = seen[e.title] = (seen[e.title] || 0) + 1;
    return n <= 2;                                            // a planet passing three times is listed twice at most
  }).slice(0, TURNING - 1);
  const free = new Set(picked.slice(0, FREE_TURNING));
  return [...picked, birthday].sort((a, b) => whenOf(a) - whenOf(b))
    .map(e => ({ ...(e.day ? { day: e.day } : { at: e.at }), ...(e.about ? { about: true } : {}), title: e.title, system: e.system, ...(e.theme ? { theme: e.theme } : {}), ...(free.has(e) ? { free: true } : {}) }));
}

// How eventful the year is beside other people's, from the weight of its events.
// The cut-offs are the quarter marks of 600 made-up people over 2026 and 2027
// (test/personal.test.js checks they still hold).
const QUIET = 48, FULL = 60;
export const weightOf = events => events.reduce((n, e) => n + (e.w >= 2 ? e.w : 0), 0);

export function personalFacts(p) {
  const [y, m, d] = p.date.split("-").map(Number);
  const ctx = { sky: skyOf(p.year), timed: !!p.time, born: { y, m, d } };
  const read = Object.fromEntries(MONTH_SYSTEMS.map(s => [s.id, readSystem(s, p, ctx)]));
  const systems = Object.fromEntries(MONTH_SYSTEMS.map(s => [s.id, { facts: read[s.id].facts, themes: read[s.id].themes }]));
  const months = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [p.year + "-" + pad(i + 1),
    { systems: Object.fromEntries(MONTH_SYSTEMS.map(s => [s.id, { themes: read[s.id].months[i] }])) }]));
  const events = MONTH_SYSTEMS.flatMap(s => read[s.id].events.map(e => ({ ...e, system: s.id })));
  const strip = themeStrip(months), counted = compare(systems), weight = weightOf(events);
  // With nothing shared, the year leads with its single strongest theme.
  const strongest = Object.values(systems).flatMap(s => s.themes).sort((a, b) => b.score - a.score)[0];
  const lead = counted.shared[0] ? counted.shared[0].theme : strongest ? strongest.theme : "reflection";
  const everyone = sharedYear(p.year), mine = counted.shared.map(t => t.theme);
  return {
    year: p.year, timed: !!p.time, age: p.year - y, lead, weight: +weight.toFixed(1),
    pace: !p.time ? null : weight < QUIET ? "quiet" : weight > FULL ? "full" : "steady",
    systems, ...counted, strip, months,
    turning: turningPoints(events),
    chapters: chapters(p.year, events.filter(e => e.w >= 2).map(e => ({ at: whenOf(e), w: e.w })), strip),
    // Beside the shared year: what's only yours, what you share, and what's stronger for everyone else.
    differs: { yours: mine.filter(t => !everyone.some(e => e.theme === t)), both: mine.filter(t => everyone.some(e => e.theme === t)), others: everyone.map(e => e.theme).filter(t => !mine.includes(t)) },
  };
}

// What anyone sees before paying: the main theme, the twelve months and two turning points.
export function freePart(f) {
  return { year: f.year, timed: f.timed, lead: f.lead, leadVoices: f.shared[0] ? f.shared[0].voices : 1, pace: f.pace, strip: f.strip, turning: f.turning.filter(t => t.free), more: f.turning.length - FREE_TURNING };
}
