// Things that must happen once: paying for a reading, and applying a Stripe event.
// Runs against a small stand-in for Supabase that takes its time to answer, as a
// database over a network does.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import Stripe from "stripe";
import { createStore } from "../server/store.js";
import { createBilling } from "../server/billing.js";

const DELAY = 25;
const tables = { profiles: [], account_usage: [], stripe_events: [], readings: [] };
const KEYS = { account_usage: ["user_id", "week_start", "kind", "key"], stripe_events: ["id"], readings: ["user_id", "seed"], profiles: ["id"] };
let failNext = null, supa, ai, server, base, aiCalls = 0, aiFails = false;

// PostgREST filters used by the store: eq, like, lt and or=(…).
const like = (v, p) => new RegExp("^" + p.split("%").map(x => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*") + "$").test(v);
const holds = (row, col, f) => {
  const [, op, v] = /^(eq|like|lt|is)\.(.*)$/.exec(f), x = row[col] ?? null;
  return op === "is" ? x === null : op === "eq" ? String(x) === v : op === "like" ? like(String(x), v) : new Date(x) < new Date(v);
};
const matching = (rows, q) => rows.filter(row => [...q].every(([col, f]) =>
  ["select", "limit", "order", "on_conflict", "columns"].includes(col) ? true
    : col === "or" ? f.slice(1, -1).split(",").some(p => { const [, c, rest] = /^(\w+)\.(.*)$/.exec(p); return holds(row, c, rest); }) : holds(row, col, f)));

before(async () => {
  supa = http.createServer((req, res) => {
    let d = ""; req.on("data", c => d += c);
    req.on("end", async () => {
      await new Promise(r => setTimeout(r, DELAY));
      const u = new URL(req.url, "http://x"), name = u.pathname.replace("/rest/v1/", ""), body = d ? JSON.parse(d) : null;
      res.setHeader("content-type", "application/json");
      const send = (o, code = 200) => { res.statusCode = code; res.end(o === undefined ? "" : JSON.stringify(o)); };
      if (failNext && failNext(req.method, name, body)) { failNext = null; return send({ code: "XX000", message: "database unavailable" }, 500); }
      if (u.pathname === "/auth/v1/user") { const id = req.headers.authorization.slice(7); return send({ id, email: id + "@example.com", aud: "authenticated" }); }
      const profile = id => tables.profiles.find(p => p.id === id);
      if (name === "rpc/spend_credits") { const p = profile(body.uid); if (!p || p.credits < body.n) return send(-1); p.credits -= body.n; return send(p.credits); }
      if (name === "rpc/add_credits") { const p = profile(body.uid); if (p) { p.credits += body.n; p.credits_bought += body.n; } return send(null); }
      const rows = tables[name];
      if (!rows) return send([]);
      if (req.method === "GET") return send(matching(rows, u.searchParams));
      if (req.method === "POST") {
        const same = r => rows.find(x => KEYS[name].every(k => String(x[k]) === String(r[k])));
        for (const r of [].concat(body)) {
          const old = same(r), prefer = req.headers.prefer || "";
          if (old && prefer.includes("merge-duplicates")) Object.assign(old, r);
          else if (old && !prefer.includes("ignore-duplicates")) return send({ code: "23505", message: "duplicate key value violates unique constraint" }, 409);
          else if (!old) rows.push({ received_at: new Date().toISOString(), created_at: new Date().toISOString(), ...r });
        }
        return send(undefined, 201);
      }
      const hit = matching(rows, u.searchParams);
      if (req.method === "PATCH") { hit.forEach(r => Object.assign(r, body)); return (req.headers.prefer || "").includes("return=representation") ? send(hit) : send(undefined, 204); }
      if (req.method === "DELETE") { tables[name] = rows.filter(r => !hit.includes(r)); return send(undefined, 204); }
      send({ message: "?" }, 400);
    });
  });
  ai = http.createServer((req, res) => { let d = ""; req.on("data", c => d += c); req.on("end", () => {
    aiCalls++;
    const b = JSON.parse(d); res.setHeader("content-type", "application/json");
    if (aiFails) { res.statusCode = 400; return res.end(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: "no" } })); }
    setTimeout(() => res.end(JSON.stringify({ id: "m", type: "message", role: "assistant", model: b.model, usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: "end_turn", content: [{ type: "text", text: b.output_config && b.output_config.format
      ? JSON.stringify({ primary: "p", lines: "l", resulting: "r", cards: [], synthesis: "s", invitation: "i" }) : "A section." }] })), 40);
  }); });
  await new Promise(r => supa.listen(0, r)); await new Promise(r => ai.listen(0, r));
  const port = 26000 + Math.floor(Math.random() * 1000);
  base = "http://localhost:" + port;
  const env = { ...process.env, PORT: String(port), ANTHROPIC_API_KEY: "test", ANTHROPIC_BASE_URL: "http://localhost:" + ai.address().port,
    SUPABASE_URL: "http://localhost:" + supa.address().port, SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "service", FREE_LIMIT_SECRET: "x", PAID_PREVIEW: "0" };
  for (const k of ["AUTH_TEST_TOKENS", "STRIPE_SECRET_KEY", "CHART_ENCRYPTION_KEY"]) delete env[k];
  server = spawn(process.execPath, ["server/index.js"], { env, stdio: ["ignore", "pipe", "ignore"] });
  await new Promise(r => server.stdout.on("data", r));
});
after(() => { server.kill(); for (const s of [supa, ai]) { s.closeAllConnections(); s.close(); } });

const account = (id, credits) => { const p = { id, plan: "free", credits, credits_bought: credits, subscription_id: null }; tables.profiles.push(p); return p; };
const post = (path, id, body) => fetch(base + path, { method: "POST", headers: { authorization: "Bearer " + id, "content-type": "application/json" }, body: JSON.stringify(body) })
  .then(async r => ({ status: r.status, body: await r.json() }));
const chart = { system: "natal", date: "1990-05-04", time: "10:20", tz: "Australia/Sydney", lat: -33.87, lon: 151.21 };

test("sections of one chart opened together are one reading", async () => {
  const p = account("sections", 20);
  const rs = await Promise.all([1, 2, 3, 4].map(section => post("/api/chart-reading", p.id, { chart, section })));
  assert.deepEqual(rs.map(r => r.status), [200, 200, 200, 200]);
  assert.equal(p.credits, 16, "4 credits, not 4 for each section");
  assert.equal(tables.account_usage.filter(u => u.user_id === p.id).length, 1);
  await post("/api/chart-explain", p.id, { chart, tab: "planets", item: 0 });
  assert.equal(p.credits, 16, "and its explanations stay open");
  await post("/api/chart-reading", p.id, { chart: { ...chart, date: "1991-05-04" }, section: 1 });
  assert.equal(p.credits, 12, "another chart is another reading");
});

test("the same draw or partner reading asked for twice at once is one reading", async () => {
  const p = account("twice", 20), before = aiCalls;
  const [a, b] = await Promise.all([1, 2].map(() => post("/api/interpret", p.id, { seed: 424242 })));
  assert.equal(a.status, 200); assert.equal(a.body.premium, true); assert.equal(b.body.premium, true);
  assert.equal(a.body.synthesis, b.body.synthesis);
  assert.equal(p.credits, 16);
  const once = aiCalls - before;
  await post("/api/interpret", p.id, { seed: 434343 });
  assert.equal(aiCalls - before, once * 2, "written once, not twice");
  const pair = { chart: { ...chart, system: "vedic" }, partner: { kind: "new_moon" } };
  await Promise.all([1, 2].map(() => post("/api/partner-reading", p.id, pair)));
  assert.equal(p.credits, 8);
});

test("an answer that fails is given back: credits, and Premium's monthly count", async () => {
  const p = account("back", 9), q = Object.assign(account("back-premium", 0), { plan: "paid" });
  const uses = id => tables.account_usage.filter(u => u.user_id === id).length;
  aiFails = true;
  for (const id of [p.id, q.id]) {
    assert.equal((await post("/api/interpret", id, { seed: 515151 })).status, 502);
    assert.equal((await post("/api/chat", id, { seed: 515151, history: [{ role: "user", text: "hello" }] })).status, 502);
  }
  aiFails = false;
  assert.equal(p.credits, 9); assert.equal(uses(p.id), 0); assert.equal(uses(q.id), 0);
  assert.equal((await post("/api/interpret", p.id, { seed: 515151 })).body.premium, true);
  assert.equal(p.credits, 5); assert.equal(uses(p.id), 1);
});

test("a Stripe event is applied once: delivered twice at the same moment, or again after a database fault", async () => {
  const secret = "whsec_test", store = createStore({ SUPABASE_URL: "http://localhost:" + supa.address().port, SUPABASE_SERVICE_ROLE_KEY: "service" });
  const billing = createBilling({ store, env: { STRIPE_SECRET_KEY: "sk_test_x", STRIPE_WEBHOOK_SECRET: secret, STRIPE_API_BASE: "http://localhost:1" } });
  const deliver = (id, user, checkout = "cs_" + id) => {
    const payload = JSON.stringify({ id, object: "event", type: "checkout.session.completed", data: { object: { id: checkout, mode: "payment", payment_status: "paid", client_reference_id: user, metadata: { user_id: user, kind: "bundle", app: "divinaity" } } } });
    return billing.webhook(payload, Stripe.webhooks.generateTestHeaderString({ payload, secret })).then(r => r, e => e.code);
  };
  const p = account("bundle", 0);
  assert.deepEqual((await Promise.all([deliver("evt_1", p.id), deliver("evt_1", p.id)])).sort(), ["bundle", "in_progress"], "the second is told to try later");
  assert.equal(p.credits, 20);
  assert.equal(await deliver("evt_1", p.id), "duplicate");
  assert.equal(p.credits, 20);

  assert.equal(await deliver("evt_1b", p.id, "cs_evt_1"), "duplicate", "a second event about the same checkout");
  assert.equal(p.credits, 20);

  // The credits can't be added: nothing is lost, Stripe's next try adds them.
  failNext = (m, name) => name === "rpc/add_credits";
  assert.equal(await deliver("evt_2", p.id), "XX000");
  assert.equal(p.credits, 20);
  assert.equal(await deliver("evt_2", p.id), "bundle");
  assert.equal(p.credits, 40);

  // Added, but not noted down: it still counts as done.
  failNext = (m, name) => m === "PATCH" && name === "stripe_events";
  assert.equal(await deliver("evt_3", p.id), "bundle");
  assert.equal(await deliver("evt_3", p.id), "duplicate");
  assert.equal(p.credits, 60);

  // The server stopped part-way through one: it's picked up after a couple of minutes.
  tables.stripe_events.push({ id: "evt_4", type: "pending:checkout.session.completed", received_at: new Date(Date.now() - 60e3).toISOString() });
  assert.equal(await deliver("evt_4", p.id), "in_progress");
  tables.stripe_events.at(-1).received_at = new Date(Date.now() - 300e3).toISOString();
  assert.equal(await deliver("evt_4", p.id), "bundle");
  assert.equal(p.credits, 80);
  assert.equal(tables.stripe_events.find(e => e.id === "evt_4").type, "checkout.session.completed");
});

test("an ended subscription only switches off itself", async () => {
  const store = createStore({ SUPABASE_URL: "http://localhost:" + supa.address().port, SUPABASE_SERVICE_ROLE_KEY: "service" });
  const p = Object.assign(account("subs", 0), { plan: "paid", subscription_id: "sub_new" });
  await store.applySubscription(p.id, { plan: "free", subscription_id: "sub_old" }, { onlyIfCurrent: true });
  assert.equal(p.plan, "paid"); assert.equal(p.subscription_id, "sub_new");
  await store.applySubscription(p.id, { plan: "free", subscription_id: "sub_new" }, { onlyIfCurrent: true });
  assert.equal(p.plan, "free");
});
