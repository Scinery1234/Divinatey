// One person's year: the calculations behind it, what an unknown birth time leaves
// out, the checks on the writing, and the preview-only routes. All made-up people.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import { load } from "../scripts/astro/load.mjs";
import { yearEngine, ChartInputError } from "../server/astro.js";
import { freePart, parsePersonInput, personalFacts } from "../server/personal-forecast.js";
import { checkPersonalSummary, checkPersonalSystem } from "../shared/forecast/check.js";
import { AREAS, MONTH_SYSTEMS, THEME_LABELS } from "../shared/forecast/systems.js";

const SYDNEY = { tz: "Australia/Sydney", lat: -33.87, lon: 151.21 }, LONDON = { tz: "Europe/London", lat: 51.5, lon: -0.12 };
const ADA = { year: 2027, date: "1985-06-14", time: "08:20", ...SYDNEY };
const facts = p => personalFacts(parsePersonInput(p));
const has = (f, id, re) => f.systems[id].facts.some(x => re.test(x));

// A repeatable crowd of made-up people.
function crowd(n, seed = 7) {
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pad = x => String(x).padStart(2, "0");
  const places = [SYDNEY, LONDON, { tz: "America/New_York", lat: 40.7, lon: -74 }, { tz: "Asia/Kolkata", lat: 19.07, lon: 72.88 }, { tz: "America/Sao_Paulo", lat: -23.5, lon: -46.6 }];
  return Array.from({ length: n }, (_, i) => ({ year: 2026 + i % 2, date: `${1945 + (rnd() * 65 | 0)}-${pad(1 + (rnd() * 12 | 0))}-${pad(1 + (rnd() * 28 | 0))}`, time: pad(rnd() * 24 | 0) + ":" + pad(rnd() * 60 | 0), ...places[rnd() * 5 | 0] }));
}

test("day pillars match the published 60-day count", () => {
  const { dayPillar } = yearEngine("chinese").SYSTEM.calendar;
  for (const [day, name] of [["2000-01-01", "Earth Horse"], ["1949-10-01", "Wood Rat"], ["1984-02-02", "Fire Tiger"], ["2000-03-01", "Earth Horse"]]) assert.equal(dayPillar(day).name, name, day);
});

test("the slow planets' contacts are where the sky puts them, and none is missed", () => {
  const { tropLon, sdiff } = load("natal"), engine = yearEngine("western"), DAY = 864e5;
  const slow = ["Jupiter", "Saturn", "Uranus", "Neptune", "Pluto"], points = ["Sun", "Moon", "Mercury", "Venus", "Mars", "ASC", "MC"];
  for (const p of crowd(4)) {
    const sky = engine.yearSky(p.year), [y, m, d] = p.date.split("-").map(Number);
    const chart = engine.SYSTEM.compute({ ...p, name: "", utc: engine.toUTC(p.date, p.time, p.tz) });
    const out = engine.SYSTEM.month.personal([chart], { sky, timed: true, born: { y, m, d } });
    for (const b of slow) {
      const half = Array.from({ length: sky.days }, (_, i) => tropLon(b, new Date(sky.start + (i + 0.5) * DAY)));
      for (const k of points) for (const ang of [0, 90, 180]) {
        const to = ang === 90 ? [90, -90] : [ang], off = lon => to.map(a => sdiff(lon, chart.P[k].lon + a));
        const found = out.events.filter(e => e.k.startsWith("touch-" + b + k + ang + "-")).map(e => Math.min(...off(tropLon(b, new Date(e.at))).map(Math.abs)));
        assert.ok(found.every(o => o <= 1.01), `${b} ${ang} ${k} is within a degree`);
        let crossings = 0;
        for (let i = 1; i < half.length; i++) off(half[i]).forEach((v, j) => { const u = off(half[i - 1])[j]; if (Math.abs(v) < 5 && (u < 0) !== (v < 0)) crossings++; });
        // The first and last half days are outside the comparison.
        assert.ok(found.filter(o => o < 0.01).length >= crossings, `${p.date}: ${b} ${ang} ${k}, ${crossings} exact`);
      }
    }
  }
});

test("each system reads the year from the person's own details", () => {
  const f = facts(ADA);
  assert.ok(has(f, "western", /until your birthday is your sixth house .*from your birthday it is your seventh house/), "profections move one house a year: 42 on this birthday");
  assert.ok(has(f, "numerology", /^Personal year 4:/), "June 14 in 2027: 6 + 5 + 2 = 13 = 4");
  assert.ok(has(f, "numerology", /year 4 of your nine-year cycle, which runs from 2024 to 2032/));
  assert.ok(has(f, "chinese", /born in a Wood Ox year/) && has(f, "chinese", /Ox, and the year's Goat are directly opposite/));
  assert.ok(has(f, "vedic", /^Your birth Moon is in \w+ \(\w+\), in the nakshatra \w+/) && has(f, "vedic", /mahadasha/));
  assert.ok(has(f, "human-design", /^Your authority is/) && has(f, "gene-keys", /^Your Life's Work is Key \d+/));
  // Before the pillar year begins in early February, the animal is the year before's.
  assert.ok(has(facts({ ...ADA, date: "1985-01-20" }), "chinese", /born in a Wood Rat year/));
});

test("turning points: at most eight, in order, inside the year, always with the birthday", () => {
  for (const p of crowd(30)) {
    const f = facts(p), at = f.turning.map(t => Date.parse(t.at || t.day + "T12:00Z"));
    assert.ok(f.turning.length >= 2 && f.turning.length <= 8);
    assert.deepEqual(at, [...at].sort((a, b) => a - b));
    assert.ok(f.turning.every(t => (t.at || t.day).startsWith(String(p.year))));
    assert.equal(f.turning.filter(t => t.title === "Your birthday").length, 1);
    assert.equal(f.turning.filter(t => t.free).length, 2);
    assert.ok(f.turning.every(t => t.title === "Your birthday" ? !t.theme : THEME_LABELS[t.theme]), "each says what it's about");
    assert.deepEqual([f.chapters[0].from, f.chapters.at(-1).to, f.chapters.length], [1, 12, 4]);
  }
  assert.equal(facts({ ...ADA, date: "1988-02-29" }).turning.find(t => t.title === "Your birthday").day, "2027-02-28");
});

test("no birth time: nothing that needs one is claimed", () => {
  for (const p of crowd(12)) {
    const f = facts({ ...p, timeUnknown: true });
    assert.equal(f.timed, false); assert.equal(f.pace, null);
    assert.ok(!has(f, "western", /house|Ascendant|Midheaven|profection/), "no houses or angles");
    assert.ok(f.turning.every(t => !/house|Ascendant|Midheaven/.test(t.title)));
    // Whatever is stated about the chart itself is true at any hour of the day.
    for (const time of ["03:10", "09:45", "20:30"]) for (const [id, re] of [["western", /^Your natal/], ["vedic", /^Your birth Moon/], ["human-design", /^You(r authority)? (is|are)/], ["gene-keys", /^Your (Life's Work|Purpose)/], ["chinese", /^You(r Day Master| were born)/]]) {
      const known = facts({ ...p, time }).systems[id].facts;
      f.systems[id].facts.filter(x => re.test(x)).forEach(x => assert.ok(known.includes(x), `${p.date} ${time}: ${x}`));
    }
  }
});

test("quieter and fuller years are each about a quarter of people", () => {
  const paces = crowd(160, 23).map(p => facts(p).pace), share = k => paces.filter(x => x === k).length / paces.length;
  for (const k of ["quiet", "full"]) assert.ok(share(k) > 0.14 && share(k) < 0.38, k + " " + share(k));
});

test("bad input is refused, and a name is never kept", () => {
  for (const bad of [{ year: 2031 }, { year: "x" }, { date: "1985-02-30" }, { date: "2027-01-01" }, { date: "1899-01-01" }, { time: "" }, { time: "25:00" }, { tz: "Mars/Base" }, { lat: 200 }])
    assert.throws(() => parsePersonInput({ ...ADA, ...bad }), ChartInputError, JSON.stringify(bad));
  assert.throws(() => parsePersonInput(null), ChartInputError);
  assert.doesNotMatch(JSON.stringify(parsePersonInput({ ...ADA, name: "Quillon" })), /Quillon/);
});

test("the free part gives away the theme, the months and two turning points only", () => {
  const f = facts(ADA), free = freePart(f);
  assert.deepEqual(Object.keys(free).sort(), ["lead", "leadVoices", "more", "pace", "strip", "timed", "turning", "year"]);
  assert.equal(free.turning.length, 2); assert.equal(free.more, f.turning.length - 2);
});

test("the checks catch what a person's facts don't support", () => {
  const f = facts(ADA), fill = " " + Array(60).fill("gently").join(" ") + ".";
  const bad = (id, t, g = f) => checkPersonalSystem(id, g, t + fill).join(" | ");
  assert.equal(bad("western", "Saturn squares your Ascendant and Pluto squares your Venus."), "");
  assert.match(bad("western", "Saturn squares your Moon."), /Saturn reaches your Moon/);
  assert.match(bad("western", "Your eleventh house is busy."), /eleventh house/);
  assert.match(bad("western", "This is your Saturn return."), /Saturn return/);
  assert.match(bad("vedic", "Venus's period opens."), /Venus/);
  assert.match(bad("chinese", "The Tiger is near."), /Tiger/);
  assert.match(bad("human-design", "As a Projector, wait."), /Projector/);
  assert.equal(bad("numerology", "This is a 4 year, year 4 of nine, and June is your 1 month."), "");
  assert.match(bad("numerology", "This is a 6 year."), /number 6/);
  assert.match(bad("gene-keys", "Key 42 lights your Culture."), /Culture/);
  for (const w of ["divorce", "a diagnosis", "bankruptcy", "an accident"]) assert.match(bad("numerology", `There may be ${w}.`), /too sensitive/, w);
  const child = { ...f, age: 12 };
  assert.match(bad("numerology", "Time for romance.", child), /under 18/); assert.equal(bad("numerology", "Time for romance."), "");

  const n = (k, w = "gently") => Array(k).fill(w).join(" ") + ".";
  const page = (patch = {}) => ({ lead: f.lead, title: "A year to speak", summary: n(170), try: n(8), differs: n(50), chapters: f.chapters.map(() => ({ title: "Slow start", text: n(50) })), turning: f.turning.map(() => n(10)), areas: Object.fromEntries(AREAS.map(a => [a.id, n(50)])), ...patch });
  assert.deepEqual(checkPersonalSummary(f, page()), []);
  assert.match(checkPersonalSummary(f, page({ differs: "Saturn " + n(50) })).join(), /technical term .*Saturn/);
  assert.match(checkPersonalSummary(f, page({ differs: "Your personal year " + n(50) })).join(), /personal year/);
  assert.match(checkPersonalSummary(f, page({ lead: "care" })).join(), /leads with "care"/);
  assert.match(checkPersonalSummary(f, page({ turning: [] })).join(), /turning points/);
});

// ── Routes, against a mock Anthropic API ─────────────────────────────────────
let mock, server, base, token, seen = [], reply = null;
const words = n => Array(n).fill("gently").join(" ") + ".";
const good = b => Object.fromEntries(b.output_config.format.schema.required.map(k => [k, k === "text" ? words(80) : k === "summary" ? words(170) : /title|try|^turning/.test(k) ? words(7) : words(50)]));
before(async () => {
  mock = http.createServer((req, res) => { let d = ""; req.on("data", c => d += c); req.on("end", () => {
    const b = JSON.parse(d); seen.push({ system: b.system, content: b.messages[0].content });
    const r = (reply && reply(b)) || { json: good(b) };
    res.statusCode = r.status || 200; res.setHeader("content-type", "application/json");
    res.end(JSON.stringify(r.status ? { type: "error", error: { type: "invalid_request_error", message: "no" } } : { id: "m", type: "message", role: "assistant", model: b.model, usage: { input_tokens: 10, output_tokens: 5 }, stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(r.json) }] }));
  }); });
  await new Promise(r => mock.listen(0, r));
  const port = 26000 + Math.floor(Math.random() * 900);
  base = "http://localhost:" + port;
  server = spawn(process.execPath, ["server/index.js"], { env: { ...process.env, PORT: String(port), ANTHROPIC_API_KEY: "test", ANTHROPIC_BASE_URL: "http://localhost:" + mock.address().port, AUTH_TEST_TOKENS: "1", PREVIEW_PASSWORD: "test-password", PERSONAL_FORECASTS_PER_10MIN: "50", SUPABASE_URL: "", SUPABASE_SERVICE_ROLE_KEY: "", SUPABASE_SERVICE_KEY: "" }, stdio: ["ignore", "pipe", "ignore"] });
  await new Promise(r => server.stdout.once("data", r));
  token = (await call("POST", "/api/preview/unlock", { password: "test-password" }, null)).body.token;
});
after(() => { server.kill(); mock.close(); });
const call = (method, path, body, t = token) => fetch(base + path, { method, headers: { "content-type": "application/json", ...(t === undefined ? {} : { "x-paid-preview": "1", ...(t ? { "x-preview-token": t } : {}) }) }, ...(body ? { body: JSON.stringify(body) } : {}) })
  .then(async r => ({ status: r.status, body: await r.json() }));
async function written(id) {
  for (let i = 0; i < 100; i++) { const r = await call("GET", "/api/personal-forecast/write/" + id); if (r.body.status !== "writing") return r; await new Promise(s => setTimeout(s, 40)); }
  throw new Error("never finished");
}

test("outside the preview there is no personal forecast", async () => {
  const open = (m, p, b) => fetch(base + p, { method: m, headers: { "content-type": "application/json" }, ...(b ? { body: JSON.stringify(b) } : {}) });
  for (const p of ["/api/personal-forecast", "/api/personal-forecast/write"]) assert.equal((await open("POST", p, ADA)).status, 404, p);
  assert.equal((await open("GET", "/api/personal-forecast/write/x")).status, 404);
  assert.equal((await call("POST", "/api/personal-forecast", ADA, "")).status, 401, "the preview needs its password");
  assert.equal(seen.length, 0);
});

test("the free part costs no AI, and bad details are refused", async () => {
  const r = await call("POST", "/api/personal-forecast", ADA);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, JSON.parse(JSON.stringify(freePart(facts(ADA)))));
  assert.equal((await call("POST", "/api/personal-forecast", { ...ADA, date: "nope" })).status, 400);
  assert.equal(seen.length, 0);
});

test("writing: systems kept apart, no birth details sent, bad text retried", async () => {
  seen = [];
  let slipped = false;
  reply = b => !slipped && /You write the Western astrology section/.test(b.system) && (slipped = true) ? { json: { text: "Your Saturn return is here. " + words(70) } } : null;
  const start = await call("POST", "/api/personal-forecast/write", { ...ADA, name: "Quillon" });
  assert.equal(start.status, 200); assert.equal(start.body.of, 7);
  const r = await written(start.body.id);
  assert.equal(r.body.status, "ready"); assert.equal(r.body.done, 7);
  assert.deepEqual(Object.keys(r.body.text.systems).sort(), MONTH_SYSTEMS.map(s => s.id).sort());
  assert.equal(r.body.text.chapters.length, 4); assert.equal(r.body.text.turning.length, r.body.facts.turning.length);
  assert.equal(seen.length, 8, "six systems, one retry, one combined");
  assert.match(seen.find(s => /last attempt/.test(s.content)).content, /Saturn return/);
  for (const s of seen) assert.doesNotMatch(s.system + s.content, /Quillon|1985|06-14|14 June|08:20|Sydney|Australia\/|33\.87|151\.2/);
  const mine = facts(ADA);
  for (const s of seen.filter(x => /^You write the .* section/.test(x.system))) {
    const id = MONTH_SYSTEMS.find(m => s.system.includes("You write the " + m.label + " section")).id;
    for (const other of MONTH_SYSTEMS) if (other.id !== id) mine.systems[other.id].facts.forEach(f => assert.ok(!s.content.includes(f), `${id} was sent ${other.id}'s "${f}"`));
  }
  // Asking again doesn't write it again.
  const again = await call("POST", "/api/personal-forecast/write", ADA);
  assert.equal(again.body.id, start.body.id); assert.equal(again.body.status, "ready"); assert.equal(seen.length, 8);
  // …and it comes back with the words, so the page has something to show.
  assert.deepEqual(again.body.text, r.body.text); assert.deepEqual(again.body.facts, r.body.facts);
  reply = null;
});

test("a failure is reported, and trying again only writes what's missing", async () => {
  seen = [];
  const p = { ...ADA, date: "1990-03-02" };
  reply = b => /You write the Vedic astrology section/.test(b.system) ? { status: 400 } : null;
  const first = await call("POST", "/api/personal-forecast/write", p), r = await written(first.body.id);
  assert.equal(r.status, 502);
  reply = null;
  const before = seen.length, second = await call("POST", "/api/personal-forecast/write", p);
  assert.equal((await written(second.body.id)).body.status, "ready");
  assert.equal(seen.length - before, 2, "Vedic and the combined part");
  assert.equal((await call("GET", "/api/personal-forecast/write/unknown")).status, 404);
});
