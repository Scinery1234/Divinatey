// A Supabase project where migrations 0005/0006 haven't been run: the account
// page must still load, the free question must still work, and /api/health says what's missing.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";

const MISSING = new Set(["account_usage", "readings", "chart_chats"]);
let supa, ai, server, base, logs = "";
before(async () => {
  supa = http.createServer((req, res) => {
    const u = new URL(req.url, "http://x");
    res.setHeader("content-type", "application/json");
    if (u.pathname === "/auth/v1/user") return res.end(JSON.stringify({ id: "11111111-1111-1111-1111-111111111111", email: "free@example.com", aud: "authenticated" }));
    const table = u.pathname.replace("/rest/v1/", "");
    if (MISSING.has(table)) { res.statusCode = 404; return res.end(JSON.stringify({ code: "PGRST205", message: `Could not find the table 'public.${table}' in the schema cache` })); }
    if (table === "profiles" && req.method === "GET") return res.end(JSON.stringify([{ plan: "free", plan_renews_at: null, stripe_customer_id: null, subscription_id: null, subscription_status: null, billing_interval: null, cancel_at_period_end: false, credits: 0, credits_bought: 0 }]));
    if (req.method === "GET" || req.method === "HEAD") return res.end("[]");
    res.statusCode = 201; res.end("");
  });
  ai = http.createServer((req, res) => { let d = ""; req.on("data", c => d += c); req.on("end", () => {
    const b = JSON.parse(d); res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ id: "m", type: "message", role: "assistant", model: b.model, usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: "end_turn", content: [{ type: "text", text: b.output_config && b.output_config.format
      ? JSON.stringify({ primary: "p", lines: "l", resulting: "r", cards: [], synthesis: "s", invitation: "i" }) : "A reply." }] }));
  }); });
  await new Promise(r => supa.listen(0, r)); await new Promise(r => ai.listen(0, r));
  const port = 25000 + Math.floor(Math.random() * 1000);
  base = "http://localhost:" + port;
  const env = { ...process.env, PORT: String(port), ANTHROPIC_API_KEY: "test", ANTHROPIC_BASE_URL: "http://localhost:" + ai.address().port,
    SUPABASE_URL: "http://localhost:" + supa.address().port, SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "service", FREE_LIMIT_SECRET: "x", PAID_PREVIEW: "0" };
  delete env.AUTH_TEST_TOKENS;
  server = spawn(process.execPath, ["server/index.js"], { env, stdio: ["ignore", "pipe", "pipe"] });
  server.stderr.on("data", d => logs += d);
  await new Promise(r => server.stdout.on("data", r));
});
after(() => { server.kill(); supa.close(); ai.close(); });
const auth = { authorization: "Bearer token", "content-type": "application/json" };

test("/api/health names the migrations that haven't been run", async () => {
  const h = await (await fetch(base + "/api/health")).json();
  assert.deepEqual(h.database, { ok: false, missingMigrations: ["0005_free_accounts_and_history.sql", "0006_chart_chats.sql"] });
  assert.match(logs, /Supabase migrations not run yet: 0005_free_accounts_and_history\.sql, 0006_chart_chats\.sql/);
});

test("the account page still loads its plan", async () => {
  const r = await fetch(base + "/api/me", { headers: auth });
  assert.equal(r.status, 200);
  const me = await r.json();
  assert.equal(me.plan, "free");
  assert.equal(me.member, false);
});

test("the free question about a free reading still answers instead of a 500", async () => {
  const { seed } = await (await fetch(base + "/api/draw", { method: "POST" })).json();
  assert.equal((await fetch(base + "/api/interpret", { method: "POST", headers: auth, body: JSON.stringify({ seed }) })).status, 200);
  const r = await fetch(base + "/api/chat", { method: "POST", headers: auth, body: JSON.stringify({ seed, history: [{ role: "user", text: "hi" }] }) });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).reply, "A reply.");
});

test("a route that needs a missing table says setup_needed, not internal", async () => {
  const r = await fetch(base + "/api/me/readings", { headers: auth });
  assert.equal(r.status, 503);
  assert.deepEqual(await r.json(), { error: "setup_needed" });
});
