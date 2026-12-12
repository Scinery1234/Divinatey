// Runs the real server against a mock Anthropic API to check the request
// shape and the endpoints' handling of responses.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";

const requests = [];
let mock, server, base;

function reply(body) {
  const fmt = body.output_config && body.output_config.format;
  const content = body.messages[0].content;
  let text = "A warm reply. What do you notice?";
  if (fmt && content.includes("Return the ids") && content.includes("ONLYHD")) {
    const ids = [...content.matchAll(/^(human-design:[a-z0-9]+:\d+) \|/gm)].map(m => m[1]).slice(0, 5);
    return { stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ ids }) }] };
  }
  if (fmt && content.includes("Return the ids")) {
    const ids = [...content.matchAll(/^([a-z-]+:[a-z0-9]+:\d+) \|/gm)].map(m => m[1]);
    return { stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ ids: [ids[0], ids.find(i => i.includes(":now:")) || ids[1]] }) }] };
  }
  if (fmt && content.includes("used: for each fact")) {
    const id = (/^([a-z-]+:[a-z0-9]+:\d+) \|/m.exec(content) || [])[1];
    return { stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ draw: "d", chart: "c", fit: "f", core: "core insight",
      used: [{ id, plain: "how you make decisions (Human Design)" }, { id: "made:up:9", plain: "invented" }] }) }] };
  }
  if (!fmt && content.startsWith("The person asked:")) return { stop_reason: "end_turn", content: [{ type: "text", text: "Polished reply. What do you notice?" }] };
  if (fmt) {
    if (content.startsWith("Hexagram")) text = JSON.stringify({ primary: "p", lines: "", resulting: "r" });
    else if (content.startsWith("Seven")) {
      const pos = [...content.matchAll(/^- (.+?): /gm)].map(m => m[1]).reverse();
      text = JSON.stringify({ cards: pos.map(p => ({ pos: p, card: "x", insight: "insight for " + p })) });
    } else text = JSON.stringify({ synthesis: "s", invitation: "i" });
  }
  if (content.includes("REFUSE")) return { stop_reason: "refusal", content: [] };
  return { stop_reason: "end_turn", content: [{ type: "text", text }] };
}

before(async () => {
  mock = http.createServer((req, res) => {
    let data = "";
    req.on("data", c => data += c);
    req.on("end", () => {
      const body = JSON.parse(data);
      requests.push({ headers: req.headers, body });
      // Simulate an API key that can't use the fast model.
      if (/haiku/.test(body.model) && JSON.stringify(body.messages).includes("FASTDOWN")) {
        res.statusCode = 404; res.setHeader("content-type", "application/json");
        return res.end(JSON.stringify({ type: "error", error: { type: "not_found_error", message: "model: " + body.model } }));
      }
      // Simulate an account that has run out of credit.
      if (JSON.stringify(body.messages).includes("NOCREDIT")) {
        res.statusCode = 400; res.setHeader("content-type", "application/json");
        return res.end(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: "Your credit balance is too low to access the Anthropic API." } }));
      }
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ id: "msg_1", type: "message", role: "assistant", model: body.model, usage: { input_tokens: 1, output_tokens: 1 }, ...reply(body) }));
    });
  });
  await new Promise(r => mock.listen(0, r));
  const port = 18000 + Math.floor(Math.random() * 1000);
  base = "http://localhost:" + port;
  server = spawn(process.execPath, ["server/index.js"], {
    env: { ...process.env, PORT: String(port), ANTHROPIC_API_KEY: "test", ANTHROPIC_BASE_URL: "http://localhost:" + mock.address().port, AUTH_TEST_TOKENS: "1", RATE_LIMIT_PER_10MIN: "500", TRUST_PROXY: "1", GUEST_READINGS_PER_DAY: "2", PREMIUM_QUESTIONS_PER_MONTH: "60", SUPABASE_URL: "", SUPABASE_SERVICE_ROLE_KEY: "", SUPABASE_SERVICE_KEY: "" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  await new Promise(r => server.stdout.on("data", r));
});

after(() => { server.kill(); mock.close(); });

const PAID = "test:u-paid:paid@example.com:paid";
// Each test can be its own visitor (the free daily readings are counted per IP).
let IP = "10.0.0.1";
const post = (path, body, token = path === "/api/chat" ? PAID : null) => fetch(base + path, { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": IP, ...(token ? { authorization: "Bearer " + token } : {}) }, body: JSON.stringify(body) })
  .then(async r => ({ status: r.status, body: await r.json() }));

test("draw + interpret", async () => {
  const d = await post("/api/draw", {});
  assert.equal(d.status, 200);
  assert.ok(d.body.seed > 0);
  assert.equal(d.body.reading.cards.length, 7);

  requests.length = 0;
  const i = await post("/api/interpret", { seed: d.body.seed });
  assert.equal(i.status, 200);
  assert.equal(i.body.iching.primary, "p");
  assert.equal(i.body.synthesis, "s");
  // Insights are re-aligned to positions even though the mock reversed them.
  i.body.tarot.forEach((t, k) => {
    assert.equal(t.pos, d.body.reading.cards[k].pos);
    assert.equal(t.card, d.body.reading.cards[k].name);
    assert.equal(t.insight, "insight for " + t.pos);
  });
  assert.equal(requests.length, 3);
  for (const r of requests) {
    assert.equal(r.body.fallbacks, "default");
    assert.match(r.headers["anthropic-beta"], /server-side-fallback-2026-07-01/);
    assert.equal(r.body.output_config.format.type, "json_schema");
  }
});

test("readings: free ones use the fast model, 2 a day; paid ones the main model; a finished reading is reused for free", async () => {
  IP = "10.0.1.1";
  const F = "test:u-draws:draws@example.com:free";      // signed in but never paid: counts as free
  const seeds = [];
  for (let i = 0; i < 4; i++) seeds.push((await post("/api/draw", {})).body.seed);
  requests.length = 0;
  const first = await post("/api/interpret", { seed: seeds[0] }, F);
  assert.equal(first.status, 200);
  assert.deepEqual([first.body.premium, first.body.freeQuestion], [false, true]);
  assert.ok(requests.length >= 2 && requests.every(r => /haiku/.test(r.body.model)), "free readings use the fast model");
  requests.length = 0;
  assert.equal((await post("/api/interpret", { seed: seeds[0] }, F)).status, 200);
  assert.equal(requests.length, 0, "asking again about the same draw costs nothing");
  assert.equal((await post("/api/interpret", { seed: seeds[1] })).status, 200, "signed out or in, it's the same visitor");
  const over = await post("/api/interpret", { seed: seeds[2] }, F);
  assert.equal(over.status, 429);
  assert.deepEqual(over.body, { error: "draw_limit", signedIn: true, used: 2, max: 2, credits: 0 });
  assert.equal((await post("/api/interpret", { seed: seeds[1] }, F)).status, 200, "draws already counted still open");
  IP = "10.0.1.2";
  assert.equal((await post("/api/interpret", { seed: seeds[2] })).status, 200, "another visitor has their own two");

  // Premium: main model, counted against the month.
  requests.length = 0;
  const P = "test:u-prem-r:pr@example.com:paid";
  const p = await post("/api/interpret", { seed: seeds[3] }, P);
  assert.equal(p.status, 200);
  assert.ok(requests.length >= 2 && requests.every(r => !/haiku/.test(r.body.model)), "paid readings use the main model");
  assert.deepEqual([p.body.premium, p.body.freeQuestion], [true, undefined]);
  assert.deepEqual(p.body.balance, { credits: 0, month: { readings: { used: 1, max: 100 }, questions: { used: 0, max: 60 } } });

  // Credits: 4 a reading, only once per draw; then back to free readings.
  const C = "test:u-cred-r:cr@example.com:c5";
  const d1 = (await post("/api/draw", {})).body.seed, d2 = (await post("/api/draw", {})).body.seed;
  const c1 = await post("/api/interpret", { seed: d1 }, C);
  assert.deepEqual([c1.body.premium, c1.body.balance], [true, { credits: 1 }]);
  assert.deepEqual((await post("/api/interpret", { seed: d1 }, C)).body.premium, true, "again: no charge");
  IP = "10.0.1.3";
  const c2 = await post("/api/interpret", { seed: d2 }, C);
  assert.deepEqual([c2.status, c2.body.premium, c2.body.freeQuestion], [200, false, true], "not enough credits: a free reading");
});

test("questions: one free question about each free reading; more need Premium or credits", async () => {
  IP = "10.0.2.1";
  const { body: { seed } } = await post("/api/draw", {});
  const history = [{ role: "user", text: "hi" }];
  const before = await post("/api/chat", { seed, history }, "");
  assert.equal(before.status, 402, "only about a draw this visitor was given");
  await post("/api/interpret", { seed });
  requests.length = 0;
  const free = await post("/api/chat", { seed, history }, "");
  assert.equal(free.status, 200);
  assert.deepEqual([free.body.premium, free.body.balance], [false, null]);
  assert.match(requests[0].body.model, /haiku/, "the free question uses the fast model");
  const again = await post("/api/chat", { seed, history: [...history, { role: "assistant", text: "x" }, { role: "user", text: "more?" }] }, "");
  assert.equal(again.status, 402);
  assert.deepEqual(again.body, { error: "payment_required", what: "question", signedIn: false, subscriber: false, credits: 0, cost: 1 });
  const chart = { system: "natal", date: "1990-07-15", time: "14:30", tz: "Australia/Sydney", lat: -33.87, lon: 151.21 };
  const { body: { seed: s2 } } = await post("/api/draw", {});
  await post("/api/interpret", { seed: s2 });
  assert.equal((await post("/api/chat", { seed: s2, history, charts: [chart] }, "")).status, 402, "linking charts is paid");
  assert.equal((await post("/api/chart-chat", { chart, history }, "test:u-free6:f6@example.com:free")).body.error, "payment_required", "chart chat is paid");

  // Credits: 1 a question, main model.
  const C = "test:u-cred-q:cq@example.com:c2";
  requests.length = 0;
  const q1 = await post("/api/chat", { seed, history }, C);
  assert.deepEqual([q1.status, q1.body.premium, q1.body.balance], [200, true, { credits: 1 }]);
  assert.doesNotMatch(requests[0].body.model, /haiku/);
  await post("/api/chat", { seed, history }, C);
  assert.equal((await post("/api/chat", { seed, history }, C)).status, 402, "out of credits");

  // Premium: from the month's questions, then credits.
  const P = "test:u-prem-q:pq@example.com:paid";
  const q = await post("/api/chat", { seed, history }, P);
  assert.deepEqual(q.body.balance.month.questions, { used: 1, max: 60 });
});

test("signed-in chats are kept, and the oracle remembers earlier draws (facts only)", async () => {
  const U = "test:u-mem:mem@example.com:paid";
  const auth = { authorization: "Bearer " + U, "content-type": "application/json" };
  const first = (await post("/api/draw", {})).body.seed;
  await fetch(base + "/api/interpret", { method: "POST", headers: auth, body: JSON.stringify({ seed: first }) });
  await post("/api/chat", { seed: first, history: [{ role: "user", text: "Should I move to Lisbon?" }] }, U);
  const second = (await post("/api/draw", {})).body.seed;
  requests.length = 0;
  await post("/api/chat", { seed: second, history: [{ role: "user", text: "And now?" }] }, U);
  const sys = requests[0].body.system;
  assert.match(sys, /Earlier readings this person has drawn/);
  assert.match(sys, /They asked: "Should I move to Lisbon\?"/);
  assert.doesNotMatch(sys, /A warm reply/, "earlier AI replies are not fed back in");

  const list = await (await fetch(base + "/api/me/readings", { headers: auth })).json();
  assert.deepEqual(list.readings.map(r => r.seed), [String(second), String(first)]);
  assert.equal(list.readings[1].question, "Should I move to Lisbon?");
  const one = await (await fetch(base + "/api/me/readings/" + first, { headers: auth })).json();
  assert.equal(one.seed, first);
  assert.ok(one.interp && one.interp.synthesis, "interpretation kept");
  assert.deepEqual(one.messages.map(m => m.role), ["user", "assistant"]);
  assert.equal((await fetch(base + "/api/me/readings/" + first, { headers: { authorization: "Bearer test:u-other9:o@example.com:paid" } })).status, 404, "per account");
  await fetch(base + "/api/me/readings/" + first, { method: "DELETE", headers: auth });
  assert.equal((await fetch(base + "/api/me/readings/" + first, { headers: auth })).status, 404);
  await fetch(base + "/api/me/readings/all", { method: "DELETE", headers: auth });
  assert.deepEqual((await (await fetch(base + "/api/me/readings", { headers: auth })).json()).readings, []);
  // Signed out: nothing kept, no memory.
  IP = "10.0.3.1";
  requests.length = 0;
  await post("/api/interpret", { seed: second });
  assert.ok(requests.length > 0);
});

test("chat validates history and handles refusals", async () => {
  const seed = 987654;
  const ok = await post("/api/chat", { seed, synthesis: "s", history: [{ role: "user", text: "work worries" }] });
  assert.equal(ok.status, 200);
  assert.match(ok.body.reply, /What do you notice/);
  assert.match(requests.at(-1).body.system, /Hexagram/);

  assert.equal((await post("/api/chat", { seed, history: [{ role: "assistant", text: "x" }] })).status, 400);
  assert.equal((await post("/api/chat", { seed, history: [] })).status, 400);
  assert.equal((await post("/api/chat", { seed: "nope", history: [{ role: "user", text: "x" }] })).status, 400);
  assert.equal((await post("/api/chat", { seed, history: [{ role: "user", text: "REFUSE" }] })).body.error, "refused");
});

test("serves SPA routes and 404s unknown api routes", async () => {
  assert.equal((await fetch(base + "/api/nope")).status, 404);
  assert.equal((await fetch(base + "/api/health")).status, 200);
});

test("each chart system's chat stays on its chart and system, not generic advice", async () => {
  const base = { date: "1990-07-15", time: "14:30", tz: "Australia/Sydney", lat: -33.87, lon: 151.21, birthName: "Ava Lee" };
  const names = { "gene-keys": "Gene Keys", "human-design": "Human Design", natal: "Natal astrology", vedic: "Vedic astrology", numerology: "Numerology" };
  for (const [system, name] of Object.entries(names)) {
    requests.length = 0;
    const r = await post("/api/chart-chat", { chart: { system, ...base }, history: [{ role: "user", text: "How do I get a promotion?" }] }, PAID);
    assert.equal(r.status, 200, system);
    const sys = requests[0].body.system;
    assert.match(sys, new RegExp("Stay within what this chart and " + name + " can speak to"), system);
    assert.match(sys, /Don't give generic advice or self-help tips/);
    assert.match(sys, /outside what the chart shows/);
    assert.match(sys, new RegExp("use only " + name + "'s own ideas"));
    assert.match(sys, /Lifeline on 13 11 14/, "safety rules stay");
  }
});

test("chart chat: paid only, recalculated chart in the prompt, one system only", async () => {
  const chart = { system: "human-design", name: "Ava", date: "1990-07-15", time: "14:30", tz: "Australia/Sydney" };
  const history = [{ role: "user", text: "What is my type about?" }];
  assert.equal((await post("/api/chart-chat", { chart, history }, "")).status, 402);
  assert.equal((await post("/api/chart-chat", { chart, history }, "test:u-free:f@example.com:free")).status, 402);

  requests.length = 0;
  const ok = await post("/api/chart-chat", { chart, history }, PAID);
  assert.equal(ok.status, 200);
  assert.equal(ok.body.reply, "A warm reply. What do you notice?");
  assert.equal(requests.length, 1);
  const sys = requests[0].body.system;
  assert.match(sys, /Human Design guide/);
  assert.match(sys, /their Human Design Bodygraph/);
  assert.doesNotMatch(sys, /Ava/, "the name stays out of the prompt");
  assert.match(sys, /Projector/);
  assert.doesNotMatch(sys, /Gene Key|Siddhi|Jyotish|nakshatra|Placidus/);
  assert.deepEqual(requests[0].body.messages, [{ role: "user", content: "What is my type about?" }]);

  assert.equal((await post("/api/chart-chat", { chart: { ...chart, system: "tarot" }, history }, PAID)).status, 400);
  assert.equal((await post("/api/chart-chat", { chart, history: [] }, PAID)).status, 400);
});

test("chart explanations and readings: paid only, one prompt per item, cached", async () => {
  const chart = { system: "natal", name: "Ava", date: "1990-07-15", time: "14:30", tz: "Australia/Sydney", lat: -33.87, lon: 151.21 };
  assert.equal((await post("/api/chart-explain", { chart, tab: "planets", item: 1 }, "")).status, 402);
  assert.equal((await post("/api/chart-explain", { chart, tab: "planets", item: 1 }, "test:u-freeread:fr@example.com:free")).status, 402);
  // Credits: a chart's AI reading uses 4, then all its explanations are open.
  const C = "test:u-credread:cr2@example.com:c4";
  assert.equal((await post("/api/chart-explain", { chart, tab: "planets", item: 0 }, C)).status, 200);
  assert.equal((await post("/api/chart-reading", { chart, section: 1, technical: false }, C)).status, 200, "same chart: no charge");
  const other = await post("/api/chart-explain", { chart: { ...chart, date: "1985-01-02" }, tab: "planets", item: 0 }, C);
  assert.equal(other.status, 402);
  assert.equal(other.body.what, "reading");

  requests.length = 0;
  const a = await post("/api/chart-explain", { chart, tab: "planets", item: 1 }, PAID);
  assert.equal(a.status, 200);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].body.messages.length, 1);
  const prompt = requests[0].body.messages[0].content;
  assert.match(prompt, /Venus in 24°02' Gemini/);
  assert.doesNotMatch(prompt, /Mercury in|Mars in/, "only this item's data");
  const again = await post("/api/chart-explain", { chart: { ...chart, name: "Someone" }, tab: "planets", item: 1 }, PAID);
  assert.equal(again.body.text, a.body.text);
  assert.equal(requests.length, 1, "same prompt reuses the answer");

  assert.equal((await post("/api/chart-explain", { chart, tab: "big3", item: "overview" }, PAID)).status, 200);
  assert.equal((await post("/api/chart-explain", { chart, tab: "houses", item: "overview" }, PAID)).status, 400, "houses has no overview");
  assert.equal((await post("/api/chart-explain", { chart, tab: "planets", item: 99 }, PAID)).status, 400);
  assert.equal((await post("/api/chart-explain", { chart, tab: "nope", item: 0 }, PAID)).status, 400);

  requests.length = 0;
  const r = await post("/api/chart-reading", { chart, section: 2, technical: false }, PAID);
  assert.equal(r.status, 200);
  assert.match(requests[0].body.messages[0].content, /Transits to their chart/);
  assert.equal((await post("/api/chart-reading", { chart, section: 4, technical: true }, PAID)).status, 400, "section 4 has no technical context");
});

test("divination chat with linked charts: four steps, plain reply, drew-on line, counted as questions", async () => {
  const { body: { seed } } = await post("/api/draw", {});
  const charts = [
    { system: "human-design", date: "1990-07-15", time: "14:30", tz: "Australia/Sydney" },
    { system: "natal", date: "1990-07-15", time: "14:30", tz: "Australia/Sydney", lat: -33.87, lon: 151.21 },
  ];
  const history = [{ role: "user", text: "Should I take the new job?" }];
  requests.length = 0;
  const r = await post("/api/chat", { seed, synthesis: "s", history, charts }, PAID);
  assert.equal(r.status, 200);
  assert.equal(r.body.reply, "Polished reply. What do you notice?");
  assert.deepEqual(r.body.drewOn, ["how you make decisions (Human Design)"], "only facts that were offered, in plain words");
  assert.equal(r.body.premium, true);
  assert.equal(requests.length, 4, "retrieve, make sense, insight, polish");
  const [pick, notes, draft, polish] = requests.map(q => q.body);
  assert.match(pick.messages[0].content, /human-design:type:0 \| Human Design \| Type · Projector/);
  assert.match(pick.messages[0].content, /natal:big3:0 \| Natal astrology/);
  assert.match(pick.model, /haiku/);
  assert.match(notes.messages[0].content, /Relevant facts from the charts they chose to link/);
  assert.doesNotMatch(notes.messages[0].content, /natal:planets:5/, "only the picked facts go forward");
  assert.match(draft.messages[0].content, /Core insight: core insight/);
  assert.match(polish.model, /haiku/);
  assert.equal(pick.output_config.effort, undefined, "no effort setting on the fast model");

  const L = "test:u-linkq:lq@example.com:paid";
  for (let i = 1; i <= 2; i++) {
    const q = await post("/api/chat", { seed, history: [...history, { role: "assistant", text: "x" }, { role: "user", text: "And money?" }], charts }, L);
    assert.equal(q.body.balance.month.questions.used, i, "each question counts");
  }
  assert.equal((await post("/api/chat", { seed, history, charts: [{ system: "tarot" }] }, PAID)).status, 400);
});

test("linked chat still answers when the fast model isn't available", async () => {
  const { body: { seed } } = await post("/api/draw", {});
  const charts = [{ system: "human-design", date: "1990-07-15", time: "14:30", tz: "Australia/Sydney" }];
  requests.length = 0;
  const r = await post("/api/chat", { seed, history: [{ role: "user", text: "FASTDOWN: will it work out?" }], charts }, "test:u-paid2:p2@example.com:paid");
  assert.equal(r.status, 200);
  assert.equal(r.body.reply, "Polished reply. What do you notice?");
  const models = requests.map(q => q.body.model);
  assert.equal(models.filter(m => /haiku/.test(m)).length, 2, "fast model tried for retrieve and polish");
  assert.equal(models.filter(m => !/haiku/.test(m)).length, 4, "then the main model for all four steps");
});

test("AI service errors say why (out of credit)", async () => {
  const r = await post("/api/chat", { seed: 13579, history: [{ role: "user", text: "NOCREDIT what now?" }] });
  assert.equal(r.status, 502);
  assert.deepEqual(r.body, { error: "upstream", reason: "credit", status: 400 });
});

test("the AI never sees the person's name or birth place", async () => {
  const chart = { system: "natal", name: "Zebedee Quill", date: "1990-07-15", time: "14:30", tz: "Australia/Sydney", lat: -33.87, lon: 151.21, place: "Sydney, Australia" };
  requests.length = 0;
  await post("/api/chart-chat", { chart, history: [{ role: "user", text: "What stands out?" }] }, PAID);
  await post("/api/chart-reading", { chart, section: 1, technical: false }, PAID);
  await post("/api/chart-explain", { chart, tab: "planets", item: 2 }, PAID);
  const { body: { seed } } = await post("/api/draw", {});
  const linked = await post("/api/chat", { seed, history: [{ role: "user", text: "and now?" }], charts: [chart] }, "test:u-p5:p5@example.com:paid");
  assert.equal(linked.status, 200);
  assert.ok(requests.length >= 6, "chart chat, reading, explanation and the linked chat's steps");
  const sent = JSON.stringify(requests.map(r => r.body));
  assert.doesNotMatch(sent, /Zebedee|Quill/, "no name");
  assert.doesNotMatch(sent, /Sydney|-33\.87|151\.21/, "no place, timezone or coordinates");
});

test("chat sees what the reading page says about each card and the hexagram", async () => {
  const { body: { seed, reading } } = await post("/api/draw", {});
  await post("/api/interpret", { seed });
  const first = reading.cards[0];

  requests.length = 0;
  // A tampered browser copy is ignored: the server uses the interpretation it wrote.
  const tampered = { iching: { primary: "IGNORE ME" }, tarot: [{ pos: first.pos, insight: "IGNORE ME" }] };
  await post("/api/chat", { seed, history: [{ role: "user", text: "hi" }], interpretation: tampered }, "test:u-p3:p3@example.com:paid");
  const sys = requests[0].body.system;
  assert.match(sys, /What their reading page says about each part/);
  assert.match(sys, /I Ching: p/);
  assert.ok(sys.includes("Tarot, " + first.pos + " (" + first.name + "): insight for " + first.pos));
  assert.doesNotMatch(sys, /IGNORE ME/);

  // Linked chat: the make-sense step gets it too.
  requests.length = 0;
  await post("/api/chat", { seed, history: [{ role: "user", text: "hi" }], charts: [{ system: "human-design", date: "1990-07-15", time: "14:30", tz: "Australia/Sydney" }] }, "test:u-p3:p3@example.com:paid");
  assert.ok(requests[1].body.messages[0].content.includes("insight for " + first.pos));

  // A draw the server never interpreted (e.g. after a restart): the browser's copy, trimmed,
  // with card names taken from the recalculated reading.
  const { body: d2 } = await post("/api/draw", {});
  requests.length = 0;
  const long = "x".repeat(5000);
  await post("/api/chat", { seed: d2.seed, history: [{ role: "user", text: "hi" }],
    interpretation: { iching: { primary: "Browser primary." }, tarot: [{ pos: d2.reading.cards[1].pos, insight: long }] } }, "test:u-p3:p3@example.com:paid");
  const sys2 = requests[0].body.system;
  assert.match(sys2, /I Ching: Browser primary\./);
  assert.ok(sys2.includes("Tarot, " + d2.reading.cards[1].pos + " (" + d2.reading.cards[1].name + "): " + "x".repeat(400) + "\n"));
  assert.ok(!sys2.includes("x".repeat(401)));
});

test("linked chat keeps breadth: no chart takes over, every linked chart gets a say", async () => {
  const { body: { seed } } = await post("/api/draw", {});
  const charts = [
    { system: "human-design", date: "1990-07-15", time: "14:30", tz: "Australia/Sydney" },
    { system: "natal", date: "1990-07-15", time: "14:30", tz: "Australia/Sydney", lat: -33.87, lon: 151.21 },
    { system: "vedic", date: "1990-07-15", time: "14:30", tz: "Australia/Sydney", lat: -33.87, lon: 151.21 },
  ];
  requests.length = 0;
  const r = await post("/api/chat", { seed, history: [{ role: "user", text: "ONLYHD what now?" }], charts }, "test:u-p4:p4@example.com:paid");
  assert.equal(r.status, 200);
  const [pick, notes] = requests.map(q => q.body.messages[0].content);
  assert.match(pick, /choose from each of them, one or two per chart, and never more than 2 from any one chart/);
  // The list alternates between charts rather than starting with a block of one system.
  const firstThree = [...pick.matchAll(/^([a-z-]+):[a-z0-9]+:\d+ \|/gm)].slice(0, 3).map(m => m[1]);
  assert.deepEqual(firstThree, ["human-design", "natal", "vedic"]);
  const used = notes.split("Relevant facts from the charts they chose to link:\n")[1].split("\n\n")[0].split("\n");
  assert.equal(used.filter(l => l.startsWith("human-design:")).length, 2, "Human Design capped at 2");
  assert.ok(used.some(l => l.startsWith("natal:")), "natal gets a say");
  assert.ok(used.some(l => l.startsWith("vedic:")), "vedic gets a say");
  assert.match(notes, /Give each linked chart \(Human Design, Natal astrology, Vedic astrology\) its own say/);
  assert.match(notes, /the hexagram and the cards \(both, not just one\)/);
});
