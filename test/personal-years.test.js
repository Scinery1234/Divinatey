// Buying a personal year: the order, Stripe's page, the payment, the writing, and
// coming back to it. Against a fake Stripe and a mock Anthropic API.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import Stripe from "stripe";

const SECRET = "whsec_years", KEY32 = Buffer.alloc(32, 7).toString("base64");
const ADA = { year: 2027, date: "1985-06-14", time: "08:20", tz: "Australia/Sydney", lat: -33.8712, lon: 151.2093 };
const BUYER = "test:u-buyer:buyer@example.com:free", OTHER = "test:u-other:other@example.com:free";
const words = n => Array(n).fill("gently").join(" ") + ".";
const sessions = new Map(), stripeCalls = [];
let stripe, ai, aiCalls = [], aiFails = false, server, base, off, offBase, resend, mails = [], mailFails = 0;
const listen = handler => new Promise(r => { const s = http.createServer((req, res) => { let d = ""; req.on("data", c => d += c); req.on("end", () => { res.setHeader("content-type", "application/json"); handler(req, res, d); }); }); s.listen(0, () => r(s)); });
async function start(extra) {
  const port = 27000 + Math.floor(Math.random() * 2500), env = { ...process.env, PORT: String(port), ANTHROPIC_API_KEY: "test", ANTHROPIC_BASE_URL: "http://localhost:" + ai.address().port,
    AUTH_TEST_TOKENS: "1", SUPABASE_URL: "", SUPABASE_SERVICE_ROLE_KEY: "", SUPABASE_SERVICE_KEY: "", CHART_ENCRYPTION_KEY: KEY32, PUBLIC_URL: "https://divinaity.test",
    STRIPE_SECRET_KEY: "sk_test_x", STRIPE_WEBHOOK_SECRET: SECRET, STRIPE_API_BASE: "http://localhost:" + stripe.address().port, PERSONAL_FORECASTS_PER_10MIN: "50", ...extra };
  const p = spawn(process.execPath, ["server/index.js"], { env, stdio: ["ignore", "pipe", "ignore"] });
  await new Promise(r => p.stdout.once("data", r));
  return [p, "http://localhost:" + port];
}
before(async () => {
  stripe = await listen((req, res, d) => {
    const u = new URL(req.url, "http://x"), b = new URLSearchParams(d), path = u.pathname; let m;
    stripeCalls.push({ method: req.method, path, body: d });
    if (path === "/v1/customers") return res.end(JSON.stringify({ id: "cus_1", object: "customer" }));
    if (/^\/v1\/customers\//.test(path)) return res.end(JSON.stringify({ id: "cus_1", object: "customer" }));
    if (path === "/v1/checkout/sessions" && req.method === "GET") return res.end(JSON.stringify({ object: "list", data: [...sessions.values()].filter(s => s.status === "open") }));
    if (path === "/v1/checkout/sessions") {
      const id = "cs_test_" + (sessions.size + 1), metadata = Object.fromEntries([...b].filter(([k]) => /^metadata\[/.test(k)).map(([k, v]) => [k.slice(9, -1), v]));
      sessions.set(id, { id, object: "checkout.session", mode: b.get("mode"), status: "open", payment_status: "unpaid", customer: b.get("customer"), client_reference_id: b.get("client_reference_id"), metadata, form: b });
      return res.end(JSON.stringify({ ...sessions.get(id), form: undefined, url: "https://checkout.stripe.test/" + id }));
    }
    if ((m = /^\/v1\/checkout\/sessions\/(\w+)\/expire$/.exec(path))) { sessions.get(m[1]).status = "expired"; return res.end(JSON.stringify({ id: m[1] })); }
    if ((m = /^\/v1\/checkout\/sessions\/(\w+)$/.exec(path)) && sessions.has(m[1])) return res.end(JSON.stringify({ ...sessions.get(m[1]), form: undefined }));
    res.statusCode = 404; res.end(JSON.stringify({ error: { type: "invalid_request_error", code: "resource_missing", message: "No such thing" } }));
  });
  ai = await listen((req, res, d) => {
    const b = JSON.parse(d); aiCalls.push(b);
    if (aiFails) { res.statusCode = 400; return res.end(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: "no" } })); }
    const json = Object.fromEntries(b.output_config.format.schema.required.map(k => [k, k === "text" ? words(80) : k === "summary" ? words(170) : /title|try|^turning/.test(k) ? words(7) : words(50)]));
    res.end(JSON.stringify({ id: "m", type: "message", role: "assistant", model: b.model, usage: { input_tokens: 10, output_tokens: 5 }, stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(json) }] }));
  });
  resend = await listen((req, res, d) => {
    if (mailFails > 0) { mailFails--; res.statusCode = 422; return res.end(JSON.stringify({ name: "validation_error" })); }
    mails.push({ ...JSON.parse(d), once: req.headers["idempotency-key"], auth: req.headers.authorization }); res.end(JSON.stringify({ id: "em_" + mails.length }));
  });
  [server, base] = await start({ YEAR_SALES: "1", RESEND_API_KEY: "re_test", MAIL_FROM: "Divinaity <hello@divinaity.test>", RESEND_API_URL: "http://localhost:" + resend.address().port });
  [off, offBase] = await start({});
});
after(() => { server.kill(); off.kill(); stripe.close(); ai.close(); resend.close(); });

const call = (method, path, token, body, at = base) => fetch(at + path, { method, headers: { "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) })
  .then(async r => ({ status: r.status, body: await r.json() }));
const order = (p, token = BUYER) => call("POST", "/api/personal-years", token, p);
let n = 0;
function webhook(session, type = "checkout.session.completed") {
  const payload = JSON.stringify({ id: "evt_y" + (++n), object: "event", type, data: { object: { ...session, form: undefined } } });
  return fetch(base + "/api/stripe/webhook", { method: "POST", headers: { "content-type": "application/json", "stripe-signature": Stripe.webhooks.generateTestHeaderString({ payload, secret: SECRET }) }, body: payload }).then(r => r.json());
}
const pay = id => Object.assign(sessions.get(id), { status: "complete", payment_status: "paid" });
const lastSession = () => [...sessions.values()].at(-1);
async function ready(key, token = BUYER) {
  for (let i = 0; i < 100; i++) { const r = await call("GET", "/api/personal-years/" + key, token); if (r.body.status !== "writing") return r; await new Promise(s => setTimeout(s, 40)); }
  throw new Error("never finished");
}

test("nothing is on sale until it's switched on", async () => {
  assert.equal((await call("GET", "/api/config", null, null, offBase)).body.years, undefined);
  assert.equal((await call("POST", "/api/personal-forecast", null, ADA, offBase)).status, 404);
  assert.equal((await call("POST", "/api/personal-years", BUYER, ADA, offBase)).status, 404);
  assert.equal((await call("GET", "/api/config")).body.years, true);
});

test("the free part is open to everyone, without AI, for people 18 and over", async () => {
  const r = await call("POST", "/api/personal-forecast", null, ADA);
  assert.equal(r.status, 200); assert.equal(r.body.turning.length <= 3, true); assert.equal(r.body.systems, undefined);
  const young = new Date(); young.setUTCFullYear(young.getUTCFullYear() - 18); young.setUTCDate(young.getUTCDate() + 2);
  const r2 = await call("POST", "/api/personal-forecast", null, { ...ADA, date: young.toISOString().slice(0, 10) });
  assert.equal(r2.status, 400); assert.equal(r2.body.error, "under 18");
  assert.equal((await order({ ...ADA, date: "2015-01-01" })).body.error, "under 18");
  assert.equal((await call("POST", "/api/personal-forecast/write", null, ADA)).status, 404, "the unpaid way to the full year stays in the preview");
  assert.equal(aiCalls.length, 0);
});

test("ordering: signed in only, US$3 once, and Stripe is never told the birth details", async () => {
  assert.equal((await order(ADA, null)).status, 401);
  const r = await order(ADA);
  assert.equal(r.status, 200); assert.equal(r.body.paid, false); assert.match(r.body.url, /^https:\/\/checkout\.stripe\.test\//);
  const f = lastSession().form;
  assert.equal(f.get("mode"), "payment"); assert.equal(f.get("line_items[0][price_data][unit_amount]"), "300"); assert.equal(f.get("line_items[0][price_data][currency]"), "usd");
  assert.equal(f.get("success_url"), `https://divinaity.test/forecast/you/2027?checkout=year&order=${r.body.key}&session_id={CHECKOUT_SESSION_ID}`);
  for (const c of stripeCalls) assert.doesNotMatch(decodeURIComponent(c.body), /1985|06-14|08:20|Sydney|33\.87|151\.2/);
  // Ordering again closes the first page, so it can't be paid twice.
  const again = await order(ADA);
  assert.equal(again.body.key, r.body.key); assert.equal([...sessions.values()].filter(s => s.status === "open").length, 1);
});

test("an unpaid order writes nothing, whatever the browser claims", async () => {
  const { key } = (await order(ADA)).body;
  for (const q of ["", "?session_id=" + lastSession().id, "?session_id=cs_made_up", "?session_id=../x"]) {
    const r = await call("GET", "/api/personal-years/" + key + q, BUYER);
    assert.equal(r.body.status, "unpaid", q); assert.equal(r.body.text, undefined);
  }
  assert.equal((await call("POST", "/api/personal-years/" + key + "/write", BUYER)).status, 404);
  assert.equal(aiCalls.length, 0);
});

test("paid: written from Stripe's message alone, kept, and not sold twice", async () => {
  const { key } = (await order(ADA)).body, s = pay(lastSession().id);
  assert.equal((await webhook(s)).result, "year");
  const r = await ready(key);
  assert.equal(r.body.status, "ready"); assert.equal(r.body.text.chapters.length, 4); assert.equal(r.body.person.date, "1985-06-14");
  assert.equal(aiCalls.length, 7);
  await webhook(s); await webhook(s, "checkout.session.async_payment_succeeded");
  assert.deepEqual((await order(ADA)).body, { key, paid: true });
  assert.equal((await ready(key)).body.status, "ready"); assert.equal(aiCalls.length, 7, "written once");
  const list = (await call("GET", "/api/personal-years", BUYER)).body.years;
  assert.deepEqual(list.map(y => [y.key, y.year, y.ready]), [[key, 2027, true]]);
  const mine = (await call("GET", "/api/me/export", BUYER)).body.personal_years;
  assert.equal(mine.length, 1); assert.equal(mine[0].birth.lat, -33.87, "rounded to about 1 km");
});

test("back before Stripe's message: the page's own check is enough", async () => {
  const { key } = (await order({ ...ADA, date: "1990-03-02" })).body, s = pay(lastSession().id);
  const r = await call("GET", `/api/personal-years/${key}?session_id=${s.id}`, BUYER);
  assert.ok(["writing", "ready"].includes(r.body.status)); assert.equal(r.body.paid, true);
  assert.equal((await ready(key)).body.status, "ready");
});

test("someone else's order or payment opens nothing", async () => {
  const mine = (await order({ ...ADA, date: "1991-04-05" })).body, paid = pay(lastSession().id);
  assert.equal((await call("GET", "/api/personal-years/" + mine.key, OTHER)).status, 404);
  const theirs = (await order({ ...ADA, date: "1991-04-05" }, OTHER)).body;
  assert.notEqual(theirs.key, mine.key);
  assert.equal((await call("GET", `/api/personal-years/${theirs.key}?session_id=${paid.id}`, OTHER)).body.status, "unpaid");
  assert.equal((await webhook({ ...paid, metadata: { ...paid.metadata, app: "another-site" } })).result, "ignored");
});

test("if the writing fails, trying again is free", async () => {
  const { key } = (await order({ ...ADA, date: "1979-11-30" })).body;
  aiFails = true;
  await webhook(pay(lastSession().id));
  assert.equal((await ready(key)).status, 502);
  aiFails = false;
  assert.equal((await call("POST", "/api/personal-years/" + key + "/write", BUYER)).status, 200);
  assert.equal((await ready(key)).body.status, "ready");
});

test("deleting the account removes its years", async () => {
  assert.equal((await call("DELETE", "/api/me", BUYER, { confirm: "DELETE" })).body.deleted, true);
  assert.deepEqual((await call("GET", "/api/personal-years", BUYER)).body.years || [], []);
});

// ── Without an account ───────────────────────────────────────────────────────
const guestOrder = p => call("POST", "/api/guest-years", null, p);
const guestReady = async code => { for (let i = 0; i < 100; i++) { const r = await call("GET", "/api/guest-years/" + code); if (r.body.status !== "writing") return r; await new Promise(s => setTimeout(s, 40)); } throw new Error("never finished"); };

test("a year can be bought without an account, and opened by its private link", async () => {
  assert.equal((await call("GET", "/api/config")).body.guestYears, true);
  assert.equal((await call("POST", "/api/guest-years", null, ADA, offBase)).status, 404);
  const r = await guestOrder(ADA);
  assert.equal(r.status, 200); assert.match(r.body.url, /^https:\/\/checkout\.stripe\.test\//);
  assert.deepEqual(Object.keys(r.body).sort(), ["paid", "url"]);                      // no way in before it's paid for
  const s = lastSession(), sent = Object.fromEntries(s.form);
  assert.equal(s.metadata.guest, "1"); assert.equal(s.metadata.user_id, undefined); assert.equal(s.customer, null);
  assert.equal(sent["line_items[0][price_data][unit_amount]"], "300");
  assert.equal(JSON.stringify(sent).includes("1985"), false);                         // Stripe isn't told the birth date
  assert.equal(JSON.stringify(sent).includes("151.2"), false);

  // Not paid yet: Stripe's id opens nothing, and neither does the order's id alone.
  assert.deepEqual((await call("GET", "/api/guest-years/" + s.id)).body, { status: "unpaid" });
  assert.equal((await call("GET", "/api/guest-years/" + s.metadata.year_key)).status, 404);

  pay(s.id);
  const first = await call("GET", "/api/guest-years/" + s.id);
  assert.equal(first.body.paid, true); assert.equal(first.body.guest, true); assert.match(first.body.key, /^[0-9a-f]{40}\.[0-9a-f]{40}$/);
  const done = await guestReady(first.body.key);
  assert.equal(done.body.status, "ready"); assert.equal(done.body.person.date, ADA.date); assert.ok(done.body.text.summary);
  // Written once, however often it's opened, and the webhook arriving late changes nothing.
  const calls = aiCalls.length;
  assert.equal((await webhook(s)).result, "year");
  assert.equal((await guestReady(first.body.key)).body.status, "ready"); assert.equal(aiCalls.length, calls);

  // A changed code, or an account's route, doesn't open it.
  const bad = first.body.key.slice(0, -1) + (first.body.key.endsWith("0") ? "1" : "0");
  assert.equal((await call("GET", "/api/guest-years/" + bad)).status, 404);
  assert.equal((await call("DELETE", "/api/guest-years/" + bad)).status, 404);
  assert.equal((await call("GET", "/api/personal-years/" + s.metadata.year_key, OTHER)).status, 404);

  assert.equal((await call("DELETE", "/api/guest-years/" + first.body.key)).status, 200);
  assert.equal((await call("GET", "/api/guest-years/" + first.body.key)).status, 404);
});

test("the webhook alone is enough for a guest order, and guests must be 18", async () => {
  await guestOrder({ ...ADA, date: "1990-02-03" });
  const s = lastSession(); pay(s.id);
  assert.equal((await webhook(s)).result, "year");
  assert.equal((await webhook({ ...s, payment_status: "unpaid" })).result, "ignored");
  const young = new Date(); young.setUTCFullYear(young.getUTCFullYear() - 17);
  const r = await guestOrder({ ...ADA, date: young.toISOString().slice(0, 10) });
  assert.equal(r.status, 400); assert.equal(r.body.error, "under 18");
});

test("an account's checkout can't be used to open a guest year", async () => {
  assert.equal((await order({ ...ADA, date: "1979-09-09" }, OTHER)).status, 200);
  const s = lastSession(); pay(s.id);
  assert.equal((await call("GET", "/api/guest-years/" + s.id)).status, 404);
});

test("steps are counted as totals, for known steps and ads only", async () => {
  const step = b => call("POST", "/api/year-step", null, b);
  assert.equal((await step({ step: "view", from: "div-1" })).status, 200);
  assert.equal((await step({ step: "view", from: "someone@example.com" })).status, 200);   // kept as "other"
  assert.equal((await step({ step: "nope" })).status, 400);
  assert.equal((await call("POST", "/api/year-step", null, { step: "view" }, offBase)).status, 404);
});

// ── The email ────────────────────────────────────────────────────────────────
const mailTo = async (to, count = 1) => { for (let i = 0; i < 100; i++) { const m = mails.filter(x => x.to[0] === to); if (m.length >= count) return m; await new Promise(r => setTimeout(r, 40)); } return mails.filter(x => x.to[0] === to); };
const guestPaid = async (date, email) => { await guestOrder({ ...ADA, date }); const s = pay(lastSession().id); s.customer_details = { email }; s.created = Date.UTC(2027, 0, 2, 7, 25) / 1000; return s; };

test("a buyer is emailed their year and its private link, once", async () => {
  assert.equal((await call("GET", "/api/config")).body.yearEmail, true);
  assert.equal((await call("GET", "/api/config", null, null, offBase)).body.yearEmail, undefined);
  const s = await guestPaid("1982-01-09", "ada@example.com");
  const [hook, page] = await Promise.all([webhook(s), call("GET", "/api/guest-years/" + s.id)]);       // both at the same moment
  assert.equal(hook.result, "year");
  const code = page.body.key; await guestReady(code); await webhook(s); await call("GET", "/api/guest-years/" + s.id);
  const [m] = await mailTo("ada@example.com"); await new Promise(r => setTimeout(r, 150));
  assert.equal(mails.filter(x => x.to[0] === "ada@example.com").length, 1);
  assert.equal(m.subject, "Your 2027 is ready"); assert.equal(m.reply_to, "hello@madehappen.com"); assert.match(m.from, /^Divinaity /); assert.ok(m.once);
  for (const v of [m.html, m.text]) {
    assert.ok(v.includes("https://divinaity.test/forecast/you/2027#year=" + code));
    assert.ok(v.includes("US$3.00, paid 2 January 2027")); assert.ok(v.includes("gently gently"));
    assert.equal(v.includes("1982"), false); assert.equal(v.includes("undefined"), false); assert.equal(v.includes("Sydney"), false);
  }
});

test("if the year can't be written yet, the email still confirms the order", async () => {
  aiFails = true;
  try { const s = await guestPaid("1981-02-10", "late@example.com"); await webhook(s); const [m] = await mailTo("late@example.com"); assert.equal(m.subject, "Your 2027: we've got your order"); assert.ok(m.text.includes("#year=")); assert.ok(m.text.includes("US$3.00")); }
  finally { aiFails = false; }
});

test("an email that's refused doesn't stop the year being opened", async () => {
  mailFails = 1;
  const s = await guestPaid("1980-03-11", "refused@example.com"); await webhook(s);
  const r = await guestReady((await call("GET", "/api/guest-years/" + s.id)).body.key);
  assert.equal(r.body.status, "ready"); mailFails = 0;
});

test("a buyer with an account gets it too, without a private link", async () => {
  assert.equal((await order({ ...ADA, date: "1978-04-12" }, OTHER)).status, 200);
  const s = pay(lastSession().id); s.customer_details = { email: "other@example.com" }; await webhook(s);
  const [m] = await mailTo("other@example.com");
  assert.ok(m.text.includes("https://divinaity.test/forecast/you/2027\n")); assert.equal(m.html.includes("#year="), false); assert.ok(m.text.includes("sign in"));
});

test("a year can be sent again by its link, a few times a day", async () => {
  const s = await guestPaid("1977-05-13", "typo@example.con"), code = (await call("GET", "/api/guest-years/" + s.id)).body.key; await guestReady(code);
  const again = (email, c = code) => call("POST", "/api/guest-years/" + c + "/email", null, { email });
  assert.equal((await again("not an email")).status, 400);
  assert.equal((await again("a@example.com,b@example.com")).status, 400);
  assert.equal((await again("right@example.com", code.slice(0, 41) + "0".repeat(40))).status, 404);
  for (let i = 0; i < 3; i++) assert.equal((await again("right@example.com")).status, 200);
  assert.equal((await again("right@example.com")).status, 429);
  assert.equal((await mailTo("right@example.com", 3)).length, 3);
});
