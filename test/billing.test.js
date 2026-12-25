// Billing against a fake Stripe API, with webhooks signed the way Stripe signs them.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import Stripe from "stripe";

const SECRET = "whsec_test_secret";
const calls = [];
let fake, server, base;
// What the fake Stripe holds: the server reads subscriptions from here, as it does from Stripe.
const subs = new Map(), sessions = new Map(), gone = new Set();
let portalConfigs = [], customers = 0, limited = false;
const subscription = (status, extra = {}) => ({
  id: "sub_1", object: "subscription", customer: "cus_1", status, cancel_at_period_end: false, metadata: { user_id: "u-buyer", app: "divinaity" },
  items: { data: [{ current_period_end: 1893456000, price: { id: "price_m", recurring: { interval: "month" } } }] }, ...extra,
});

// Puts a subscription into the state Stripe has it in, and returns it for an event.
const inStripe = sub => { subs.set(sub.id, sub); return sub; };

before(async () => {
  fake = http.createServer((req, res) => {
    let body = "";
    req.on("data", c => body += c);
    req.on("end", () => {
      const u = new URL(req.url, "http://x"), q = u.searchParams, b = new URLSearchParams(body), path = u.pathname;
      calls.push({ method: req.method, path, query: u.search, body: b });
      res.setHeader("content-type", "application/json");
      const send = o => res.end(JSON.stringify(o));
      // A restricted key that may read prices and write what the site sells, and no more.
      if (limited && req.method === "GET" && path !== "/v1/prices") { res.statusCode = 403;
        return send({ error: { type: "invalid_request_error", message: "The provided key does not have the required permissions for this endpoint" } }); }
      const missing = what => { res.statusCode = 404; send({ error: { type: "invalid_request_error", code: "resource_missing", message: "No such " + what } }); };
      let m;
      if (path === "/v1/prices") return send({ object: "list", data: [{ id: "price_" + q.get("lookup_keys[0]") }] });
      if (path === "/v1/customers") return send({ id: "cus_" + (++customers), object: "customer" });
      if ((m = /^\/v1\/customers\/(\w+)$/.exec(path))) return gone.has(m[1]) ? missing("customer") : send({ id: m[1], object: "customer" });
      if (path === "/v1/checkout/sessions" && req.method === "GET")
        return send({ object: "list", data: [...sessions.values()].filter(s => s.customer === q.get("customer") && s.status === q.get("status")) });
      if (path === "/v1/checkout/sessions") {
        if (gone.has(b.get("customer"))) return missing("customer");
        const id = "cs_" + (sessions.size + 1);
        sessions.set(id, { id, object: "checkout.session", mode: b.get("mode"), status: "open", customer: b.get("customer"), metadata: { app: b.get("metadata[app]") } });
        return send({ ...sessions.get(id), url: "https://checkout.stripe.test/" + id });
      }
      if ((m = /^\/v1\/checkout\/sessions\/(\w+)\/expire$/.exec(path))) { sessions.get(m[1]).status = "expired"; return send(sessions.get(m[1])); }
      if (path === "/v1/billing_portal/configurations") return send({ object: "list", data: portalConfigs });
      if (path === "/v1/billing_portal/sessions") return send({ id: "bps_1", url: "https://billing.stripe.test/p" });
      if (path === "/v1/subscriptions") return send({ object: "list", data: [...subs.values()].filter(s => s.customer === q.get("customer")) });
      if ((m = /^\/v1\/subscriptions\/(\w+)$/.exec(path))) {
        if (!subs.has(m[1])) return missing("subscription");
        if (req.method === "DELETE") subs.set(m[1], { ...subs.get(m[1]), status: "canceled" });
        return send(subs.get(m[1]));
      }
      missing("path");
    });
  });
  await new Promise(r => fake.listen(0, r));
  const port = 22000 + Math.floor(Math.random() * 1000);
  base = "http://localhost:" + port;
  const env = { ...process.env, PORT: String(port), ANTHROPIC_API_KEY: "test", AUTH_TEST_TOKENS: "1",
    STRIPE_SECRET_KEY: "sk_test_x", STRIPE_WEBHOOK_SECRET: SECRET, STRIPE_API_BASE: "http://localhost:" + fake.address().port, PUBLIC_URL: "https://divinatey.test" };
  delete env.SUPABASE_URL; delete env.SUPABASE_SERVICE_ROLE_KEY; delete env.SUPABASE_SERVICE_KEY;
  server = spawn(process.execPath, ["server/index.js"], { env, stdio: ["ignore", "pipe", "inherit"] });
  await new Promise(r => server.stdout.on("data", r));
});
after(() => { server.kill(); fake.close(); });

const BUYER = "test:u-buyer:buyer@example.com:free";
const call = (method, path, token, body) => fetch(base + path, {
  method, headers: { "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}) },
  body: body ? JSON.stringify(body) : undefined,
}).then(async r => ({ status: r.status, body: await r.json() }));
const checkouts = () => calls.filter(c => c.method === "POST" && c.path === "/v1/checkout/sessions").map(c => c.body);
let n = 0;
function webhook(type, object, { signed = true } = {}) {
  const payload = JSON.stringify({ id: "evt_" + (++n), object: "event", type, data: { object } });
  const sig = signed ? Stripe.webhooks.generateTestHeaderString({ payload, secret: SECRET }) : "t=1,v1=bad";
  return fetch(base + "/api/stripe/webhook", { method: "POST", headers: { "content-type": "application/json", "stripe-signature": sig }, body: payload })
    .then(async r => ({ status: r.status, body: await r.json(), payload }));
}

test("config says billing is on", async () => {
  assert.equal((await call("GET", "/api/config")).body.billing, true);
});

test("checkout: signed in only, the right price, one Stripe customer per account", async () => {
  assert.equal((await call("POST", "/api/billing/checkout", null, { kind: "monthly" })).status, 401);
  const r = await call("POST", "/api/billing/checkout", BUYER, { kind: "monthly", returnPath: "/preview/account" });
  assert.equal(r.status, 200);
  assert.equal(r.body.url, "https://checkout.stripe.test/cs_1");
  const s = checkouts()[0];
  assert.equal(s.get("mode"), "subscription");
  assert.equal(s.get("line_items[0][price]"), "price_divinatey_monthly");
  assert.equal(s.get("client_reference_id"), "u-buyer");
  assert.equal(s.get("customer"), "cus_1");
  assert.equal(s.get("success_url"), "https://divinatey.test/preview/account?checkout=success");
  await call("POST", "/api/billing/checkout", BUYER, { kind: "yearly", returnPath: "https://evil.example/" });
  const s2 = checkouts()[1];
  assert.equal(s2.get("line_items[0][price]"), "price_divinatey_yearly");
  assert.equal(s2.get("success_url"), "https://divinatey.test/account?checkout=success", "unknown return paths fall back to /account");
  assert.equal(calls.filter(c => c.path === "/v1/customers").length, 1, "customer reused");
  const b = await call("POST", "/api/billing/checkout", "test:u-nosub:n@example.com:free", { kind: "bundle", returnPath: "/" });
  assert.equal(b.status, 200, "anyone signed in can buy a bundle");
  const sb = checkouts().at(-1);
  assert.equal(sb.get("mode"), "payment");
  assert.equal(sb.get("line_items[0][price]"), "price_divinaity_bundle");
  assert.equal(sb.get("success_url"), "https://divinatey.test/?checkout=bundle");
  assert.equal((await call("POST", "/api/billing/checkout", BUYER, { kind: "extra" })).status, 400, "the old extra question is gone");
  assert.equal((await call("POST", "/api/billing/checkout", BUYER, { kind: "lifetime" })).status, 400);
});

test("webhooks: signature checked, subscription turns the plan on and off, duplicates ignored", async () => {
  assert.equal((await webhook("checkout.session.completed", {}, { signed: false })).status, 400);

  inStripe(subscription("active"));
  const done = await webhook("checkout.session.completed", { id: "cs_1", mode: "subscription", customer: "cus_1", subscription: "sub_1", client_reference_id: "u-buyer", metadata: { user_id: "u-buyer", kind: "monthly", app: "divinaity" } });
  assert.equal(done.body.result, "subscribed");
  let me = (await call("GET", "/api/me", BUYER)).body;
  assert.equal(me.plan, "paid");
  assert.equal(me.billing.subscribed, true);
  assert.equal(me.billing.interval, "month");
  assert.equal(me.billing.renewsAt, "2030-01-01T00:00:00.000Z");
  assert.equal((await call("POST", "/api/billing/checkout", BUYER, { kind: "monthly" })).status, 409, "already subscribed");

  // The same event delivered twice is applied once.
  const again = await fetch(base + "/api/stripe/webhook", { method: "POST", headers: { "content-type": "application/json",
    "stripe-signature": Stripe.webhooks.generateTestHeaderString({ payload: done.payload, secret: SECRET }) }, body: done.payload }).then(r => r.json());
  assert.equal(again.result, "duplicate");

  await webhook("customer.subscription.updated", inStripe(subscription("active", { cancel_at_period_end: true })));
  me = (await call("GET", "/api/me", BUYER)).body;
  assert.equal(me.plan, "paid");
  assert.equal(me.billing.cancelAtPeriodEnd, true);

  await webhook("customer.subscription.updated", inStripe(subscription("past_due")));
  assert.equal((await call("GET", "/api/me", BUYER)).body.plan, "paid", "a failed renewal keeps access while Stripe retries");

  // Bundles: 20 credits each, also for subscribers.
  const unpaid = await webhook("checkout.session.completed", { id: "cs_3", mode: "payment", payment_status: "unpaid", customer: "cus_1", client_reference_id: "u-buyer", metadata: { user_id: "u-buyer", kind: "bundle", app: "divinaity" } });
  assert.equal(unpaid.body.result, "ignored", "nothing until it's paid");
  // Other sites share the Stripe account: their payments must not touch this app.
  const foreign = await webhook("checkout.session.completed", { id: "cs_x", mode: "payment", payment_status: "paid", customer: "cus_1", client_reference_id: "u-buyer", metadata: { user_id: "u-buyer", kind: "bundle" } });
  assert.equal(foreign.body.result, "ignored", "another site's checkout is ignored");
  const foreignSub = await webhook("customer.subscription.deleted", { ...subscription("canceled"), id: "sub_x", metadata: { user_id: "u-buyer" } });
  assert.equal(foreignSub.body.result, "ignored", "another site's subscription is ignored");
  assert.equal((await call("GET", "/api/me", BUYER)).body.plan, "paid");
  const bundle = await webhook("checkout.session.completed", { id: "cs_2", mode: "payment", payment_status: "paid", customer: "cus_1", client_reference_id: "u-buyer", metadata: { user_id: "u-buyer", kind: "bundle", app: "divinaity" } });
  assert.equal(bundle.body.result, "bundle");
  assert.equal((await call("GET", "/api/me", BUYER)).body.credits, 20);
  assert.equal((await call("POST", "/api/billing/checkout", BUYER, { kind: "bundle" })).status, 200);

  const portal = await call("POST", "/api/billing/portal", BUYER, { returnPath: "/account" });
  assert.equal(portal.body.url, "https://billing.stripe.test/p");

  await webhook("customer.subscription.deleted", inStripe(subscription("canceled")));
  me = (await call("GET", "/api/me", BUYER)).body;
  assert.equal(me.plan, "free");
  assert.equal(me.billing.subscribed, false);
  assert.equal(me.member, true, "credits bought keep the account's saved charts");
});

// One account with its own Stripe customer, and shorthands for its subscriptions.
function person(name) {
  const id = "u-" + name, customer = "cus_" + name;
  const sub = (key, status, extra) => subscription(status, { id: "sub_" + name + key, customer, metadata: { user_id: id, app: "divinaity" }, ...extra });
  return { id, customer, sub, token: `test:${id}:${name}@example.com:free`,
    paidFor: (mode, extra) => webhook("checkout.session.completed", { id: "cs_" + name + Math.random(), mode, payment_status: "paid", customer, client_reference_id: id,
      metadata: { user_id: id, kind: mode === "payment" ? "bundle" : "monthly", app: "divinaity" }, ...extra }) };
}
const meOf = async p => (await call("GET", "/api/me", p.token)).body;

test("events that arrive late or out of order leave the plan as Stripe has it", async () => {
  const a = person("order");
  inStripe(a.sub("1", "active"));
  await a.paidFor("subscription", { subscription: "sub_order1" });
  await webhook("customer.subscription.created", a.sub("1", "incomplete"));
  assert.equal((await meOf(a)).plan, "paid", "an older 'incomplete' event doesn't switch Premium off");
  await webhook("customer.subscription.deleted", inStripe(a.sub("1", "canceled")));
  assert.equal((await meOf(a)).plan, "free");
  await webhook("customer.subscription.updated", a.sub("1", "active"));
  assert.equal((await meOf(a)).plan, "free", "an older 'active' event doesn't bring it back");
});

test("with an old subscription and a new one, the live one counts", async () => {
  const a = person("two");
  inStripe(a.sub("old", "active")); inStripe(a.sub("new", "active"));
  await a.paidFor("subscription", { subscription: "sub_twonew" });
  await a.paidFor("subscription", { subscription: "sub_twoold" });
  await webhook("customer.subscription.deleted", inStripe(a.sub("old", "canceled")));
  assert.equal((await meOf(a)).plan, "paid", "ending one keeps Premium while the other is paid for");
  // The same, when the old one was made under another Stripe customer.
  await webhook("customer.subscription.deleted", inStripe(a.sub("older", "canceled", { customer: "cus_before" })));
  assert.equal((await meOf(a)).plan, "paid");
  await webhook("customer.subscription.deleted", inStripe(a.sub("new", "canceled")));
  assert.equal((await meOf(a)).plan, "free");
});

test("Premium can't be paid for twice from two tabs", async () => {
  const a = person("tabs");
  const buy = kind => call("POST", "/api/billing/checkout", a.token, { kind });
  assert.equal((await buy("bundle")).status, 200);
  assert.equal((await buy("monthly")).status, 200);
  assert.equal((await buy("yearly")).status, 200);
  const mine = [...sessions.values()].slice(-3);
  assert.deepEqual(mine.map(s => [s.mode, s.status]), [["payment", "open"], ["subscription", "expired"], ["subscription", "open"]], "the earlier Premium page is closed");
  // Paid in one tab; the webhook hasn't arrived yet when the other tab tries.
  inStripe(a.sub("1", "active", { customer: mine[0].customer }));
  const again = await buy("monthly");
  assert.equal(again.status, 409); assert.equal(again.body.error, "already_subscribed");
  assert.equal((await meOf(a)).plan, "paid", "and Premium is switched on from what Stripe says");
});

test("bundles: a code that covers the whole price, and slow payment methods", async () => {
  const a = person("free100"), b = person("slow");
  assert.equal((await a.paidFor("payment", { payment_status: "no_payment_required" })).body.result, "bundle");
  assert.equal((await meOf(a)).credits, 20);
  const session = { id: "cs_slow", mode: "payment", customer: b.customer, client_reference_id: b.id, metadata: { user_id: b.id, kind: "bundle", app: "divinaity" } };
  assert.equal((await webhook("checkout.session.completed", { ...session, payment_status: "unpaid" })).body.result, "ignored");
  assert.equal((await meOf(b)).credits, 0, "nothing until the money lands");
  assert.equal((await webhook("checkout.session.async_payment_succeeded", { ...session, payment_status: "paid" })).body.result, "bundle");
  assert.equal((await meOf(b)).credits, 20);
});

test("a Stripe customer that no longer exists is replaced, so checkout still opens", async () => {
  const a = person("newkey"), buy = () => call("POST", "/api/billing/checkout", a.token, { kind: "bundle" });
  await buy();
  const first = [...sessions.values()].at(-1).customer;
  gone.add(first);
  assert.equal((await buy()).status, 200);
  assert.notEqual([...sessions.values()].at(-1).customer, first);
});

test("Manage billing opens this app's own portal settings", async () => {
  const a = person("portal");
  await call("POST", "/api/billing/checkout", a.token, { kind: "bundle" });
  const open = async () => { assert.equal((await call("POST", "/api/billing/portal", a.token, {})).status, 200); return calls.filter(c => c.path === "/v1/billing_portal/sessions").at(-1).body.get("configuration"); };
  assert.equal(await open(), null, "none set up: Stripe's default");
  portalConfigs = [{ id: "bpc_other", metadata: { app: "elsewhere" } }, { id: "bpc_ours", metadata: { app: "divinatey" } }];
  assert.equal(await open(), "bpc_ours");
});

test("deleting an account ends every subscription with Stripe first", async () => {
  const a = person("leaver");
  inStripe(a.sub("1", "active")); inStripe(a.sub("2", "past_due")); inStripe(a.sub("3", "canceled"));
  inStripe(a.sub("x", "active", { metadata: { user_id: a.id } }));                 // another site's
  await a.paidFor("subscription", { subscription: "sub_leaver1" });
  await call("POST", "/api/billing/checkout", a.token, { kind: "bundle" });
  assert.equal((await meOf(a)).plan, "paid");
  const r = await call("DELETE", "/api/me", a.token, { confirm: "DELETE" });
  assert.deepEqual(r.body, { deleted: true });
  assert.deepEqual(["1", "2", "3", "x"].map(k => subs.get("sub_leaver" + k).status), ["canceled", "canceled", "canceled", "active"]);
  assert.ok(![...sessions.values()].some(s => s.customer === a.customer && s.status === "open"), "no checkout page left open");
});

test("a Stripe key that can't look things up still sells, switches Premium on and off, and cancels", async () => {
  const a = person("limited"), buy = kind => call("POST", "/api/billing/checkout", a.token, { kind }).then(r => r.status);
  limited = true;
  try {
    assert.equal(await buy("bundle"), 200);
    await a.paidFor("payment");
    assert.equal(await buy("bundle"), 200, "again, now that there's a Stripe customer to look up");
    assert.equal(await buy("monthly"), 200);
    assert.equal((await webhook("customer.subscription.created", inStripe(a.sub("1", "active")))).body.result, "subscription_active");
    let me = await meOf(a);
    assert.equal(me.plan, "paid"); assert.equal(me.credits, 20);
    assert.equal((await call("POST", "/api/billing/portal", a.token, {})).status, 200);
    await webhook("customer.subscription.deleted", a.sub("1", "active"));
    assert.equal((await meOf(a)).plan, "free");
    await webhook("customer.subscription.created", inStripe(a.sub("2", "active")));
    assert.equal((await call("DELETE", "/api/me", a.token, { confirm: "DELETE" })).status, 200);
    assert.equal(subs.get("sub_limited2").status, "canceled");
  } finally { limited = false; }
});
