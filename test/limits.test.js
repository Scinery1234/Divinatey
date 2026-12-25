// Limits hold when many requests are sent at the same moment, and nothing is charged
// for an answer that never came.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";

let ai, server, base, fail = false;
before(async () => {
  ai = http.createServer((req, res) => { let d = ""; req.on("data", c => d += c); req.on("end", () => setTimeout(() => {
    const b = JSON.parse(d); res.setHeader("content-type", "application/json");
    if (fail) { res.statusCode = 400; return res.end(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: "no" } })); }
    res.end(JSON.stringify({ id: "m", type: "message", role: "assistant", model: b.model, usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: "end_turn", content: [{ type: "text", text: b.output_config && b.output_config.format
      ? JSON.stringify({ primary: "p", lines: "l", resulting: "r", cards: [], synthesis: "s", invitation: "i" }) : "An answer." }] }));
  }, 60)); });
  await new Promise(r => ai.listen(0, r));
  const port = 27000 + Math.floor(Math.random() * 1000);
  base = "http://localhost:" + port;
  server = spawn(process.execPath, ["server/index.js"], { env: { ...process.env, PORT: String(port), AUTH_TEST_TOKENS: "1", TRUST_PROXY: "1", ANTHROPIC_API_KEY: "test",
    ANTHROPIC_BASE_URL: "http://localhost:" + ai.address().port, PREVIEW_PASSWORD: "a preview password" }, stdio: ["ignore", "pipe", "ignore"] });
  await new Promise(r => server.stdout.on("data", r));
});
after(() => { server.kill(); ai.closeAllConnections(); ai.close(); });

// What the one proxy in front sends on: whatever the visitor typed, then their real address.
let typed = 0;
const post = (path, body, { token, from = "203.0.113.9" } = {}) => fetch(base + path, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json",
  "x-forwarded-for": "10.9.8." + (typed++ % 250) + ", " + from, ...(token ? { authorization: "Bearer " + token } : {}) } }).then(async r => ({ status: r.status, body: await r.json() }));
const credits = async token => (await (await fetch(base + "/api/me", { headers: { authorization: "Bearer " + token } })).json()).credits;
const count = (rs, status) => rs.filter(r => r.status === status).length;
const history = [{ role: "user", text: "hello" }];

test("one credit buys one answer, however many are asked for at once", async () => {
  const token = "test:l1:l1@example.com:c1";
  const rs = await Promise.all(Array.from({ length: 10 }, () => post("/api/chat", { seed: 11, history }, { token })));
  assert.equal(count(rs, 200), 1); assert.equal(count(rs, 402), 9);
  assert.equal(await credits(token), 0);
});

test("four credits buy one deep reading, however many are asked for at once", async () => {
  const token = "test:l2:l2@example.com:c4";
  const rs = await Promise.all(Array.from({ length: 6 }, (_, i) => post("/api/interpret", { seed: 100 + i }, { token, from: "203.0.113.20" })));
  assert.equal(rs.filter(r => r.body.premium).length, 1);
  assert.equal(count(rs, 200), 3, "the paid one, and the day's two free ones");
  assert.equal(await credits(token), 0);
});

test("two free readings a day: asked for together, or with made-up addresses", async () => {
  const rs = await Promise.all(Array.from({ length: 12 }, (_, i) => post("/api/interpret", { seed: 200 + i }, { from: "203.0.113.30" })));
  assert.equal(count(rs, 200), 2); assert.equal(count(rs, 429), 10);
  assert.equal((await post("/api/interpret", { seed: 300 }, { from: "203.0.113.31" })).status, 200, "someone else still has theirs");
});

test("an answer that fails costs nothing", async () => {
  const token = "test:l3:l3@example.com:c9";
  fail = true;
  assert.equal((await post("/api/interpret", { seed: 400 }, { token })).status, 502);
  assert.equal((await post("/api/chat", { seed: 400, history }, { token })).status, 502);
  assert.equal((await post("/api/interpret", { seed: 401 }, { from: "203.0.113.40" })).status, 502);
  fail = false;
  assert.equal(await credits(token), 9);
  const paid = await post("/api/interpret", { seed: 400 }, { token });
  assert.equal(paid.body.premium, true); assert.equal(await credits(token), 5, "asked again, it's charged once");
  const free = await Promise.all([401, 402].map(seed => post("/api/interpret", { seed }, { from: "203.0.113.40" })));
  assert.equal(count(free, 200), 2, "the failed one didn't use up a free reading");
});

test("preview password guesses are limited by the real address", async () => {
  const rs = await Promise.all(Array.from({ length: 30 }, (_, i) => post("/api/preview/unlock", { password: "guess " + i }, { from: "203.0.113.50" })));
  assert.equal(count(rs, 401), 10); assert.equal(count(rs, 429), 20);
});
