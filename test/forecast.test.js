// The /forecast pages: sky dates, the Chinese calendar, the counting of agreement,
// the stored text for the year and its months, and that the pages stay unlisted.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { spawn } from "node:child_process";
import { load } from "../scripts/astro/load.mjs";
import { SYSTEMS, VOICES, compare } from "../scripts/forecast/compute.mjs";
import { checkMonth, checkSystem, checkYear } from "../shared/forecast/check.js";
import { AREAS, THEME_LABELS, areaMonths, themeStrip } from "../shared/forecast/systems.js";

const YEARS = [2026, 2027];
const read = (y, kind) => JSON.parse(fs.readFileSync(new URL(`../shared/forecast/${y}.${kind}.json`, import.meta.url)));
const facts = Object.fromEntries(YEARS.map(y => [y, read(y, "facts")]));
const text = Object.fromEntries(YEARS.map(y => [y, read(y, "text")]));
const all = YEARS.flatMap(y => facts[y].events);
const days = re => [...new Set(all.filter(e => re.test(e.title)).map(e => (e.at || e.day).slice(0, 10)))].filter(d => /^202[67]/.test(d));

test("eclipses, retrogrades and sign changes fall on the published dates (UTC)", () => {
  assert.deepEqual(days(/solar eclipse/), ["2026-02-17", "2026-08-12", "2027-02-06", "2027-08-02"]);
  assert.deepEqual(days(/lunar eclipse/), ["2026-03-03", "2026-08-28", "2027-02-20", "2027-07-18", "2027-08-17"]);
  assert.deepEqual(days(/^Mercury turns retrograde/), ["2026-02-26", "2026-06-29", "2026-10-24", "2027-02-09", "2027-06-10", "2027-10-07"]);
  assert.deepEqual(days(/^Venus turns retrograde/), ["2026-10-03"]);
  assert.deepEqual(days(/^Mars turns retrograde/), ["2027-01-10"]);
  assert.deepEqual(days(/^Saturn conjunction Neptune/), ["2026-02-20"]);
  assert.deepEqual(days(/^Jupiter enters Leo/), ["2026-06-30"]);
});

test("Chinese festivals and pillars", () => {
  const { festivals } = load("chinese").SYSTEM.calendar;
  const day = (y, re) => festivals(y).find(f => re.test(f.name)).day;
  // 2027 follows the Hong Kong Observatory: the New Moon is at 23:56 on 6 February in China.
  assert.deepEqual(YEARS.map(y => day(y, /Lunar New Year/)), ["2026-02-17", "2027-02-06"]);
  assert.deepEqual(YEARS.map(y => day(y, /Dragon Boat/)), ["2026-06-19", "2027-06-09"]);
  assert.deepEqual(YEARS.map(y => day(y, /Mid-Autumn/)), ["2026-09-25", "2027-09-15"]);
  assert.deepEqual(YEARS.map(y => day(y, /Double Ninth/)), ["2026-10-18", "2027-10-08"]);
  const has = (key, s) => assert.ok(facts[key.slice(0, 4)].months[key].systems.chinese.facts.some(f => f.startsWith(s)), key + " " + s);
  has("2026-01", "Wood Snake year"); has("2026-01", "Earth Ox month");
  has("2026-02", "Fire Horse year"); has("2026-02", "Metal Tiger month");
  has("2026-08", "Fire Monkey month"); has("2026-12", "Metal Rat month");
  has("2027-01", "Metal Ox month"); has("2027-02", "Fire Goat year");
});

test("the lunar calendar matches Node's own, apart from the month that starts at midnight", () => {
  const { lunarDate } = load("chinese").SYSTEM.calendar;
  const f = new Intl.DateTimeFormat("en-u-ca-chinese", { timeZone: "UTC", month: "numeric", day: "numeric" });
  const off = [];
  for (let t = Date.UTC(2023, 0, 1); t < Date.UTC(2030, 0, 1); t += 864e5) {
    const iso = new Date(t).toISOString().slice(0, 10), x = lunarDate(iso);
    const p = Object.fromEntries(f.formatToParts(new Date(t)).map(q => [q.type, q.value]));
    if (p.month + "/" + p.day !== x.month + (x.leap ? "bis" : "") + "/" + x.day) off.push(iso);
  }
  // Node's calendar approximates the New Moon and puts that one just past midnight.
  assert.ok(off.every(d => d >= "2027-02-06" && d <= "2027-03-07"), off.join(" "));
});

test("agreement counts voices, and Human Design with Gene Keys is one voice", () => {
  const t = (theme, score = 2) => ({ theme, score, why: ["x"] });
  const make = o => Object.fromEntries(SYSTEMS.map(s => [s.id, { facts: [], themes: o[s.id] || [] }]));
  assert.equal(VOICES.length, 5);
  assert.deepEqual(compare(make({ "human-design": [t("growth")], "gene-keys": [t("growth")] })), { shared: [], pull: null });
  assert.deepEqual(compare(make({ "human-design": [t("growth")], "gene-keys": [t("growth")], western: [t("growth")] })).shared,
    [{ theme: "growth", voices: 2, systems: ["western", "human-design", "gene-keys"] }]);
  // Both sides of a pull need more than one voice between them.
  assert.equal(compare(make({ vedic: [t("change"), t("foundations")] })).pull, null);
  assert.deepEqual(compare(make({ vedic: [t("change")], chinese: [t("foundations")] })).pull.map(p => p.theme), ["change", "foundations"]);
});

test("all 24 months are written, and the text is supported by the facts", () => {
  for (const y of YEARS) {
    assert.equal(Object.keys(text[y]).length, 13);            // twelve months and the year
    for (const [key, f] of Object.entries(facts[y].months)) {
      assert.deepEqual(checkMonth(key, f, text[y][key]), []);
      for (const s of SYSTEMS) for (const t of f.systems[s.id].themes) assert.ok(THEME_LABELS[t.theme], t.theme);
    }
  }
});

test("the checker catches unsupported text", () => {
  const f = facts[2026].months["2026-08"], good = text[2026]["2026-08"];
  const pad = " This is a quiet stretch for looking at what you have and deciding what still matters to you now.";
  assert.match(checkSystem("western", f.systems.western, "The Moon is in Scorpio." + pad).join(), /Scorpio/);
  // Aries is in the facts (Saturn is there), but the New Moon isn't.
  assert.match(checkSystem("western", f.systems.western, "The New Moon falls in Aries." + pad).join(), /New Moon in Aries/);
  assert.match(checkSystem("western", f.systems.western, "Jupiter enters Virgo." + pad).join(), /Jupiter enters Virgo/);
  assert.match(checkSystem("vedic", f.systems.vedic, "The Full Moon in Ashlesha." + pad).join(), /Full Moon in Ashlesha/);
  assert.match(checkSystem("gene-keys", f.systems["gene-keys"], "The New Moon falls in Key 55." + pad).join(), /New Moon in Key 55/);
  assert.match(checkSystem("vedic", f.systems.vedic, "The eclipse is on 12 August." + pad).join(), /date/);
  assert.match(checkSystem("chinese", f.systems.chinese, "A Water Rat month." + pad).join(), /Water Rat/);
  assert.match(checkSystem("numerology", f.systems.numerology, "The nakshatra is Ashlesha." + pad).join(), /vedic/);
  assert.match(checkMonth("2026-08", f, { ...good, lead: "care" }).join(), /strongest shared theme/);
  assert.match(checkMonth("2026-08", f, { ...good, summary: good.summary + " Four of the systems agree." }).join(), /how many systems/);
});

test("the year is read from slow cycles, not added up from the months", () => {
  const lead = y => facts[y].annual.shared.map(s => [s.theme, s.voices]);
  assert.deepEqual(lead(2026)[0], ["beginnings", 3]);
  assert.ok(lead(2027).every(([, n]) => n === 2));            // no runaway theme
  for (const y of YEARS) {
    const { systems, shared, pull, before } = facts[y].annual;
    assert.deepEqual({ shared, pull }, compare(systems));
    assert.equal(before.year, y - 1);
    // Moons and quick signs belong to the months.
    assert.ok(!systems.western.facts.some(f => /^(New|Full) Moon|Mercury|Sun enters/.test(f)));
  }
  const strip = themeStrip(facts[2026].months), totals = Object.entries(strip).map(([t, n]) => [t, n.reduce((a, b) => a + b, 0)]).sort((a, b) => b[1] - a[1]);
  assert.notEqual(totals[0][0], "beginnings");                 // what adding up would have said
});

test("years start when each system says they do", () => {
  const starts = (y, id) => facts[y].annual.systems[id].starts.map(s => (s.at || s.day).slice(0, 10));
  assert.deepEqual(starts(2027, "chinese"), ["2027-02-04", "2027-02-06"]);
  assert.deepEqual(starts(2026, "chinese"), ["2026-02-03", "2026-02-17"]);
  assert.deepEqual(starts(2026, "vedic"), ["2026-03-19"]);     // Parabhava
  assert.deepEqual(starts(2027, "vedic"), ["2027-04-06"]);     // Plavanga
  assert.deepEqual(starts(2027, "human-design"), starts(2027, "gene-keys"));
  assert.ok(facts[2027].annual.systems.vedic.facts.some(f => f.includes("Plavanga")));
  assert.ok(facts[2027].annual.systems.numerology.facts[0].startsWith("Universal year 11/2:"));
});

test("chapters cover the year, turning points are real events, and areas name their strongest months", () => {
  for (const y of YEARS) {
    const { chapters, turning } = facts[y].annual;
    assert.equal(chapters[0].from, 1); assert.equal(chapters.at(-1).to, 12);
    chapters.forEach((c, i) => { assert.ok(c.to - c.from >= 1 && c.to - c.from <= 4); if (i) assert.equal(c.from, chapters[i - 1].to + 1); });
    assert.equal(turning.length, 8);
    for (const t of turning) assert.ok(facts[y].events.some(e => e.title === t.title && (e.at || e.day) === (t.at || t.day)), t.title);
    const strip = themeStrip(facts[y].months), names = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    for (const a of AREAS) {
      const best = areaMonths(strip, a);
      assert.ok(best.length >= 1 && best.length <= 3);
      for (const m of best) assert.ok(text[y].year.areas[a.id].includes(names[m - 1]), `${y} ${a.label}: ${names[m - 1]}`);
    }
  }
  const counts = Object.values(themeStrip(facts[2026].months)).flat();
  assert.ok(Math.max(...counts) <= VOICES.length);
  assert.equal(themeStrip(facts[2026].months).growth[5], 5);   // June 2026
});

test("the year text is supported by the facts, and the checker catches it when it isn't", () => {
  for (const y of YEARS) assert.deepEqual(checkYear(y, facts[y].annual, text[y].year), []);
  const f = facts[2027].annual, bad = fn => { const t = structuredClone(text[2027].year); fn(t); return checkYear(2027, f, t).join(); };
  assert.match(bad(t => { t.lead = "care"; }), /strongest shared theme/);
  assert.match(bad(t => { t.chapters.pop(); }), /3 chapters, not 4/);
  assert.match(bad(t => { t.chapters[0].text += " Then August arrives."; }), /chapter 1 mentions August/);
  assert.match(bad(t => { t.turning[0] = "Mars in Virgo asks for care this month."; }), /technical term/);
  assert.match(bad(t => { t.systems.western += " Saturn enters Leo."; }), /Saturn enters Leo/);
  assert.match(bad(t => { t.systems.chinese += " A Metal Monkey month."; }), /Metal Monkey/);
  assert.equal(bad(t => { t.systems.western += " Jupiter enters Virgo."; }), "");      // supported by its path
});

test("the homepage links to a person's own year, and nothing public links to the year for everyone", () => {
  const src = f => fs.readFileSync(new URL("../" + f, import.meta.url), "utf8");
  const home = src("src/components/Home.jsx");
  assert.match(home, /onChart\("forecast\/you\/" \+ year\)/);
  assert.doesNotMatch(home, /["'/]forecast(?!\/you\/|-years\.js)/i);
  for (const f of ["src/components/ChartScreen.jsx", "src/components/common.jsx", "src/components/AccountScreen.jsx", "src/content.js", "index.html"])
    assert.doesNotMatch(src(f), /["'/]forecast/i, f);
  const pub = new URL("../public/", import.meta.url);
  for (const f of fs.readdirSync(pub, { recursive: true })) if (/\.(txt|xml|html|json)$/.test(f)) assert.doesNotMatch(fs.readFileSync(new URL(f, pub), "utf8"), /\/forecast/, f);
});

test("search engines are told not to list /forecast, and only /forecast", async () => {
  const port = 19000 + Math.floor(Math.random() * 900);
  const server = spawn(process.execPath, ["server/index.js"], { env: { ...process.env, PORT: String(port), ANTHROPIC_API_KEY: "test", SUPABASE_URL: "", SUPABASE_SERVICE_ROLE_KEY: "", SUPABASE_SERVICE_KEY: "" }, stdio: ["ignore", "pipe", "inherit"] });
  try {
    await new Promise(r => server.stdout.once("data", r));
    const tag = async p => (await fetch(`http://localhost:${port}${p}`)).headers.get("x-robots-tag");
    for (const p of ["/forecast", "/forecast/2027", "/forecast/2027/03", "/Forecast/", "/preview/forecast/2027"]) assert.equal(await tag(p), "noindex, nofollow", p);
    for (const p of ["/", "/natal", "/forecasting"]) assert.equal(await tag(p), null, p);
  } finally { server.kill(); }
});

// The writer against a mock Anthropic API.
test("the writer keeps systems apart, retries bad text and leaves finished months alone", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "months-"));
  const seen = [];
  const filler = " This month asks for patience with small things, honest talk with the people near you, and time to rest before you decide anything large.";
  const mock = http.createServer((req, res) => {
    let data = "";
    req.on("data", c => data += c);
    req.on("end", () => {
      const b = JSON.parse(data), content = b.messages[0].content;
      seen.push({ system: b.system, content });
      const again = content.includes("Your last attempt");
      const words = n => Array(n).fill("gently").join(" ") + ".";
      const yearly = () => Object.fromEntries(b.output_config.format.schema.required.map(k => [k, k === "summary" ? words(170) : /title|try|turning/.test(k) ? words(6) : words(50)]));
      const out = content.includes("Year sections already written") ? yearly()
        : content.includes("System:") && content.startsWith("Year:") ? { text: words(80) }
        : content.includes("Sections already written")
        ? { title: "A steady month", summary: (filler + filler + filler).trim(), try: "Take one short walk without your phone today." }
        : { text: "Go gently." + filler + (content.includes("System: Numerology") && !again ? " It peaks on 4 March." : "") };
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ id: "m", type: "message", role: "assistant", model: b.model, stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: "text", text: JSON.stringify(out) }] }));
    });
  });
  await new Promise(r => mock.listen(0, r));
  const kept = { "2026-01": { lead: "kept", title: "Kept", summary: "Kept." } };
  fs.writeFileSync(path.join(dir, "2026.text.json"), JSON.stringify(kept));
  fs.writeFileSync(path.join(dir, "2026.facts.json"), JSON.stringify(facts[2026]));
  const run = () => new Promise(done => {
    const p = spawn(process.execPath, ["scripts/forecast/write.mjs", "2026"], { env: { ...process.env, FORECAST_DIR: dir, ANTHROPIC_API_KEY: "test", ANTHROPIC_BASE_URL: "http://localhost:" + mock.address().port } });
    let log = "";
    p.stdout.on("data", d => log += d); p.stderr.on("data", d => log += d);
    p.on("close", code => done({ code, log }));
  });
  try {
    const { code, log } = await run();
    assert.equal(code, 0, log);
    const out = JSON.parse(fs.readFileSync(path.join(dir, "2026.text.json")));
    assert.deepEqual(Object.keys(out), ["year", ...Object.keys(facts[2026].months)]);
    assert.deepEqual(checkYear(2026, facts[2026].annual, out.year), []);
    assert.deepEqual(out["2026-01"], kept["2026-01"]);
    for (const k of Object.keys(out).slice(2)) assert.deepEqual(checkMonth(k, facts[2026].months[k], out[k]), []);
    // 11 months × (6 systems + 1 retry for the dated text + 1 summary), then the year: 6 + 1
    assert.equal(seen.length, 11 * 8 + 7);
    const western = seen.filter(s => s.content.includes("System: Western"));
    assert.equal(western.length, 12);
    for (const s of western) assert.doesNotMatch(s.content, /nakshatra|Gate \d|Key \d|Universal month|Four Pillars/);
    seen.length = 0;
    assert.equal((await run()).code, 0);
    assert.equal(seen.length, 0);
  } finally { mock.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
