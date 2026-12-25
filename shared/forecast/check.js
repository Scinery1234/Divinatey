// Checks the written text for a month or a year against its calculated facts.
// Returns a list of problems (empty when it's fine). Used by the tests and by the AI writer, so
// nothing reaches the page that the calculation doesn't support.
import { MONTH_SYSTEMS as SYSTEMS, AREAS } from "./systems.js";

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

// Year facts give a planet's path ("Jupiter: Cancer, then Leo from …"), so
// "Jupiter enters Leo" is supported by the path as well as by the plain phrase.
const onPath = (facts, v) => {
  const m = /^(\w+) enters (\w+)$/.exec(v);
  return !!m && facts.some(f => new RegExp("^" + m[1] + "( and Ketu)?: .*then (back in )?" + m[2] + "\\b").test(f));
};

// One system's paragraph against that system's own facts. named: what the text may
// name and how to look it up (see NAMED).
export function checkSystem(id, sys, t, [lo, hi] = [18, 80], named = NAMED[id]) {
  const n = typeof t === "string" ? words(t) : 0;
  if (n < lo || n > hi) return [`has ${n} words (${lo}–${hi})`];
  const bad = checkProse(t), known = sys.facts.join("\n") + "\n";
  for (const [re, as] of named) for (const v of all(re, t)) if (!known.includes(as(v)) && !onPath(sys.facts, v)) bad.push(`mentions "${v}", which isn't in its facts`);
  for (const v of wrongMoons(id, sys.facts, t)) bad.push(`says "${v}", which isn't in its facts`);
  for (const [other, re] of Object.entries(OWN)) if (other !== id && re.test(t)) bad.push(`uses another system's language (${other})`);
  return bad;
}

// The combined summary: its lead has to be the theme with the most voices.
const MONTH_LENGTHS = [["title", 1, 10], ["summary", 45, 110], ["try", 4, 25]];
export function checkSummary(facts, text, lengths = MONTH_LENGTHS) {
  const bad = [];
  const lead = facts.lead || (facts.shared[0] && facts.shared[0].theme);    // a personal year always has a lead
  if (!lead || text.lead !== lead) bad.push(`leads with "${text.lead}" but the strongest shared theme is "${lead}"`);
  for (const [k, lo, hi] of lengths) {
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

// ─── The year ────────────────────────────────────────────────────────────────
export const YEAR_SYSTEM_WORDS = [50, 125];
const JARGON = new RegExp("\\b(" + [SIGNS, RASHIS, NAKSHATRAS].join("|") + ")\\b|\\b(Gate|Key) \\d|\\(\\d+-\\d+\\)|\\b(nakshatra|retrograde)\\b");

// Everything on the year page except the six system sections. last: the closing
// section's field ("shift" on the shared page, "differs" on a personal one).
export function checkYearSummary(facts, text, last = "shift") {
  const bad = checkSummary(facts, text, [["title", 1, 10], ["summary", 120, 240], ["try", 4, 25], [last, 30, 90]]);
  const sized = (name, t, lo, hi) => { const n = typeof t === "string" ? words(t) : 0; if (n < lo || n > hi) bad.push(`${name} has ${n} words (${lo}–${hi})`); };
  const chapters = text.chapters || [], turning = text.turning || [], areas = text.areas || {};
  if (chapters.length !== facts.chapters.length) bad.push(`has ${chapters.length} chapters, not ${facts.chapters.length}`);
  chapters.forEach((c, i) => {
    sized(`chapter ${i + 1} title`, c.title, 1, 8); sized(`chapter ${i + 1}`, c.text, 30, 90);
    // A chapter can only talk about its own months.
    const mine = MONTH_NAMES.split("|").slice(facts.chapters[i] ? facts.chapters[i].from - 1 : 0, facts.chapters[i] ? facts.chapters[i].to : 12);
    for (const m of all("\\b(" + MONTH_NAMES + ")\\b", c.text || "")) if (!mine.includes(m)) bad.push(`chapter ${i + 1} mentions ${m}`);
  });
  if (turning.length !== facts.turning.length) bad.push(`has ${turning.length} turning points, not ${facts.turning.length}`);
  turning.forEach((t, i) => sized(`turning point ${i + 1}`, t, 5, 25));
  AREAS.forEach(a => sized(a.label, areas[a.id], 30, 80));
  const prose = [text.title, text.summary, text.try, text[last], ...chapters.flatMap(c => [c.title, c.text]), ...turning, ...AREAS.map(a => areas[a.id])].join("\n");
  bad.push(...checkProse(prose).filter(b => !bad.includes(b)));
  const term = JARGON.exec(prose);
  if (term) bad.push(`uses a technical term outside the system sections ("${term[0]}")`);
  return bad;
}

export function checkYear(y, facts, text) {
  if (!text) return [y + ": no text"];
  return [
    ...checkYearSummary(facts, text).map(b => y + ": " + b),
    ...SYSTEMS.flatMap(s => checkSystem(s.id, facts.systems[s.id], (text.systems || {})[s.id], YEAR_SYSTEM_WORDS).map(b => `${y}: ${s.label} ${b}`)),
  ];
}

// ─── One person's year ───────────────────────────────────────────────────────
// Stricter than the shared pages, because this is read as being about someone.
const NTHS = "first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth";
const ANIMALS = "Rat|Ox|Tiger|Rabbit|Dragon|Snake|Horse|Goat|Monkey|Rooster|Dog|Pig";
const ELEMENTS = "Wood|Fire|Earth|Metal|Water";
const PERSONAL = {
  "western": [["\\b(" + PLANETS + ")\\b", v => v], ["\\b((?:" + NTHS + ") house)\\b", v => v], ["\\b(Ascendant|Midheaven|[Pp]rogressed|[Pp]rofection)\\b", v => v], ["\\b((?:Jupiter|Saturn|Uranus) return)\\b", v => v]],
  "vedic": [["\\b(" + GRAHAS + "|Ketu)\\b", v => v], ["\\b((?:" + NTHS + ") (?:house )?from your Moon)\\b", v => v.replace("house ", "")], ["\\b(Sade Sati|Ashtama Shani|birth star)\\b", v => v]],
  "chinese": [["\\b(" + ANIMALS + ")\\b", v => v], ["\\b((?:Yin|Yang) (?:" + ELEMENTS + "))\\b", v => v], ["\\b(clash|harmony)\\b", v => v]],
  "human-design": [["\\b((?:Manifesting )?Generator|Manifestor|Projector|Reflector)\\b", v => v], ["\\b(Head|Ajna|Throat|Heart|Sacral|Solar Plexus|Spleen|Splenic|Root|Identity)\\b", v => v], ["\\b(" + PLANETS + ")\\b", v => v]],
  "gene-keys": [["\\b(" + PLANETS + ")\\b", v => v], ["\\byour (Life's Work|Evolution|Radiance|Purpose|Attraction|IQ|EQ|SQ|Core|Culture|Pearl)\\b", v => v]],
  "numerology": [["\\b(\\d+) (?:personal )?month\\b", v => v + " month"], ["\\b(?:personal year|year) (\\d)\\b", v => "year " + v]],
};
const VERBS = "meets|crosses|joins|touches|squares|opposes|trines|supports|challenges|presses|tests";
const SENSITIVE = /\b(divorc\w*|pregnan\w*|miscarr\w*|infertil\w*|affair|diagnos\w*|illness(es)?|disease\w*|surger\w*|death|dying|dies|bankrupt\w*|lawsuits?|accidents?|doomed|cursed?)\b/i;
const GROWN_UP = /\b(romance|romantic\w*|sex\w*|lovers?|dating|marriage|married)\b/i;
const PERSONAL_JARGON = new RegExp("\\b(natal|transit\\w*|mahadasha|antardasha|dasha|Day Master|Ascendant|Midheaven|pinnacle|profect\\w*|Sade Sati|personal (?:year|month)|life path)\\b", "i");
const PERSONAL_NAMES = new RegExp("\\b(" + PLANETS + "|Rahu|Ketu|(?:" + ANIMALS + ") (?:year|month))\\b");
const straight = s => String(s).replace(/[\u2018\u2019]/g, "'");

function checkCare(s, facts) {
  const bad = [], hit = SENSITIVE.exec(s), young = facts.age < 18 && GROWN_UP.exec(s);
  if (hit) bad.push(`raises something too sensitive to predict ("${hit[0]}")`);
  if (young) bad.push(`isn't right for someone under 18 ("${young[0]}")`);
  return bad;
}

// One system's section of a personal year, against that system's own facts.
export function checkPersonalSystem(id, facts, text) {
  const t = straight(text || ""), sys = { ...facts.systems[id], facts: facts.systems[id].facts.map(straight) }, known = sys.facts.join("\n");
  // Numerology's shared rules look for the universal year, which isn't in a person's facts.
  const bad = checkSystem(id, sys, t, YEAR_SYSTEM_WORDS, id === "numerology" ? [] : NAMED[id]);
  for (const [re, as] of PERSONAL[id]) for (const v of new Set(all(re, t))) if (!known.toLowerCase().includes(as(v).toLowerCase())) bad.push(`mentions "${v}", which isn't in its facts`);
  for (const n of new Set(all("\\b\\d+\\b", t))) if (+n !== facts.year && !new RegExp("\\b" + n + "\\b").test(known)) bad.push(`uses the number ${n}, which isn't in its facts`);
  // "Saturn squares your Moon" has to be one of the contacts found.
  if (id === "western") for (const [, planet, point] of t.matchAll(new RegExp("\\b(" + PLANETS + ") (?:" + VERBS + ") your (?:natal )?(Sun|Moon|Mercury|Venus|Mars|Ascendant|Midheaven)\\b", "g")))
    if (!sys.facts.some(f => new RegExp("^" + planet + " \\w+ your natal " + point + "\\b").test(f))) bad.push(`says ${planet} reaches your ${point}, which isn't in its facts`);
  return [...new Set(bad.concat(checkCare(t, facts)))];
}

export function checkPersonalSummary(facts, text) {
  const bad = checkYearSummary(facts, text, "differs");
  const prose = [text.title, text.summary, text.try, text.differs, ...(text.chapters || []).flatMap(c => [c.title, c.text]), ...(text.turning || []), ...AREAS.map(a => (text.areas || {})[a.id])].join("\n");
  const term = PERSONAL_JARGON.exec(prose) || PERSONAL_NAMES.exec(prose);
  if (term) bad.push(`uses a technical term outside the system sections ("${term[0]}")`);
  return [...new Set(bad.concat(checkCare(prose, facts)))];
}
