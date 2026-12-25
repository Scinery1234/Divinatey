// Chart engine on the server. The browser sends birth details; the server
// calculates and renders the chart, so free-tier limits can't be bypassed and
// (later) paid prompts are always built here from recalculated data.
//
// Each system is loaded into its own instance of the shared core, so no system
// can see another system's code, data or state.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "shared", "astro");
const read = f => fs.readFileSync(path.join(dir, f), "utf8");
const CORE = ["core/astronomy.js", "core/tz.js", "core/core.js", "core/month.js"].map(read).join("\n;\n");

export const SYSTEMS = {
  "gene-keys": "genekeys",
  "human-design": "humandesign",
  "natal": "natal",
  "vedic": "vedic",
  "numerology": "numerology",
};

function instantiate(extraSrc, exportsSrc) {
  const win = {};
  const doc = { addEventListener() {}, getElementById() { return null; } };
  // `var SYSTEM` gives core's functions the module's SYSTEM, as window.SYSTEM does in a browser.
  const body = "var SYSTEM;\n" + CORE + "\n;\n" + extraSrc + "\n;\nSYSTEM = window.SYSTEM;\nreturn " + exportsSrc + ";";
  return new Function("window", "document", body)(win, doc);
}

const engines = {};
for (const [id, mod] of Object.entries(SYSTEMS)) {
  engines[id] = instantiate(read(`systems/${mod}.js`),
    "{ SYSTEM, chartBodyHTML, referenceData, toUTC, tzUsable, yearSky }");
}
// One person's year (see personal-forecast.js). Chinese astrology is only used there,
// so it's loaded the first time it's needed.
let chineseEngine = null;
export const yearEngine = id => id === "chinese"
  ? (chineseEngine ||= instantiate(read("systems/chinese.js"), "{ SYSTEM }"))
  : engines[id === "western" ? "natal" : id];
const placeEngine = instantiate(read("core/cities.js"), "{ searchPlaces }");

// Builds the place index (111k places) ahead of the first search.
export function warmPlaces() { placeEngine.searchPlaces("zz"); }

export function searchPlaces(q) {
  return placeEngine.searchPlaces(String(q).slice(0, 80)).slice(0, 12)
    .map(c => ({ label: c.label, tz: c.tz, lat: c.lat, lon: c.lon }));
}

export class ChartInputError extends Error {}

// Validates raw request input. Returns a clean input object or throws ChartInputError.
export function parseChartInput(body) {
  const b = body || {};
  const engine = engines[b.system];
  if (!engine) throw new ChartInputError("unknown system");
  const date = String(b.date || ""), time = String(b.time || "12:00");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new ChartInputError("invalid date");
  const year = +date.slice(0, 4);
  if (year < 1800 || year > 2100 || isNaN(Date.parse(date + "T00:00:00Z"))) throw new ChartInputError("invalid date");
  if (!/^\d{2}:\d{2}$/.test(time) || +time.slice(0, 2) > 23 || +time.slice(3) > 59) throw new ChartInputError("invalid time");
  // Date-only systems (numerology) don't need the birth place; without one, the day is read in UTC.
  const tz = engine.tzUsable(String(b.tz || "")) || (engine.SYSTEM.dateOnly && !b.tz ? "UTC" : null);
  if (!tz) throw new ChartInputError("invalid timezone");
  const name = String(b.name || "").trim().slice(0, 60);
  const inp = { system: b.system, name, date, time, tz };
  // The full name at birth: required by numerology, kept with the person's details for the others.
  const birthName = String(b.birthName || "").replace(/\s+/g, " ").trim();
  if (birthName.length > 100) throw new ChartInputError("invalid birth name");
  if (birthName) inp.birthName = birthName;
  if (engine.SYSTEM.needsBirthName && !/[a-z]/i.test(birthName.normalize("NFD"))) throw new ChartInputError("invalid birth name");
  if (engine.SYSTEM.needsLocation) {
    const lat = Number(b.lat), lon = Number(b.lon);
    if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) throw new ChartInputError("invalid location");
    inp.lat = Math.round(lat * 1e4) / 1e4;
    inp.lon = Math.round(lon * 1e4) / 1e4;
  }
  return inp;
}

// The free limit counts people, not charts: one set of birth details opens all
// systems. (Neither the system, the names nor fine-tuned coordinates count.)
export const chartKey = inp => [inp.date, inp.time, inp.tz].join("|");

function computeChart(inp) {
  const engine = engines[inp.system];
  const utc = engine.toUTC(inp.date, inp.time, inp.tz);
  if (!utc) throw new ChartInputError("invalid time");
  const full = { ...inp, utc };
  const chart = engine.SYSTEM.compute(full);
  chart.input = full;
  return { engine, chart };
}

export const stripInlineHandlers = html => String(html).replace(/\s+on[a-z]+="[^"]*"/gi, "");

export function renderChart(inp) {
  const { engine, chart } = computeChart(inp);
  const R = engine.SYSTEM.reading;
  return {
    system: inp.system,
    title: engine.SYSTEM.title,
    accent: engine.SYSTEM.accent || {},
    // Inline handlers are dropped (the site's content policy blocks them); the app handles those clicks.
    html: stripInlineHandlers(engine.chartBodyHTML(chart)),
    reference: engine.referenceData(chart),
    reading: { title: R.title, sections: R.sections.map(s => ({ id: s.id, icon: s.icon, title: s.title, desc: s.desc, technical: !!s.astroPrompt })) },
  };
}

// The prompt for one guide item (or a tab's overview), built from that item's
// own data only, exactly as the standalone pages do.
// Charts bound for the AI drop the person's name: Claude only ever sees positions and dates.
const forAI = inp => ({ ...inp, name: "" });

export function guidePrompt(inp, tabKey, item) {
  const { engine, chart } = computeChart(forAI(inp));
  const tab = engine.SYSTEM.guide.tabs.find(t => t.key === tabKey);
  if (!tab) throw new ChartInputError("unknown section");
  if (item === "overview") {
    if (!tab.overview) throw new ChartInputError("unknown section");
    return tab.overview(chart);
  }
  const it = tab.items(chart)[Number(item)];
  if (!Number.isInteger(Number(item)) || !it) throw new ChartInputError("unknown item");
  return it.prompt;
}

// The prompt for one reading section, from the chart and today's sky only.
export function readingPrompt(inp, sectionId, technical) {
  const { engine, chart } = computeChart(forAI(inp));
  const sec = engine.SYSTEM.reading.sections.find(s => s.id === Number(sectionId));
  if (!sec || (technical && !sec.astroPrompt)) throw new ChartInputError("unknown section");
  const data = engine.SYSTEM.reading.data(chart);
  return technical ? sec.astroPrompt(data) : sec.prompt(data);
}

// Each system's chat speaks only its own language; nothing from another system is included.
const CHAT_VOICE = {
  "gene-keys": "You are a Gene Keys contemplative guide. Use Gene Keys language: shadow, gift and siddhi, lines, spheres and the Activation, Venus and Pearl sequences.",
  "human-design": "You are a Human Design guide. Use only Human Design concepts: type, strategy, authority, profile, centres, channels, gates and lines.",
  "natal": "You are a thoughtful Western astrologer working with the tropical zodiac and Placidus houses.",
  "vedic": "You are a traditional Jyotish (Vedic astrology) guide working in the sidereal zodiac with the Lahiri ayanamsa. Use only Jyotish concepts.",
  "numerology": "You are a numerologist working in the Pythagorean system. Use only numerology concepts: life path, expression, soul urge, personality, birthday and maturity numbers, pinnacles, challenges and personal year, month and day cycles.",
};
const plain = h => String(h || "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();

// What the chat is told about one chart: its placements and today's transits,
// calculated fresh from the birth details.
export function chartChatContext(inp) {
  inp = forAI(inp);
  const engine = engines[inp.system];
  const utc = engine.toUTC(inp.date, inp.time, inp.tz);
  if (!utc) throw new ChartInputError("invalid time");
  const full = { ...inp, utc };
  const chart = engine.SYSTEM.compute(full);
  chart.input = full;
  const facts = engine.referenceData(chart).map(t =>
    t.name + ":\n" + t.items.map(i => "- " + [i.title, plain(i.code), plain(i.sub), i.role ? "(" + i.role + ")" : ""].filter(Boolean).join(" · ")).join("\n")
  ).join("\n\n");
  const data = engine.SYSTEM.reading.data(chart);
  const now = Object.entries(data).filter(([k, v]) => k !== "name" && typeof v === "string" && /tech|personal|sky|week|dasha|pan/i.test(k))
    .map(([k, v]) => k + ": " + v).join("\n").slice(0, 6000);
  return {
    voice: CHAT_VOICE[inp.system],
    title: engine.SYSTEM.title,
    system: SYSTEM_PLAIN[inp.system],
    name: inp.name,
    facts: facts.slice(0, 12000),
    now,
    today: new Date().toISOString().slice(0, 10),
  };
}

const SYSTEM_PLAIN = { "gene-keys": "Gene Keys", "human-design": "Human Design", "natal": "Natal astrology", "vedic": "Vedic astrology", "numerology": "Numerology" };
const TRANSIT_KEYS = { "gene-keys": ["personalTech"], "human-design": ["personal"], "natal": ["personal"], "vedic": ["personal"], "numerology": ["personal"] };

// A linked chart as short fact cards the divination chat can retrieve from:
// one card per placement (from the chart guide) plus one per current transit.
// Only data: no generated text from any earlier reading.
export function chartFactCards(inp) {
  inp = forAI(inp);
  const { engine, chart } = computeChart(inp);
  const sys = inp.system, cards = [];
  engine.referenceData(chart).forEach(t => t.items.forEach((it, i) => cards.push({
    id: `${sys}:${t.key}:${i}`, system: sys, kind: "chart",
    text: [it.title, plain(it.code), plain(it.sub), it.role ? "(" + it.role + ")" : ""].filter(Boolean).join(" · "),
  })));
  const data = engine.SYSTEM.reading.data(chart);
  (TRANSIT_KEYS[sys] || []).forEach(k => String(data[k] || "").split("\n").map(l => l.trim()).filter(l => l && !/^none$|^no /i.test(l))
    .slice(0, 12).forEach((l, i) => cards.push({ id: `${sys}:now:${i}`, system: sys, kind: "transit", text: "Today: " + l })));
  return { system: sys, label: SYSTEM_PLAIN[sys], name: inp.name, cards };
}

export const systemMeta = () => Object.fromEntries(Object.entries(engines).map(([id, e]) =>
  [id, { title: e.SYSTEM.formTitle, sub: e.SYSTEM.formSub, needsLocation: !!e.SYSTEM.needsLocation,
    needsBirthName: !!e.SYSTEM.needsBirthName, dateOnly: !!e.SYSTEM.dateOnly, partner: !!e.SYSTEM.partner }]));

// ── Partner readings (paid) ───────────────────────────────────────────────────
// Your chart beside another person's, a business's founding chart, or a moment
// (the next New or Full Moon, or a solar year). Systems that support it carry a
// `partner` module; Vedic first. Everything is recalculated here from inputs.
export const PARTNER_KINDS = ["person", "business", "new_moon", "full_moon", "date", "year"];
export const partnerSystems = () => Object.keys(engines).filter(id => engines[id].SYSTEM.partner);

export function parsePartnerInput(body) {
  const b = body || {};
  const you = parseChartInput(b.chart);
  if (!engines[you.system].SYSTEM.partner) throw new ChartInputError("partner readings aren't available for this chart yet");
  const p = b.partner || {};
  const kind = String(p.kind || "");
  if (!PARTNER_KINDS.includes(kind)) throw new ChartInputError("invalid partner kind");
  const out = { you, kind, role: ["bride", "groom"].includes(b.role) ? b.role : "" };
  if (kind === "person" || kind === "business") out.other = parseChartInput({ ...p, system: you.system });
  // Moments: New/Full Moon from a chosen date (default today); a day at a date and time.
  if (kind === "new_moon" || kind === "full_moon" || kind === "date") {
    const date = String(p.date || ""), time = String(p.time || "12:00");
    if (kind === "date" || date) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < "1900-01-01" || date > "2199-12-31") throw new ChartInputError("invalid date");
      if (!/^\d{2}:\d{2}$/.test(time)) throw new ChartInputError("invalid time");
      const at = engines[you.system].toUTC(date, kind === "date" ? time : "00:00", you.tz);
      if (!at) throw new ChartInputError("invalid date");
      out.at = at;
    }
  }
  if (kind === "year") {
    const y = Number(p.year), born = Number(you.date.slice(0, 4));
    if (!Number.isInteger(y) || y < born || y > born + 120) throw new ChartInputError("invalid year");
    out.year = y;
  }
  return out;
}

// The partner reading's facts and sections. Names never reach the prompt: the
// computed charts carry none (forAI), and the module only uses positions.
export function partnerReading(parsed, now = new Date()) {
  const { engine, chart: you } = computeChart(forAI(parsed.you));
  const other = parsed.other ? computeChart(forAI(parsed.other)).chart : null;
  return engine.SYSTEM.partner.read(you, other, parsed.kind, {
    role: parsed.role, year: parsed.year, lat: parsed.you.lat, lon: parsed.you.lon, tz: parsed.you.tz, now,
    from: parsed.kind === "date" ? undefined : parsed.at, at: parsed.at,
  });
}
export const partnerTables = system => engines[system].SYSTEM.partner.tables;

// What the chart chat is told about a pairing: your chart, the other chart (a
// person or business; moments have none), and the calculated pairing facts.
// Facts only, never the written partner reading; names stripped.
// Good days for two people (a person partner), over the coming days.
export function coupleDays(parsed, { from, days = 30, purpose = "together" } = {}) {
  if (parsed.kind !== "person") throw new ChartInputError("good days need a person partner");
  const n = Number(days);
  if (!Number.isInteger(n) || n < 7 || n > 90) throw new ChartInputError("invalid range");
  const start = from || new Intl.DateTimeFormat("en-CA", { timeZone: parsed.you.tz }).format(new Date());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || start < "1900-01-01" || start > "2199-12-31") throw new ChartInputError("invalid date");
  const { engine, chart: you } = computeChart(forAI(parsed.you));
  const other = computeChart(forAI(parsed.other)).chart;
  return engine.SYSTEM.partner.days(you, other, { from: start, days: n, purpose, tz: parsed.you.tz });
}

// Good days are offered only when the person asks about timing. These patterns
// look at their latest message (and the one before, for follow-ups).
const ASKS_TIMING = /\bauspicious\b|\b(good|best|auspicious|lucky|right|ideal|favou?rable|bad|worst)\s+(day|days|date|dates|time|times|timing|week|weeks)\b|\bwhich (day|days|date|dates|week)\b|\bwhat (day|days|date|dates)\b|\bwhen (should|could|can|is|are|would|do|might)\b|\bmuhurt|\btiming\b|\bdate night\b/i;
const purposeOf = t => /\b(wedd|marr|engag|propos|move in|moving in|ceremony|start|begin|launch|travel|trip|holiday|commit|sign)/i.test(t) ? "begin"
  : /\b(talk|conversation|discuss|raise|bring (it|this|that) up|sort (it|this|things) out|argument|apolog)/i.test(t) ? "talk" : "together";
const rangeOf = t => /\b(three|3) months|\b90 days|this year|next few months/i.test(t) ? 90 : /\b(two|2) months|\b60 days|\bmonths\b/i.test(t) ? 60 : 30;
// Specific dates mentioned in a message, resolved against today (YYYY-MM-DD) in
// the asker's time zone: ISO dates, 14/2 or 14/2/2027 (day first), "14 Feb",
// "Feb 14th 2027", "the 14th", weekdays ("this Saturday", "next Friday"),
// "today" and "tomorrow". A date without a year (or month) is the next one coming.
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTH_RE = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const iso = (y, m, d) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : null;
};
export function datesIn(text, today) {
  const t = String(text).toLowerCase(), [ty, tm, td] = today.split("-").map(Number), out = [];
  const next = (m, d, y) => {                       // the next such date on or after today
    if (y) return iso(y, m, d);
    const thisYear = iso(ty, m, d);
    return thisYear && thisYear >= today ? thisYear : iso(ty + 1, m, d);
  };
  const push = v => { if (v && !out.includes(v)) out.push(v); };
  let m;
  const isoRe = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/g;
  while ((m = isoRe.exec(t))) push(iso(+m[1], +m[2], +m[3]));
  const slash = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/g;
  while ((m = slash.exec(t))) push(next(+m[2], +m[1], m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : 0));
  const dm = new RegExp("\\b(\\d{1,2})(?:st|nd|rd|th)?(?: of)? " + MONTH_RE + "\\b(?:,? (\\d{4}))?", "g");
  let named = false;                                // a day-and-month was written, even an impossible one
  while ((m = dm.exec(t))) { named = true; push(next(MONTHS.indexOf(m[2].slice(0, 3)) + 1, +m[1], m[3] ? +m[3] : 0)); }
  const md = new RegExp("\\b" + MONTH_RE + " (\\d{1,2})(?:st|nd|rd|th)?\\b(?:,? (\\d{4}))?", "g");
  while ((m = md.exec(t))) { named = true; push(next(MONTHS.indexOf(m[1].slice(0, 3)) + 1, +m[2], m[3] ? +m[3] : 0)); }
  if (!out.length && !named) {                                 // "the 14th": this month, or next if it's passed
    const th = /\bthe (\d{1,2})(?:st|nd|rd|th)\b/g;
    while ((m = th.exec(t))) { const d = +m[1]; push(iso(ty, tm, d) && iso(ty, tm, d) >= today ? iso(ty, tm, d) : iso(tm === 12 ? ty + 1 : ty, tm === 12 ? 1 : tm + 1, d)); }
  }
  const base = new Date(today + "T12:00:00Z");
  const plus = n => new Date(+base + n * 864e5).toISOString().slice(0, 10);
  if (/\btoday\b|\btonight\b/.test(t)) push(today);
  if (/\btomorrow\b/.test(t)) push(plus(1));
  const wd = /\b(this |next |on )?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)s?\b/g;
  while ((m = wd.exec(t))) {
    let ahead = (DAYS.indexOf(m[2]) - base.getUTCDay() + 7) % 7;
    if (m[1] === "next " && ahead < 7) ahead += ahead === 0 ? 7 : 7;
    push(plus(ahead));
  }
  if (/\b(this |the )?weekend\b/.test(t)) { const sat = (6 - base.getUTCDay() + 7) % 7; push(plus(sat)); push(plus(sat + 1)); }
  return out.slice(0, 5);
}
const ASKS_ABOUT_DATE = /\b(how|what) about\b|\b(auspicious|inauspicious|good|bad|ok|okay|fine|favou?rable|lucky|unlucky|right|ideal|suit|suitable|work|well|avoid|best)\b/i;

export function timingAsked(history) {
  const asks = (Array.isArray(history) ? history : []).filter(m => m && m.role === "user").slice(-2).map(m => String(m.text || ""));
  const hit = asks.slice().reverse().find(t => ASKS_TIMING.test(t));
  return hit ? { purpose: purposeOf(hit), days: rangeOf(hit) } : null;
}
// Specific dates asked about in the latest message (or the one before): {dates, purpose}.
export function datesAsked(history, today) {
  const asks = (Array.isArray(history) ? history : []).filter(m => m && m.role === "user").slice(-2).map(m => String(m.text || ""));
  for (const t of asks.slice().reverse()) {
    const dates = datesIn(t, today);
    if (dates.length && (ASKS_ABOUT_DATE.test(t) || ASKS_TIMING.test(t) || /\?\s*$/.test(t))) return { dates, purpose: purposeOf(t) };
  }
  return null;
}

export function partnerChatContext(parsed, history) {
  const you = chartChatContext(parsed.you);
  const other = parsed.other ? chartChatContext(parsed.other) : null;
  const out = partnerReading(parsed);
  const about = { person: "their chart and another person's", business: "their chart and a business's founding chart" }[parsed.kind]
    || "their chart and a moment in time (" + out.title + ")";
  // For two people who ask about timing, good days are worked out for what they asked.
  let days = null;
  const asked = parsed.kind === "person" && timingAsked(history);
  if (asked) {
    const g = coupleDays(parsed, asked);
    const line = x => `${x.date} (${x.weekday}): ${x.band}; ${x.reasons.map(r => (r.tone === "good" ? "+" : "-") + r.text).join(", ")}`;
    const best = g.best.map(d => g.days.find(x => x.date === d)).sort((a, b) => a.date.localeCompare(b.date));
    const avoid = g.days.filter(x => x.band === "avoid").map(x => x.date + " (" + x.reasons.filter(r => r.tone === "hard").map(r => r.text).join(", ") + ")");
    days = `Good days for ${g.label.toLowerCase()} over the next ${asked.days} days, from ${g.from} (a simplified muhurta read at midday in the asker's time zone: ` +
      `Tara and Chandra Bala for both, tithi, weekday${asked.purpose === "begin" ? ", marriage nakshatras, Venus/Jupiter combustion, Mercury retrograde" : ""}):\n` +
      (best.map(line).join("\n") || "No strongly supported days in this stretch.") + "\nDays to avoid: " + (avoid.slice(0, 12).join("; ") || "none");
  }
  // Specific dates they asked about, each scored for the two of them.
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: parsed.you.tz }).format(new Date());
  const named = parsed.kind === "person" && datesAsked(history, today);
  if (named) {
    const checked = named.dates.filter(d => d >= "1900-01-01" && d <= "2199-12-31").map(d => coupleDays(parsed, { from: d, days: 7, purpose: named.purpose }).days[0]);
    const line = x => `${x.date} (${x.weekday}): ${x.band}; Moon in ${x.moon}, ${x.tithi}; ${x.reasons.map(r => (r.tone === "good" ? "+" : "-") + r.text).join(", ")}`;
    const part = `The specific dates they asked about, checked for ${({ together: "time together", talk: "an important conversation", begin: "starting something together" })[named.purpose]} ` +
      `(bands: excellent, good, fair, not ideal, avoid):\n` + checked.map(line).join("\n");
    days = days ? days + "\n\n" + part : part;
  }
  return { voice: you.voice, system: you.system, title: out.title, about, kind: parsed.kind, you: you.facts, other: other && other.facts, pairing: out.facts, days, today: you.today };
}

// Who a chart chat is about, for keeping it with a paid account: a stable key
// from the recalculated inputs, a title, and what's needed to reopen it.
export function chatIdentity(body) {
  const b = body || {};
  const you = parseChartInput(b.chart);
  const chart = { system: you.system, name: you.name || "", date: you.date, time: you.time, tz: you.tz,
    ...("lat" in you ? { lat: you.lat, lon: you.lon } : {}), ...(you.birthName ? { birthName: you.birthName } : {}),
    place: String((b.chart && b.chart.place) || "").slice(0, 120) };
  let partner = null, role = "", title = SYSTEM_PLAIN[you.system] + (you.name ? " · " + you.name : ""), kind = "chart";
  if (b.partner) {
    const parsed = parsePartnerInput(b);
    kind = parsed.kind; role = parsed.role;
    const p = b.partner;
    partner = { kind };
    if (parsed.other) Object.assign(partner, { date: parsed.other.date, time: parsed.other.time, tz: parsed.other.tz, lat: parsed.other.lat, lon: parsed.other.lon,
      place: String(p.place || "").slice(0, 120) });
    if (parsed.year) partner.year = parsed.year;
    if (parsed.at) Object.assign(partner, { date: String(p.date), ...(kind === "date" ? { time: String(p.time || "12:00") } : {}) });
    title = partnerReading(parsed).title + " · " + SYSTEM_PLAIN[you.system] + (you.name ? " · " + you.name : "");
  }
  const { place, ...forKey } = chart;
  const { place: pPlace, ...partnerKey } = partner || {};
  const key = crypto.createHash("sha256").update(JSON.stringify([forKey, partner ? partnerKey : null, role])).digest("hex").slice(0, 32);
  return { key, chart, partner, role, title, system: you.system, kind };
}
