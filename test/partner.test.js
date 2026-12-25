// Partner readings: the Vedic scoring tables, each kind of partner, and the paid gate.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import { parsePartnerInput, partnerReading, partnerTables, coupleDays, datesIn, datesAsked, ChartInputError } from "../server/astro.js";

const you = { system: "vedic", name: "Ava Quill", date: "1990-07-15", time: "14:30", tz: "Australia/Sydney", lat: -33.87, lon: 151.21 };
const them = { name: "Zebedee", date: "1988-02-01", time: "08:00", tz: "Europe/London", lat: 51.5, lon: -0.12 };
const read = (partner, extra = {}) => partnerReading(parsePartnerInput({ chart: you, partner, ...extra }), new Date("2026-11-29T00:00:00Z"));

test("Yoni table: symmetric, 4 for the same animal, 0 for the seven sworn-enemy pairs", () => {
  const { YONI_PTS } = partnerTables("vedic");
  YONI_PTS.forEach((row, i) => { assert.equal(row[i], 4); row.forEach((v, j) => assert.equal(v, YONI_PTS[j][i], `yoni ${i},${j}`)); });
  const zeros = [];
  YONI_PTS.forEach((row, i) => row.forEach((v, j) => { if (v === 0 && i < j) zeros.push([i, j]); }));
  // Horse–Buffalo, Elephant–Lion, Sheep–Monkey, Serpent–Mongoose, Dog–Deer, Cat–Rat, Cow–Tiger
  assert.deepEqual(zeros, [[0, 8], [1, 13], [2, 11], [3, 12], [4, 10], [5, 6], [7, 9]]);
});

test("each nakshatra maps to a yoni and a gana; every animal appears twice except two", () => {
  const { YONI_OF, GANA_OF } = partnerTables("vedic");
  assert.equal(YONI_OF.length, 27); assert.equal(GANA_OF.length, 27);
  assert.deepEqual([0, 1, 2].map(g => GANA_OF.filter(x => x === g).length), [9, 9, 9], "nine nakshatras per gana");
  const counts = Array(14).fill(0); YONI_OF.forEach(y => counts[y]++);
  assert.ok(counts.every(c => c >= 1 && c <= 2));
});

test("person: eight kootas within their maxima, totalling out of 36; the same chart twice scores 28", () => {
  const r = read({ kind: "person", ...them });
  const rows = r.sections[0].rows;
  assert.deepEqual(rows.map(x => x.label), ["Varna", "Vashya", "Tara", "Yoni", "Graha Maitri", "Gana", "Bhakoot", "Nadi"]);
  rows.forEach(x => { const [s, m] = x.value.split(" / ").map(Number); assert.ok(s >= 0 && s <= m); });
  assert.equal(r.score.max, 36);
  assert.equal(r.score.total, rows.reduce((a, x) => a + Number(x.value.split(" / ")[0]), 0));
  // Same Moon: Nadi 0 (same nadi), everything else full or Janma tara → 1+2+3+4+5+6+7+0
  const self = read({ kind: "person", ...you });
  assert.equal(self.score.total, 28);
});

test("business, new moon, full moon and year each give their own sections", () => {
  assert.equal(read({ kind: "business", ...them }).sections.length, 3);
  const nm = read({ kind: "new_moon" }), fm = read({ kind: "full_moon" });
  assert.ok(new Date(nm.when) > new Date("2026-11-29") && new Date(nm.when) < new Date("2027-01-01"));
  assert.ok(fm.sections[0].rows.some(r => r.label === "Sun opposite"));
  const y = read({ kind: "year", year: 2027 });
  assert.equal(y.when.slice(0, 7), "2027-07", "the solar year starts near the birthday");
  assert.ok(y.sections[0].rows.some(r => r.label === "Muntha"));
});

test("moments on any date: the first lunation on or after it, or the sky at a chosen day and time", () => {
  const fm = read({ kind: "full_moon", date: "2027-03-01" });
  assert.equal(fm.when.slice(0, 10), "2027-03-22");
  assert.match(fm.title, /^Full Moon of 22 Mar 2027/);
  const past = read({ kind: "new_moon", date: "2025-01-10" });
  assert.equal(past.when.slice(0, 10), "2025-01-29");
  assert.doesNotMatch(past.title, /next/);
  assert.match(read({ kind: "new_moon" }).title, /the next one/);
  const day = read({ kind: "date", date: "2027-02-14", time: "09:00" });
  assert.equal(day.when, "2027-02-13T22:00:00.000Z", "9am in the chart's own timezone (Sydney)");
  assert.ok(day.sections[0].rows.some(r => r.label === "Tithi"));
  assert.throws(() => parsePartnerInput({ chart: you, partner: { kind: "date" } }), /invalid date/);
  assert.throws(() => parsePartnerInput({ chart: you, partner: { kind: "full_moon", date: "1700-01-01" } }), /invalid date/);
});

test("good days for a couple: one entry per day, Chandrashtama for either rules a day out, best days are good or better", () => {
  const p = parsePartnerInput({ chart: you, partner: { kind: "person", ...them } });
  for (const purpose of ["together", "talk", "begin"]) {
    const g = coupleDays(p, { from: "2026-12-01", days: 30, purpose });
    assert.equal(g.days.length, 30);
    assert.equal(g.days[0].date, "2026-12-01"); assert.equal(g.days[29].date, "2026-12-30");
    g.days.filter(d => d.reasons.some(r => /Chandrashtama/.test(r.text))).forEach(d => assert.equal(d.band, "avoid"));
    g.best.forEach(date => assert.ok(["good", "excellent"].includes(g.days.find(d => d.date === date).band)));
    assert.ok(g.best.length <= 8);
  }
  const begin = coupleDays(p, { from: "2026-12-01", days: 30, purpose: "begin" });
  assert.ok(begin.days.some(d => d.reasons.some(r => /classical nakshatra for unions/.test(r.text))));
  // Weekday is read in the asker's timezone: 1 Dec 2026 is a Tuesday in Sydney.
  assert.equal(begin.days[0].weekday, "Tuesday");
  assert.throws(() => coupleDays(p, { days: 400 }), /invalid range/);
  assert.throws(() => coupleDays(parsePartnerInput({ chart: you, partner: { kind: "new_moon" } }), {}), /person partner/);
});

test("names never reach the prompt; bad input is refused", () => {
  const r = read({ kind: "person", ...them });
  assert.doesNotMatch(r.prompt, /Ava|Quill|Zebedee/);
  assert.throws(() => parsePartnerInput({ chart: you, partner: { kind: "pet" } }), ChartInputError);
  assert.throws(() => parsePartnerInput({ chart: you, partner: { kind: "year", year: 1800 } }), ChartInputError);
  assert.throws(() => parsePartnerInput({ chart: { ...you, system: "natal" }, partner: { kind: "new_moon" } }), /aren't available/);
});

// ── Routes ───────────────────────────────────────────────────────────────────
let mock, server, base, prompts = [], systems = [];
before(async () => {
  mock = http.createServer((req, res) => { let d = ""; req.on("data", c => d += c); req.on("end", () => {
    const b = JSON.parse(d); prompts.push(b.messages[0].content); systems.push(b.system || "");
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ id: "m", type: "message", role: "assistant", model: b.model, usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: "end_turn", content: [{ type: "text", text: "A partner reading." }] }));
  }); });
  await new Promise(r => mock.listen(0, r));
  const port = 24000 + Math.floor(Math.random() * 1000);
  base = "http://localhost:" + port;
  server = spawn(process.execPath, ["server/index.js"], { env: { ...process.env, PORT: String(port), ANTHROPIC_API_KEY: "test", ANTHROPIC_BASE_URL: "http://localhost:" + mock.address().port, AUTH_TEST_TOKENS: "1", PAID_PREVIEW: "0" }, stdio: ["ignore", "pipe", "inherit"] });
  await new Promise(r => server.stdout.on("data", r));
});
after(() => { server.kill(); mock.close(); });
const post = (path, body, token) => fetch(base + path, { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}) }, body: JSON.stringify(body) })
  .then(async r => ({ status: r.status, body: await r.json() }));

test("partner routes are paid-only; the calculation comes back without the prompt", async () => {
  const body = { chart: you, partner: { kind: "person", ...them } };
  assert.equal((await post("/api/partner", body)).status, 401);
  assert.equal((await post("/api/partner", body, "test:u-f:f@example.com:free")).body.error, "paid_required");
  const ok = await post("/api/partner", body, "test:u-p:p@example.com:paid");
  assert.equal(ok.status, 200);
  assert.equal(ok.body.score.max, 36);
  assert.equal(ok.body.prompt, undefined); assert.equal(ok.body.facts, undefined);
  const txt = await post("/api/partner-reading", body, "test:u-p:p@example.com:paid");
  assert.equal(txt.body.text, "A partner reading.");
  assert.match(prompts.at(-1), /Ashtakoota total: [\d.]+ \/ 36/);
  assert.doesNotMatch(prompts.at(-1), /Ava|Zebedee/);
  assert.equal((await post("/api/partner", { chart: you, partner: { kind: "x" } }, "test:u-p:p@example.com:paid")).status, 400);
  // With credits: a partner reading uses 4; reading the same pairing again is free.
  const C = "test:u-pc:pc@example.com:c4";
  assert.equal((await post("/api/partner", body, C)).status, 200, "any paying account sees the calculation");
  assert.equal((await post("/api/partner-reading", body, C)).status, 200);
  assert.equal((await post("/api/partner-reading", body, C)).status, 200, "again: no charge");
  const other = await post("/api/partner-reading", { chart: you, partner: { kind: "full_moon", date: "2027-03-01" } }, C);
  assert.equal(other.status, 402);
  assert.deepEqual([other.body.error, other.body.what, other.body.credits], ["payment_required", "reading", 0]);
});

test("chart chat can talk about the pairing: both charts and the calculated pairing, no names; paid only", async () => {
  const history = [{ role: "user", text: "Where do we get along?" }];
  const body = { chart: you, partner: { kind: "person", ...them }, history };
  assert.equal((await post("/api/chart-chat", body, "test:u-f2:f2@example.com:free")).body.error, "payment_required");
  const r = await post("/api/chart-chat", body, "test:u-p:p@example.com:paid");
  assert.equal(r.status, 200);
  const sys = systems.at(-1);
  assert.match(sys, /about their chart and another person's: You and them/);
  assert.match(sys, /Their chart \(calculated/);
  assert.match(sys, /The other person's chart \(calculated/);
  assert.match(sys, /The pairing, as calculated:\nAshtakoota total/);
  assert.match(sys, /Stay within what the pairing and Vedic astrology can speak to/);
  assert.match(sys, /Don't give generic advice/);
  assert.doesNotMatch(sys, /Ava|Quill|Zebedee/);
  // A moment has no second chart.
  await post("/api/chart-chat", { chart: you, partner: { kind: "full_moon", date: "2027-03-01" }, history }, "test:u-p:p@example.com:paid");
  assert.match(systems.at(-1), /a moment in time \(Full Moon of 22 Mar 2027\)/);
  assert.doesNotMatch(systems.at(-1), /other person's chart/);
  // Without a partner it's the ordinary chart chat.
  await post("/api/chart-chat", { chart: you, history }, "test:u-p:p@example.com:paid");
  assert.doesNotMatch(systems.at(-1), /pairing/);
});

test("good days come up in the pairing chat only when asked about timing", async () => {
  const P = "test:u-p:p@example.com:paid", partner = { kind: "person", ...them };
  const sys = async (...texts) => {
    const history = [];
    texts.forEach((t, i) => { history.push({ role: "user", text: t }); if (i < texts.length - 1) history.push({ role: "assistant", text: "A reply." }); });
    assert.equal((await post("/api/chart-chat", { chart: you, partner, history }, P)).status, 200);
    return systems.at(-1);
  };
  const plain = await sys("Where do we get along?");
  assert.doesNotMatch(plain, /Good days for/);
  assert.match(plain, /Don't suggest specific dates or days unless they ask about timing/);
  assert.match(await sys("Which days are good for a date night?"), /Good days for time together over the next 30 days/);
  assert.match(await sys("When should we move in together?"), /Good days for starting something together over the next 30 days/);
  assert.match(await sys("When can we have the big talk in the next two months?"), /Good days for important conversations over the next 60 days/);
  assert.match(await sys("What are the best days for us?", "And is the weekend any good?"), /Good days for/, "a follow-up keeps the timing");
  assert.doesNotMatch(await sys("What are the best days for us?", "Thanks", "How do we handle money?"), /Good days for/, "older asks drop out");
  // Moments never get good days.
  await post("/api/chart-chat", { chart: you, partner: { kind: "full_moon" }, history: [{ role: "user", text: "Which days are good?" }] }, P);
  assert.doesNotMatch(systems.at(-1), /Good days for/);
  assert.equal((await post("/api/partner-days", { chart: you, partner }, P)).status, 404, "no separate route any more");
});

test("dates in a message: written forms, relative days, the next one coming, impossible dates ignored", () => {
  const today = "2026-11-30";                       // a Monday
  const cases = {
    "Is the 14th auspicious?": ["2026-12-14"], "is 14 Feb good for us": ["2027-02-14"], "What about February 14th 2027?": ["2027-02-14"],
    "is 14/2 ok?": ["2027-02-14"], "2027-02-14 any good?": ["2027-02-14"], "is this Saturday good": ["2026-12-05"],
    "tomorrow ok?": ["2026-12-01"], "is the weekend good for a talk?": ["2026-12-05", "2026-12-06"],
    "Is the 31st of November fine?": [], "is 5 March good?": ["2027-03-05"], "is 30 Nov ok?": ["2026-11-30"],
  };
  for (const [t, want] of Object.entries(cases)) assert.deepEqual(datesIn(t, today), want, t);
  assert.equal(datesAsked([{ role: "user", text: "We met on 5 March 2019" }], today), null, "a date mentioned in passing isn't a question");
  assert.deepEqual(datesAsked([{ role: "user", text: "how about 3 Dec for moving in" }], today), { dates: ["2026-12-03"], purpose: "begin" });
});

test("asking if a date is auspicious checks that date for both people", async () => {
  const P = "test:u-p:p@example.com:paid", partner = { kind: "person", ...them };
  const ask = async text => { await post("/api/chart-chat", { chart: you, partner, history: [{ role: "user", text }] }, P); return systems.at(-1); };
  const s1 = await ask("Is 14 Feb 2027 auspicious for us?");
  assert.match(s1, /The specific dates they asked about, checked for time together/);
  assert.match(s1, /2027-02-14 \(Sunday\): (excellent|good|fair|not ideal|avoid); Moon in /);
  assert.match(s1, /answer for each of those first/);
  const s2 = await ask("Would 2027-03-06 be a good day to get engaged?");
  assert.match(s2, /checked for starting something together/);
  assert.match(s2, /Good days for starting something together/, "an open timing question also gets the best days");
  // Business and moment pairings never get dates.
  await post("/api/chart-chat", { chart: you, partner: { kind: "business", ...them }, history: [{ role: "user", text: "Is 14 Feb auspicious?" }] }, P);
  assert.doesNotMatch(systems.at(-1), /specific dates they asked about/);
});

test("chart and partner chats are kept for paid accounts and can be listed, reopened, imported and deleted", async () => {
  const U = "test:u-keep:keep@example.com:paid", F = "test:u-keepf:kf@example.com:free";
  const auth = t => ({ authorization: "Bearer " + t, "content-type": "application/json" });
  const get = (path, t) => fetch(base + path, { headers: auth(t) }).then(async r => ({ status: r.status, body: await r.json() }));
  const chart = { ...you, place: "Sydney, Australia" }, partner = { kind: "person", ...them, place: "London" };
  const h1 = [{ role: "user", text: "Where do we get along?" }];
  await post("/api/chart-chat", { chart, partner, history: h1 }, U);
  await post("/api/chart-chat", { chart, partner, history: [...h1, { role: "assistant", text: "A partner reading." }, { role: "user", text: "And friction?" }] }, U);
  await post("/api/chart-chat", { chart, history: [{ role: "user", text: "My strengths?" }] }, U);
  let list = (await get("/api/me/chats", U)).body.chats;
  assert.equal(list.length, 2, "one per chart/pairing, updated in place");
  const pair = list.find(c => c.kind === "person");
  assert.equal(pair.messages, 4); assert.equal(pair.lastQuestion, "And friction?");
  assert.match(pair.title, /^You and them · Vedic astrology · Ava Quill$/);
  const full = (await get("/api/me/chats/" + pair.key, U)).body;
  assert.deepEqual(full.messages.map(m => m.role), ["user", "assistant", "user", "assistant"]);
  assert.equal(full.partner.kind, "person"); assert.equal(full.partner.date, them.date);
  // Kept like a saved chart: no place name, coordinates rounded to about 1 km.
  assert.doesNotMatch(JSON.stringify(full), /"place"|Sydney, Australia/);
  const fine = { ...chart, lat: -33.8688, lon: 151.2093 };
  const near = await post("/api/me/chats", { chart: fine, messages: [{ role: "user", text: "Near?" }, { role: "assistant", text: "Yes." }] }, U);
  const kept = (await get("/api/me/chats/" + near.body.key, U)).body.chart;
  assert.deepEqual([kept.lat, kept.lon], [-33.87, 151.21]);
  assert.equal((await post("/api/me/chats", { chart: kept, messages: [{ role: "user", text: "Near?" }, { role: "assistant", text: "Yes." }] }, U)).body.key, near.body.key, "reopened, it's still the same conversation");
  assert.equal((await get("/api/me/chats/" + pair.key, "test:u-other7:o@example.com:paid")).status, 404, "per account");
  // Free accounts: nothing kept, no list.
  assert.equal((await get("/api/me/chats", F)).body.error, "paid_required");
  // Import from a browser tab: kept unless the account has a longer copy; bad shapes refused.
  const msgs = [{ role: "user", text: "Old q" }, { role: "assistant", text: "Old a" }];
  assert.equal((await post("/api/me/chats", { chart, partner, messages: msgs }, U)).body.kept, false, "shorter than the kept copy");
  const fm = { kind: "full_moon", date: "2027-03-01" };
  const imp = await post("/api/me/chats", { chart, partner: fm, messages: msgs }, U);
  assert.equal(imp.body.kept, true);
  assert.equal((await post("/api/me/chats", { chart, messages: [{ role: "assistant", text: "x" }] }, U)).status, 400);
  assert.equal((await get("/api/me/chats", U)).body.chats.length, 3);
  // The same chart with a different place label is the same conversation.
  await post("/api/chart-chat", { chart: { ...chart, place: "Sydney NSW" }, history: [{ role: "user", text: "Again?" }] }, U);
  assert.equal((await get("/api/me/chats", U)).body.chats.length, 3);
  // Delete one, then all.
  await fetch(base + "/api/me/chats/" + imp.body.key, { method: "DELETE", headers: auth(U) });
  assert.equal((await get("/api/me/chats", U)).body.chats.length, 2);
  await fetch(base + "/api/me/chats/all", { method: "DELETE", headers: auth(U) });
  assert.deepEqual((await get("/api/me/chats", U)).body.chats, []);
});
