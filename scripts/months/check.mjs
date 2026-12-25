// Checks a month's written text against its calculated facts. Returns a list of
// problems (empty when it's fine). Used by the tests and by the AI writer, so
// nothing reaches the page that the calculation doesn't support.
import { SYSTEMS } from "./compute.mjs";

const SIGNS = "Aries|Taurus|Gemini|Cancer|Leo|Virgo|Libra|Scorpio|Sagittarius|Capricorn|Aquarius|Pisces";
const RASHIS = "Mesha|Vrishabha|Mithuna|Karka|Simha|Kanya|Tula|Vrishchika|Dhanu|Makara|Kumbha|Meena";
const NAKSHATRAS = "Ashwini|Bharani|Krittika|Rohini|Mrigashira|Ardra|Punarvasu|Pushya|Ashlesha|Magha|Purva Phalguni|Uttara Phalguni|Hasta|Chitra|Swati|Vishakha|Anuradha|Jyeshtha|Mula|Purva Ashadha|Uttara Ashadha|Shravana|Dhanishta|Shatabhisha|Purva Bhadrapada|Uttara Bhadrapada|Revati";
const MONTH_NAMES = "January|February|March|April|May|June|July|August|September|October|November|December";
const all = (re, s) => [...s.matchAll(new RegExp(re, "g"))].map(m => m[1] || m[0]);
const words = s => s.trim().split(/\s+/).length;

const PLANETS = "Mercury|Venus|Mars|Jupiter|Saturn|Uranus|Neptune|Pluto";
const GRAHAS = "Mars|Mercury|Jupiter|Venus|Saturn|Rahu";

// What a system's text may name, and how to find it in that system's own facts.
const NAMED = {
  "western": [["\\b(" + SIGNS + ")\\b", v => v], ["\\b((?:" + PLANETS + ") (?:enters|turns retrograde in|turns direct in) (?:" + SIGNS + "))\\b", v => v]],
  "vedic": [["\\b(" + RASHIS + ")\\b", v => v], ["\\b(" + NAKSHATRAS + ")\\b", v => v], ["\\b((?:" + GRAHAS + ") enters (?:" + RASHIS + "))\\b", v => v]],
  "chinese": [["\\b((?:Wood|Fire|Earth|Metal|Water) (?:Rat|Ox|Tiger|Rabbit|Dragon|Snake|Horse|Goat|Monkey|Rooster|Dog|Pig))\\b", v => v], ["\\b(Ghost|Mid-Autumn|Dragon Boat|Lantern|Double Ninth) Festival", v => v]],
  "human-design": [["\\((\\d+-\\d+)\\)", v => "Channel " + v + ","], ["\\bGate (\\d+)\\b", v => "Gate " + v + " "]],
  "gene-keys": [["\\bKey (\\d+)\\b", v => "Key " + v + " ("], ["\\bfrom ([A-Z][a-z]+(?:-[a-z]+)? to [A-Z][a-z]+(?:-[A-Za-z]+)?)", v => "(" + v + ")"]],
  "numerology": [["\\bAn? (\\d+) month", v => "Universal month " + v + ":"], ["\\ban? (\\d+(?:/\\d+)?) year", v => "Universal year " + v + ":"]],
};
// Where a Moon or eclipse is said to fall, e.g. "the eclipse New Moon in Ashlesha".
const MOON_IN = { "western": SIGNS, "vedic": NAKSHATRAS, "gene-keys": "Key \\d+" };
function wrongMoons(id, facts, t) {
  if (!MOON_IN[id]) return [];
  const said = [...t.matchAll(new RegExp("\\b(New Moon|Full Moon|(?:solar|lunar) eclipse)(?: \\w+){0,2}? in (" + MOON_IN[id] + ")\\b", "g"))];
  return said.filter(([, what, where]) => !facts.some(f => f.includes(what) && new RegExp(" in " + where + "\\b").test(f))).map(m => m[1] + " in " + m[2]);
}
// Words that belong to one system only.
const OWN = {
  "western": /\btropical\b|\bWestern\b/i, "vedic": /nakshatra|Jyotish|Rahu|Ketu|Adhika/i, "chinese": /Four Pillars|\b(Rat|Ox|Tiger|Rabbit|Dragon|Snake|Horse|Goat|Monkey|Rooster|Dog|Pig) (month|year)\b/,
  "human-design": /\bGate \d|\bchannel\b|Human Design/i, "gene-keys": /\bKey \d|Gene Key/i, "numerology": /universal (month|year)|\b\d+ month\b/i,
};

// Dates depend on where the reader is, so the page lists them in local time instead.
const DATE = new RegExp("\\b\\d{1,2}(st|nd|rd|th)?( of)? (" + MONTH_NAMES + ")\\b|\\b(" + MONTH_NAMES + ") \\d{1,2}\\b|\\b\\d{1,2}(st|nd|rd|th)\\b");

function checkProse(s) {
  const bad = [];
  if (DATE.test(s)) bad.push("states a date");
  // Agreement is counted by the page, never claimed in prose.
  if (/\b(two|three|four|five|six|all|every|most)( of)?( the)? (systems|traditions|voices)\b/i.test(s)) bad.push("claims how many systems agree");
  if (/\b(will definitely|guaranteed|you will (meet|win|lose|die|be cured))\b/i.test(s)) bad.push("states a prediction as fact");
  return bad;
}

// One system's paragraph against that system's own facts.
export function checkSystem(id, sys, t) {
  const n = typeof t === "string" ? words(t) : 0;
  if (n < 18 || n > 80) return [`has ${n} words (18–80)`];
  const bad = checkProse(t), known = sys.facts.join("\n") + "\n";
  for (const [re, as] of NAMED[id]) for (const v of all(re, t)) if (!known.includes(as(v))) bad.push(`mentions "${v}", which isn't in its facts`);
  for (const v of wrongMoons(id, sys.facts, t)) bad.push(`says "${v}", which isn't in its facts`);
  for (const [other, re] of Object.entries(OWN)) if (other !== id && re.test(t)) bad.push(`uses another system's language (${other})`);
  return bad;
}

// The combined summary: its lead has to be the theme with the most voices.
export function checkSummary(facts, text) {
  const bad = [];
  if (!facts.shared.length || text.lead !== facts.shared[0].theme) bad.push(`leads with "${text.lead}" but the strongest shared theme is "${facts.shared[0] && facts.shared[0].theme}"`);
  for (const [k, lo, hi] of [["title", 1, 10], ["summary", 45, 110], ["try", 4, 25]]) {
    const n = typeof text[k] === "string" ? words(text[k]) : 0;
    if (n < lo || n > hi) bad.push(`${k} has ${n} words (${lo}–${hi})`);
  }
  return bad.concat(checkProse([text.title, text.summary, text.try].join("\n")));
}

export function checkMonth(key, facts, text) {
  if (!text) return [key + ": no text"];
  return [
    ...checkSummary(facts, text).map(b => key + ": " + b),
    ...SYSTEMS.flatMap(s => checkSystem(s.id, facts.systems[s.id], (text.systems || {})[s.id]).map(b => `${key}: ${s.label} ${b}`)),
  ];
}
