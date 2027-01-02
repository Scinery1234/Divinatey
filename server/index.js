import express from "express";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import { divineReading, isValidSeed, describeReading } from "../shared/oracle.js";
import { getQuantumSeed } from "./seed.js";
import { interpretReading, chat, chartChat, partnerChat, writeText, linkedChat, OracleRefusal } from "./oracle-ai.js";
import { rateLimit, dailyDraws } from "./rate-limit.js";
import { freeChartLimit } from "./free-limit.js";
import { createStore, GUEST, SLOTS, isMissingSchema } from "./store.js";
import { createBilling, BillingError, BUNDLE_CREDITS } from "./billing.js";
import { securityHeaders } from "./headers.js";
import { searchPlaces, warmPlaces, chartChatContext, chartFactCards, guidePrompt, readingPrompt, parseChartInput, renderChart, chartKey, systemMeta, ChartInputError, parsePartnerInput, partnerReading, partnerChatContext, chatIdentity } from "./astro.js";
import { freePart, parsePersonInput, personalFacts } from "./personal-forecast.js";
import { createMailer, yearMail } from "./year-mail.js";
import { finished, progress, startWriting, writingById, writingFor } from "./personal-text.js";
import { visitorAddress } from "./visitor.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(here, "..", "dist");
const PORT = Number(process.env.PORT) || 8787;

const MAX_HISTORY = 19; // odd, so the trimmed history still starts with the user
const MAX_TEXT = 2000;

const app = express();
app.disable("x-powered-by");
visitorAddress(app);
app.use(securityHeaders());
// Stripe webhook: needs the raw body to check Stripe's signature, so it comes
// before the JSON parser. (billing is created with the account routes below.)
app.post("/api/stripe/webhook", express.raw({ type: "application/json", limit: "1mb" }), async (req, res) => {
  if (!billing) return res.status(404).json({ error: "billing off" });
  try {
    const result = await billing.webhook(req.body, req.get("stripe-signature"));
    console.log("Stripe webhook:", result);
    res.json({ received: true, result });
  } catch (err) {
    if (err instanceof BillingError) return res.status(err.status).json({ error: err.code });
    console.error("Stripe webhook failed:", err);
    res.status(500).json({ error: "internal" });      // Stripe retries
  }
});

app.use(express.json({ limit: "64kb" }));
app.use((req, res, next) => {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "X-Frame-Options": "DENY",
  });
  next();
});

// Paid preview (/preview in the app): every paid feature unlocked for anyone
// with the preview password, for testing before payments exist.
// PAID_PREVIEW=0 switches it off.
//
// The password (PREVIEW_PASSWORD) is exchanged at /api/preview/unlock for a
// token that's good for 30 days; requests send it as X-Preview-Token. Tokens
// are signed with a key made from the password, so changing the password
// locks everyone out again.
const PREVIEW_ON = process.env.PAID_PREVIEW !== "0";
// No default: the repository is public. Without PREVIEW_PASSWORD the preview stays locked.
const PREVIEW_PASSWORD = (process.env.PREVIEW_PASSWORD || "").trim();
if (PREVIEW_ON && !PREVIEW_PASSWORD) console.warn("PREVIEW_PASSWORD is not set: the paid preview at /preview can't be opened.");
const PREVIEW_KEY = crypto.createHash("sha256").update("divinatey-preview|" + PREVIEW_PASSWORD + "|" + (process.env.FREE_LIMIT_SECRET || "")).digest();
const PREVIEW_TOKEN_DAYS = 30;
const previewSig = exp => crypto.createHmac("sha256", PREVIEW_KEY).update("preview|" + exp).digest("base64url");
const newPreviewToken = () => { const exp = Date.now() + PREVIEW_TOKEN_DAYS * 864e5; return exp + "." + previewSig(exp); };
function previewTokenOk(t) {
  if (!PREVIEW_PASSWORD) return false;
  const m = /^(\d{10,16})\.([\w-]{43})$/.exec(t || "");
  if (!m || Number(m[1]) < Date.now()) return false;
  const want = Buffer.from(previewSig(m[1])), got = Buffer.from(m[2]);
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}
const sameText = (a, b) => {
  const x = crypto.createHash("sha256").update(String(a)).digest(), y = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
};
// Usage counts per UTC day and feature, kept in the store (Supabase table
// preview_usage) and readable at /preview/usage. Counting never blocks a request.
const today = () => new Date().toISOString().slice(0, 10);
let previewDay = "", previewVisitors = new Set();
function countPreview(kind) {
  store.bumpPreview(today(), kind).catch(err => console.error("Couldn't count preview use (run supabase/migrations/0007_preview_usage.sql?):", err.message || err));
}
const previewChatLimit = rateLimit({ windowMs: 10 * 60 * 1000, max: Number(process.env.PREVIEW_CHAT_PER_10MIN) || 20 });
const unlockLimit = rateLimit({ windowMs: 10 * 60 * 1000, max: 10 });
app.post("/api/preview/unlock", unlockLimit, (req, res) => {
  if (!PREVIEW_ON) return res.status(404).json({ error: "preview_off" });
  if (!PREVIEW_PASSWORD) return res.status(503).json({ error: "no_password" });
  const ok = typeof (req.body && req.body.password) === "string" && sameText(req.body.password.trim().toLowerCase(), PREVIEW_PASSWORD.toLowerCase());
  countPreview(ok ? "unlock" : "unlock_failed");
  if (!ok) return res.status(401).json({ error: "wrong_password" });
  res.json({ token: newPreviewToken(), days: PREVIEW_TOKEN_DAYS });
});
app.use("/api", (req, res, next) => {
  req.preview = false;
  if (!PREVIEW_ON || req.get("x-paid-preview") !== "1") return next();
  const token = req.get("x-preview-token");
  // /api/config is read before the password screen; everything else needs the password.
  if (!previewTokenOk(token)) return req.path === "/config" ? next() : res.status(401).json({ error: "preview_locked" });
  req.preview = true;
  if (req.method === "POST") {
    const day = today();
    if (day !== previewDay) { previewDay = day; previewVisitors = new Set(); }
    if (!previewVisitors.has(token)) { previewVisitors.add(token); countPreview("visitor"); }
    countPreview(req.path.replace(/^\/+/, "").replace(/\/\d+$/, "") || "other");
  }
  next();
});
app.get("/api/preview/usage", (req, res) => {
  if (!req.preview) return res.status(401).json({ error: "preview_locked" });
  const since = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10);
  store.previewUsage(since).then(rows => res.json({ rows }), err => sendError(res, err));
});

const aiLimit = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: Number(process.env.RATE_LIMIT_PER_10MIN) || 40,
});

// Readings are recomputed from the seed on every request, so the client can
// never put arbitrary content into the oracle's prompts.
function readingFrom(req, res) {
  const seed = req.body && req.body.seed;
  if (!isValidSeed(seed)) {
    res.status(400).json({ error: "invalid seed" });
    return null;
  }
  return divineReading(seed);
}

// Why Claude's API turned a request down, in terms the site owner can act on.
function upstreamReason(err) {
  const m = (err.message || "").toLowerCase();
  if (err.status === 401 || err.status === 403) return "key";
  if (m.includes("credit balance") || m.includes("billing")) return "credit";
  if (err.status === 404 || (err.status === 400 && m.includes("model"))) return "model";
  if (err.status === 529 || m.includes("overloaded")) return "overloaded";
  if (err.status >= 500 || !err.status) return "outage";
  return "request";
}

function sendError(res, err) {
  if (err instanceof OracleRefusal) return res.status(422).json({ error: "refused" });
  if (err instanceof Anthropic.RateLimitError) return res.status(503).json({ error: "busy" });
  if (err instanceof Anthropic.APIError) {
    console.error("Anthropic API error", err.status, err.message);
    return res.status(502).json({ error: "upstream", reason: upstreamReason(err), status: err.status || null });
  }
  if (isMissingSchema(err)) {
    console.error("Database table or column missing — run the Supabase migrations (see /api/health):", err.message);
    return res.status(503).json({ error: "setup_needed" });
  }
  console.error(err);
  return res.status(500).json({ error: "internal" });
}

// Missing migrations, checked at startup (and on request) so they're easy to spot.
let schemaMissing = [];
async function checkSchema() {
  if (!store.checkSchema) return [];
  try {
    schemaMissing = await store.checkSchema();
    if (schemaMissing.length) console.error("Supabase migrations not run yet: " + [...new Set(schemaMissing.map(m => m.migration))].join(", ") +
      ". Run them in order in the Supabase SQL editor (supabase/migrations/).");
  } catch (err) { console.error("Couldn't check the database:", err.message || err); }
  return schemaMissing;
}
app.get("/api/health", async (req, res) => {
  const missing = store.accounts ? await checkSchema() : [];
  res.json({ ok: true, charts: true, database: store.accounts ? { ok: !missing.length, missingMigrations: [...new Set(missing.map(m => m.migration))] } : "off" });
});

app.post("/api/draw", async (req, res) => {
  const { seed, source } = await getQuantumSeed();
  res.json({ seed, source, reading: divineReading(seed) });
});

// The interpretation the server wrote for each draw, so the chat can stay
// consistent with what the page shows (kept a day, newest 2000 draws).
// quick: written with the fast model.
const interpretations = new Map();
function rememberInterpretation(seed, interp, quick) {
  interpretations.set(String(seed), { interp, at: Date.now(), quick: !!quick });
  if (interpretations.size > 2000) interpretations.delete(interpretations.keys().next().value);
}
const cap = (v, n) => typeof v === "string" ? v.slice(0, n) : "";
// Prefer the server's own copy; otherwise use the browser's, trimmed to size.
function interpretationFor(seed, reading, fromClient) {
  const kept = interpretations.get(String(seed));
  if (kept && Date.now() - kept.at < 864e5) return kept.interp;
  if (!fromClient || typeof fromClient !== "object") return null;
  const i = fromClient.iching || {}, t = Array.isArray(fromClient.tarot) ? fromClient.tarot : [];
  return {
    iching: { primary: cap(i.primary, 600), lines: cap(i.lines, 400), resulting: cap(i.resulting, 400) },
    // Card names come from the recalculated reading, never from the browser.
    tarot: reading.cards.map(c => {
      const hit = t.find(x => x && x.pos === c.pos);
      return { pos: c.pos, card: c.name, insight: hit ? cap(hit.insight, 400) : "" };
    }),
  };
}

// ── What's free and what's paid ─────────────────────────────────────────────
// Free (no account needed; an account that hasn't paid counts as free):
// GUEST_READINGS_PER_DAY (2) new draws a day per IP, written by the fast model,
// each with one free question.
// Paid, written by the main (deepest) model:
//   • Premium ($20/month or $180/year): PREMIUM_READINGS_PER_MONTH (100) readings
//     and PREMIUM_QUESTIONS_PER_MONTH (300) questions a month (calendar month, UTC),
//     then credits.
//   • Credits ($5 bundle = 20): a reading uses 4, a question 1. Never expire.
// A "reading" is a draw, a chart's AI reading (with its explanations, all month)
// or a partner reading. A "question" is any chat message. Asking again about a
// draw or chart already paid for this month is free.
const GUEST_READINGS = Number(process.env.GUEST_READINGS_PER_DAY) || 2;
const PLAN_LIMITS = {
  reading: Number(process.env.PREMIUM_READINGS_PER_MONTH) || 100,
  question: Number(process.env.PREMIUM_QUESTIONS_PER_MONTH) || 300,
};
const COST = { reading: 4, question: 1 };
const FAST_FREE_READINGS = process.env.FREE_READINGS_FAST !== "0";
const drawsToday = dailyDraws({ secret: process.env.FREE_LIMIT_SECRET });
const monthStart = (d = new Date()) => d.toISOString().slice(0, 8) + "01";
const guestKey = req => "ip|" + req.ip;

// Can this request be paid for? {ok, how}: how is "preview", "again" (already
// paid for this month), "plan" (Premium's monthly allowance) or "credits".
async function allowance(req, kind, key) {
  if (req.preview) return { ok: true, how: "preview" };
  const u = req.user;
  if (!u) return { ok: false };
  const month = monthStart();
  const used = (u.subscriber || key) ? await store.usageKeys(u.id, month, kind) : new Set();
  if (key && used.has(key)) return { ok: true, how: "again" };
  if (u.subscriber && used.size < PLAN_LIMITS[kind]) return { ok: true, how: "plan" };
  if (u.credits >= COST[kind]) return { ok: true, how: "credits" };
  return { ok: false };
}
// Checks and charges in one step, before the answer is written, one request at a time for
// each account: requests sent together can't share a payment. If the answer then fails,
// giveBack() returns what was charged.
async function charge(req, kind, key) {
  const free = a => ({ ...a, giveBack: async () => {} });
  if (req.preview || !req.user) return free(await allowance(req, kind, key));
  const uid = req.user.id, month = monthStart(), entry = key || crypto.randomUUID(), queue = "account|" + uid;
  return inTurn(queue, async () => {
    const a = await allowance(req, kind, key);
    if (!a.ok || a.how === "again") return free(a);
    if (a.how === "credits") {
      const left = await store.spendCredits(uid, COST[kind]);
      if (left < 0) return free({ ok: false });                 // another request used them first
      req.user.credits = left;
    }
    await store.recordUse(uid, month, kind, entry);
    return { ...a, giveBack: () => inTurn(queue, async () => {
      await store.forgetUse(uid, month, kind, entry);
      if (a.how === "credits") req.user.credits = await store.spendCredits(uid, -COST[kind]);
    }).catch(err => console.error("Couldn't give back a charge:", err.message || err)) };
  });
}
// What's left, sent back after each paid answer so the page can show it.
async function balanceFor(req) {
  if (!req.user || req.preview) return null;
  const out = { credits: req.user.credits };
  if (req.user.subscriber) {
    const m = monthStart();
    out.month = Object.fromEntries(await Promise.all(Object.keys(PLAN_LIMITS).map(async k =>
      [k === "reading" ? "readings" : "questions", { used: (await store.usageKeys(req.user.id, m, k)).size, max: PLAN_LIMITS[k] }])));
  }
  return out;
}
// Runs work about one thing one request at a time, in the order they came. Two requests
// for the same draw or chart (a double press, or its sections opened together) are one
// reading: the second waits, then finds it already written or already paid for.
const turns = new Map();
async function inTurn(id, fn) {
  const mine = (turns.get(id) || Promise.resolve()).then(fn);
  const settled = mine.catch(() => {});
  turns.set(id, settled);
  try { return await mine; } finally { if (turns.get(id) === settled) turns.delete(id); }
}
const paymentRequired = (req, res, what) => res.status(402).json({
  error: "payment_required", what, signedIn: !!req.user, subscriber: !!(req.user && req.user.subscriber),
  credits: req.user ? req.user.credits : 0, cost: COST[what],
});

app.post("/api/interpret", aiLimit, (req, res, next) => identifyOptional(req, res, next), async (req, res) => {
  const reading = readingFrom(req, res);
  if (!reading) return;
  const seed = String(req.body.seed);
  await inTurn("draw|" + (req.user ? req.user.id : guestKey(req)) + "|" + seed, () => interpretDraw(req, res, reading, seed));
});
async function interpretDraw(req, res, reading, seed) {
  let undo = () => {};
  try {
    const a = req.preview || (req.user && (req.user.subscriber || req.user.credits > 0)) ? await allowance(req, "reading", seed) : null;
    let premium = !!(a && a.ok), quick = !premium && FAST_FREE_READINGS;
    const kept = interpretations.get(seed);
    // A free reading may reuse a deep one, not the other way round.
    if (kept && Date.now() - kept.at < 864e5 && (!kept.quick || quick)) {
      if (req.user) await keepReading(req.user.id, seed, { interp: kept.interp });
      return res.json({ ...kept.interp, premium: !kept.quick, ...(premium ? {} : { freeQuestion: true }) });
    }
    if (premium) {
      const paid = await charge(req, "reading", seed);
      undo = paid.giveBack;
      if (!paid.ok) { premium = false; quick = FAST_FREE_READINGS; }      // another request used the last credits
    }
    if (!premium) {
      // Counted before it's written, so draws asked for together can't all be free.
      const who = guestKey(req), c = drawsToday.check(who, seed, GUEST_READINGS);
      if (!c.ok) return res.status(429).json({ error: "draw_limit", signedIn: !!req.user, used: c.used, max: c.max, credits: req.user ? req.user.credits : 0 });
      if (!drawsToday.has(who, seed)) { drawsToday.record(who, seed); undo = () => drawsToday.forget(who, seed); }
    }
    let out;
    try { out = await interpretReading(reading, { quick }); }
    catch (err) { await undo(); throw err; }
    rememberInterpretation(seed, out, quick);
    if (req.user) await keepReading(req.user.id, seed, { interp: out });
    res.json({ ...out, premium, ...(premium ? { balance: await balanceFor(req) } : { freeQuestion: true }) });
  } catch (err) {
    sendError(res, err);
  }
}

// Alternating user/assistant turns, starting and ending with the user.
function validHistory(history) {
  return Array.isArray(history) && history.length > 0 && history.length % 2 === 1 &&
    history.every((m, i) =>
      m && typeof m.text === "string" && m.text.length > 0 && m.text.length <= MAX_TEXT &&
      m.role === (i % 2 === 0 ? "user" : "assistant"));
}

// A draw kept with the account: its interpretation and the chat about it.
async function keepReading(userId, seed, patch) {
  try {
    const old = await store.getReading(userId, seed);
    await store.saveReading(userId, seed, { ...(old ? old.data : {}), ...patch });
  } catch (err) { console.error("Couldn't keep the reading:", err.message || err); }
}
// The oracle's memory of earlier draws: when, what was drawn and the person's own
// first question. Built from stored facts only, never from earlier AI replies.
async function memoryFor(userId, seed) {
  try {
    const rows = (await store.listReadings(userId, 6)).filter(r => r.seed !== String(seed)).slice(0, 5);
    return rows.map(r => {
      const first = (r.data.messages || []).find(m => m.role === "user");
      return "- " + r.created_at.slice(0, 10) + ": " + describeReading(divineReading(Number(r.seed))) + (first ? ". They asked: \"" + first.text.slice(0, 200) + "\"" : "");
    }).join("\n");
  } catch (err) { console.error("Couldn't load reading history:", err.message || err); return ""; }
}

// Questions about a draw: paid ones use the main model (and may bring in birth
// charts); the one free question about each free draw uses the fast model.
app.post("/api/chat", aiLimit, (req, res, next) => identifyOptional(req, res, next), async (req, res, next) => req.preview ? previewChatLimit(req, res, next) : next(), async (req, res) => {
  const reading = readingFrom(req, res);
  if (!reading) return;
  const { synthesis, history } = req.body;
  if (!validHistory(history)) return res.status(400).json({ error: "invalid history" });
  // Keep the newest turns, starting on a user message.
  const trimmed = history.slice(-MAX_HISTORY);
  const synth = typeof synthesis === "string" ? synthesis.slice(0, 1000) : "";
  const seed = String(req.body.seed);
  const interp = interpretationFor(seed, reading, req.body.interpretation);

  // Charts the person chose to link: recalculated here from the birth details.
  let charts = [];
  if (Array.isArray(req.body.charts) && req.body.charts.length) {
    try {
      const seen = new Set();
      charts = req.body.charts.slice(0, 5).map(parseChartInput).filter(c => !seen.has(c.system) && seen.add(c.system)).map(chartFactCards);
    } catch (err) {
      if (err instanceof ChartInputError) return res.status(400).json({ error: err.message });
      return sendError(res, err);
    }
  }
  try {
    const a = await charge(req, "question");
    let free = false;
    if (!a.ok) {
      if (charts.length) return paymentRequired(req, res, "question");
      // The free question: only about a draw this visitor was given today, once.
      if (!drawsToday.has(guestKey(req), seed) || !drawsToday.takeQuestion(guestKey(req), seed)) return paymentRequired(req, res, "question");
      free = true;
    }
    const memory = req.user ? await memoryFor(req.user.id, seed) : "";
    let out;
    try {
      out = charts.length
        ? await linkedChat(reading, synth, trimmed, charts, interp, memory)
        : { reply: await chat(reading, synth, trimmed, interp, memory, { quick: free && FAST_FREE_READINGS }) };
    } catch (err) {
      if (free) drawsToday.giveBackQuestion(guestKey(req), seed);
      await a.giveBack();
      throw err;
    }
    if (req.user) await keepReading(req.user.id, seed, { messages: [...history, { role: "assistant", text: out.reply }].slice(-60) });
    res.json({ ...out, premium: !free, balance: free ? null : await balanceFor(req) });
  } catch (err) {
    sendError(res, err);
  }
});

// ── Accounts ─────────────────────────────────────────────────────────────────
const store = createStore();
const mailer = createMailer();
const billing = createBilling({ store, emails: !!mailer, onYearPaid: (userId, key, sale) => writePaidYear(userId, key, sale).catch(err => console.error("Couldn't start a paid year:", err.message || err)) });
if (store.accounts && !process.env.AUTH_TEST_TOKENS && !process.env.CHART_ENCRYPTION_KEY)
  console.warn("CHART_ENCRYPTION_KEY is not set: saved charts are stored unencrypted. Set it (openssl rand -base64 32).");
if (store.accounts && !process.env.AUTH_TEST_TOKENS && !process.env.FREE_LIMIT_SECRET)
  console.warn("FREE_LIMIT_SECRET is not set: free chart counts reset on every restart.");
const accountLimit = rateLimit({ windowMs: 10 * 60 * 1000, max: 120 });

// Sets req.user ({id, email, plan}) when the request carries a valid session token.
// identifyOptional treats a missing or stale token as signed out instead of failing.
// Accounts given the paid plan without Stripe (the owner, testers): COMP_EMAILS=a@x.com,b@y.com
const COMP_EMAILS = new Set((process.env.COMP_EMAILS || "").split(",").map(e => e.trim().toLowerCase()).filter(Boolean));
const isComp = email => !!email && COMP_EMAILS.has(String(email).toLowerCase());
const identify = (req, res, next) => identifyUser(req, res, next, false);
const identifyOptional = (req, res, next) => identifyUser(req, res, next, true);
async function identifyUser(req, res, next, optional) {
  const h = req.get("authorization") || "";
  if (!h.startsWith("Bearer ")) return next();
  try {
    const user = await store.getUser(h.slice(7));
    if (!user) return optional ? next() : res.status(401).json({ error: "signed_out" });
    const profile = await store.getProfile(user.id, user);
    // subscriber: Premium (or comped, or the preview). member: has paid for
    // something, which keeps saved charts and chats. Signed in but never paid
    // counts as free.
    const subscriber = profile.plan === "paid" || req.preview || isComp(user.email);
    const credits = profile.credits || 0;
    req.user = { id: user.id, email: user.email, plan: subscriber ? "paid" : "free", subscriber, credits,
      member: subscriber || credits > 0 || (profile.credits_bought || 0) > 0 };
    next();
  } catch (err) {
    // On routes that work signed out, an account-service failure shouldn't block the request.
    if (optional) { console.error("Account lookup failed; continuing signed out:", err.message || err); return next(); }
    sendError(res, err);
  }
}
const requireUser = (req, res, next) => req.user ? next() : res.status(401).json({ error: "signed_out" });
const slotParam = (req, res) => {
  const slot = Number(req.params.slot);
  if (!SLOTS.includes(slot)) { res.status(400).json({ error: "invalid slot" }); return null; }
  return slot;
};

// The anon key is public by design: the browser needs it to sign in.
app.get("/api/config", (req, res) => {
  const url = process.env.SUPABASE_URL, anonKey = process.env.SUPABASE_ANON_KEY;
  res.json({ auth: url && anonKey ? { url, anonKey } : null, preview: PREVIEW_ON, billing: !!billing,
    ...(process.env.TURNSTILE_SITE_KEY ? { captcha: process.env.TURNSTILE_SITE_KEY } : {}),
    // AUTH_EMAILS=0: Supabase can't send email (no custom SMTP), so the page hides
    // sign-in links and password resets. Turn off "Confirm email" in Supabase too.
    ...(process.env.AUTH_EMAILS === "0" ? { emails: false } : {}),
    ...(yearsOnSale() ? { years: true, ...(mailer ? { yearEmail: true } : {}), ...(guestsCanBuy() ? { guestYears: true } : {}) } : {}),
    pricing: { guestReadingsPerDay: GUEST_READINGS, premiumPerMonth: PLAN_LIMITS, cost: COST, bundleCredits: BUNDLE_CREDITS } });
});

app.get("/api/me", accountLimit, identify, requireUser, async (req, res) => {
  try {
    const p = await store.getProfile(req.user.id, req.user);
    const u = req.user;
    res.json({
      email: u.email, plan: u.plan, member: u.member, credits: u.credits, slots: u.member ? SLOTS.length : 0,
      charts: await store.listCharts(u.id),
      month: (await balanceFor(req) || {}).month || null,
      billing: {
        enabled: !!billing, subscribed: !!p.subscription_id && p.plan === "paid", status: p.subscription_status || null,
        interval: p.billing_interval || null, renewsAt: p.plan_renews_at || null, cancelAtPeriodEnd: !!p.cancel_at_period_end,
        hasCustomer: !!p.stripe_customer_id,
      },
    });
  } catch (err) {
    sendError(res, err);
  }
});

// Everything kept about the account, as a file the person can download.
app.get("/api/me/export", accountLimit, identify, requireUser, async (req, res) => {
  try {
    const p = await store.getProfile(req.user.id, req.user);
    const data = {
      exported_at: new Date().toISOString(),
      account: { email: req.user.email, plan: req.user.plan },
      billing: { plan: p.plan, subscription_status: p.subscription_status, billing_interval: p.billing_interval,
        plan_renews_at: p.plan_renews_at, cancel_at_period_end: !!p.cancel_at_period_end, credits: p.credits || 0, credits_bought: p.credits_bought || 0,
        stripe_customer_id: p.stripe_customer_id },
      saved_charts: (await store.listCharts(req.user.id)).map(c => ({ slot: c.slot, system: c.system, name: c.name, birth: c.birth, saved_at: c.updated_at, ...(c.locked ? { locked: true } : {}) })),
      linked_questions: await store.listLinked(req.user.id),
      readings: (await store.listReadings(req.user.id, 1000)).map(r => ({ seed: r.seed, drawn_at: r.created_at, ...r.data })),
      chart_chats: (await store.listChats(req.user.id, 1000)).map(r => ({ started_at: r.created_at, ...r.data })),
      personal_years: yearsKept() ? (await store.listYears(req.user.id)).map(r => ({ year: r.year, bought_at: r.paid_at, birth: r.person, written: r.data ? r.data.text : null })) : [],
      not_kept: "Charts you haven't saved or chatted about are never stored. Payment cards are held by Stripe, not Divinaity.",
    };
    res.set("Content-Disposition", 'attachment; filename="divinaity-my-data.json"');
    res.set("Cache-Control", "no-store");
    res.json(data);
  } catch (err) {
    sendError(res, err);
  }
});

// Deletes the account and everything kept with it, ending any subscription first.
app.delete("/api/me", accountLimit, identify, requireUser, async (req, res) => {
  if (!req.body || req.body.confirm !== "DELETE") return res.status(400).json({ error: "confirm_required" });
  try {
    if (billing) await billing.cancelForDeletion(await store.getProfile(req.user.id, req.user), req.user.id);
    await store.deleteUser(req.user.id);
    res.json({ deleted: true });
  } catch (err) {
    if (err && err.type && String(err.type).startsWith("Stripe")) { console.error("Stripe cancel failed:", err.message); return res.status(502).json({ error: "billing_upstream" }); }
    sendError(res, err);
  }
});

// Chart and partner-reading chats, kept for accounts that have paid, after every reply.
const MAX_KEPT = 200;
const plainMessages = msgs => msgs.slice(-MAX_KEPT).map(m => ({ role: m.role, text: String(m.text).slice(0, MAX_TEXT), ...(m.ts ? { ts: String(m.ts).slice(0, 20) } : {}) }));
async function keepChartChat(userId, body, messages) {
  try {
    const id = chatIdentity(body);
    await store.saveChat(userId, id.key, { chart: id.chart, partner: id.partner, role: id.role, title: id.title, system: id.system, kind: id.kind, messages: plainMessages(messages) });
    return id.key;
  } catch (err) { console.error("Couldn't keep the chart chat:", err.message || err); return null; }
}
const paidOnly = (req, res, next) => req.user.member ? next() : res.status(403).json({ error: "paid_required" });
// A finished conversation: alternating turns from the person, ending on a reply.
const validKept = m => Array.isArray(m) && m.length >= 2 && m.length <= MAX_KEPT && m.length % 2 === 0 &&
  m.every((x, i) => x && typeof x.text === "string" && x.text.length > 0 && x.text.length <= MAX_TEXT && x.role === (i % 2 ? "assistant" : "user"));

app.get("/api/me/chats", accountLimit, identify, requireUser, paidOnly, async (req, res) => {
  try {
    res.json({ chats: (await store.listChats(req.user.id, 100)).map(r => {
      const msgs = r.data.messages || [], last = [...msgs].reverse().find(m => m.role === "user");
      return { key: r.key, title: r.data.title, system: r.data.system, kind: r.data.kind, messages: msgs.length,
        lastQuestion: last ? last.text.slice(0, 140) : "", startedAt: r.created_at, updatedAt: r.updated_at };
    }) });
  } catch (err) { sendError(res, err); }
});
app.get("/api/me/chats/:key", accountLimit, identify, requireUser, paidOnly, async (req, res) => {
  try {
    const r = await store.getChat(req.user.id, String(req.params.key));
    if (!r) return res.status(404).json({ error: "not_found" });
    res.json({ key: r.key, ...r.data, startedAt: r.created_at, updatedAt: r.updated_at });
  } catch (err) { sendError(res, err); }
});
// Chats kept in this browser tab before they were saved to the account: kept
// unless the account already has a longer copy.
app.post("/api/me/chats", accountLimit, identify, requireUser, paidOnly, async (req, res) => {
  const { messages } = req.body || {};
  if (!validKept(messages)) return res.status(400).json({ error: "invalid messages" });
  let id;
  try { id = chatIdentity(req.body); }
  catch (err) { return err instanceof ChartInputError ? res.status(400).json({ error: err.message }) : sendError(res, err); }
  try {
    const old = await store.getChat(req.user.id, id.key);
    if (old && (old.data.messages || []).length >= messages.length) return res.json({ key: id.key, kept: false });
    await store.saveChat(req.user.id, id.key, { chart: id.chart, partner: id.partner, role: id.role, title: id.title, system: id.system, kind: id.kind, messages: plainMessages(messages) });
    res.json({ key: id.key, kept: true });
  } catch (err) { sendError(res, err); }
});
app.delete("/api/me/chats/:key", accountLimit, identify, requireUser, async (req, res) => {
  try { await store.deleteChat(req.user.id, req.params.key === "all" ? null : String(req.params.key)); res.json({ deleted: true }); }
  catch (err) { sendError(res, err); }
});

// Past readings kept with the account.
app.get("/api/me/readings", accountLimit, identify, requireUser, async (req, res) => {
  try {
    const rows = await store.listReadings(req.user.id, 50);
    res.json({ readings: rows.map(row => {
      const r = divineReading(Number(row.seed)), msgs = row.data.messages || [];
      const first = msgs.find(m => m.role === "user");
      return { seed: row.seed, drawnAt: row.created_at, updatedAt: row.updated_at, hexagram: r.pHex + " " + r.pName,
        cards: r.cards.map(c => c.name), question: first ? first.text.slice(0, 140) : "", messages: msgs.length };
    }) });
  } catch (err) { sendError(res, err); }
});
app.get("/api/me/readings/:seed", accountLimit, identify, requireUser, async (req, res) => {
  if (!isValidSeed(Number(req.params.seed))) return res.status(400).json({ error: "invalid seed" });
  try {
    const row = await store.getReading(req.user.id, req.params.seed);
    if (!row) return res.status(404).json({ error: "not_found" });
    const seed = Number(row.seed);
    if (row.data.interp) rememberInterpretation(seed, row.data.interp);
    res.json({ seed, reading: divineReading(seed), interp: row.data.interp || null, messages: row.data.messages || [], drawnAt: row.created_at });
  } catch (err) { sendError(res, err); }
});
app.delete("/api/me/readings/:seed", accountLimit, identify, requireUser, async (req, res) => {
  try { await store.deleteReading(req.user.id, req.params.seed === "all" ? null : req.params.seed); res.json({ deleted: true }); }
  catch (err) { sendError(res, err); }
});

app.put("/api/charts/:slot", accountLimit, identify, requireUser, async (req, res) => {
  const slot = slotParam(req, res);
  if (!slot) return;
  if (!req.user.member) return res.status(403).json({ error: "paid_required" });   // saving charts is paid
  let inp;
  try {
    inp = parseChartInput(req.body);
  } catch (err) {
    if (err instanceof ChartInputError) return res.status(400).json({ error: err.message });
    return sendError(res, err);
  }
  // Kept to what the chart needs: coordinates rounded to about 1 km (the chart
  // doesn't change), and no place name; the timezone labels it instead.
  const birth = { date: inp.date, time: inp.time, tz: inp.tz };
  if ("lat" in inp) { birth.lat = Math.round(inp.lat * 100) / 100; birth.lon = Math.round(inp.lon * 100) / 100; }
  if (inp.birthName) birth.birthName = inp.birthName;
  try {
    await store.saveChart(req.user.id, slot, { system: inp.system, name: inp.name, birth });
    res.json({ charts: await store.listCharts(req.user.id) });
  } catch (err) {
    sendError(res, err);
  }
});

app.delete("/api/charts/:slot", accountLimit, identify, requireUser, async (req, res) => {
  const slot = slotParam(req, res);
  if (!slot) return;
  try {
    await store.deleteChart(req.user.id, slot);
    res.json({ charts: await store.listCharts(req.user.id) });
  } catch (err) {
    sendError(res, err);
  }
});

// ── Charts (no AI) ───────────────────────────────────────────────────────────
const placeLimit = rateLimit({ windowMs: 60 * 1000, max: 120 });
const chartLimit = rateLimit({ windowMs: 10 * 60 * 1000, max: 60 });
const freeCharts = freeChartLimit({
  max: Number(process.env.FREE_CHARTS_PER_DAY) || 2,
  store,
  secret: process.env.FREE_LIMIT_SECRET,
});

app.get("/api/systems", (req, res) => res.json(systemMeta()));

app.get("/api/places", placeLimit, (req, res) => {
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  res.json(q.length < 2 ? [] : searchPlaces(q));
});

// Free: FREE_CHARTS_PER_DAY different people (birth details) per IP per day,
// each in every system. Paid and preview: no daily limit.
app.post("/api/chart", chartLimit, identifyOptional, async (req, res) => {
  let inp;
  try {
    inp = parseChartInput(req.body);
  } catch (err) {
    if (err instanceof ChartInputError) return res.status(400).json({ error: err.message });
    return sendError(res, err);
  }
  try {
    const paid = req.preview || (req.user && req.user.member);
    const key = chartKey(inp);
    // If the usage store fails (e.g. Supabase tables missing), log it and let
    // the chart through rather than failing every free chart.
    const usage = async fn => { try { return await fn(); } catch (err) { console.error("Free chart usage store failed:", err.message || err); return null; } };
    if (!paid) {
      const quota = await usage(() => freeCharts.check(req.ip, key));
      if (quota && !quota.ok) return res.status(429).json({ error: "free_limit", used: quota.used, max: quota.max });
    }
    const chart = renderChart(inp);
    res.json({ ...chart, quota: paid ? null : await usage(() => freeCharts.record(req.ip, key)) });
  } catch (err) {
    if (err instanceof ChartInputError) return res.status(400).json({ error: err.message });
    sendError(res, err);
  }
});

// Chat about one chart (paid / preview). The chart is recalculated from the
// birth details, so the browser never supplies prompt text.
app.post("/api/chart-chat", aiLimit, identifyOptional, async (req, res, next) => req.preview ? previewChatLimit(req, res, next) : next(), async (req, res) => {
  // With `partner`, the chat is about the pairing (partner readings are paid, like chart chat).
  const pairing = !!(req.body && req.body.partner);
  let ctx;
  try {
    ctx = pairing ? partnerChatContext(parsePartnerInput(req.body), req.body.history) : chartChatContext(parseChartInput(req.body.chart));
  } catch (err) {
    if (err instanceof ChartInputError) return res.status(400).json({ error: err.message });
    return sendError(res, err);
  }
  const { history } = req.body;
  if (!validHistory(history)) return res.status(400).json({ error: "invalid history" });
  try {
    const a = await charge(req, "question");
    if (!a.ok) return paymentRequired(req, res, "question");
    let reply;
    try { reply = await (pairing ? partnerChat : chartChat)(ctx, history.slice(-MAX_HISTORY)); }
    catch (err) { await a.giveBack(); throw err; }
    if (req.user && req.user.member) await keepChartChat(req.user.id, req.body, [...history, { role: "assistant", text: reply }]);
    res.json({ reply, balance: await balanceFor(req) });
  } catch (err) {
    sendError(res, err);
  }
});

// ── Chart explanations and readings (paid / preview) ─────────────────────────
// Each is one independent call built on the server from the recalculated
// chart. Identical prompts within an hour reuse the answer, to save cost.
// Opening a chart's AI reading counts as one reading: its reading and every
// explanation of it are then open all month.
const chargeReading = keyOf => (req, res, next) => identifyOptional(req, res, async () => {
  let key;
  try { key = keyOf(req); } catch { return next(); }      // the route answers 400
  try {
    // Sections of one chart opened together: the first request pays, the rest find it paid.
    if (!(await charge(req, "reading", key)).ok) return paymentRequired(req, res, "reading");
    next();
  } catch (err) { sendError(res, err); }
});
const hashKey = (prefix, v) => prefix + crypto.createHash("sha256").update(v).digest("hex").slice(0, 32);
const chartReadingKey = req => { const inp = parseChartInput(req.body.chart); return hashKey("chart:", inp.system + "|" + chartKey(inp)); };
const paidAccess = chargeReading(chartReadingKey);
const explainLimit = rateLimit({ windowMs: 10 * 60 * 1000, max: Number(process.env.EXPLAIN_PER_10MIN) || 60 });
const textCache = new Map();
async function cachedText(prompt) {
  const hit = textCache.get(prompt);
  if (hit && Date.now() - hit.at < 3600e3) return hit.text;
  const text = await writeText(prompt);
  textCache.set(prompt, { text, at: Date.now() });
  if (textCache.size > 500) textCache.delete(textCache.keys().next().value);
  return text;
}
async function respondWithText(res, makePrompt) {
  let prompt;
  try { prompt = makePrompt(); }
  catch (err) {
    if (err instanceof ChartInputError) return res.status(400).json({ error: err.message });
    return sendError(res, err);
  }
  try { res.json({ text: await cachedText(prompt) }); }
  catch (err) { sendError(res, err); }
}

app.post("/api/chart-explain", explainLimit, paidAccess, (req, res) =>
  respondWithText(res, () => guidePrompt(parseChartInput(req.body.chart), String(req.body.tab || ""), req.body.item)));

app.post("/api/chart-reading", explainLimit, paidAccess, (req, res) =>
  respondWithText(res, () => readingPrompt(parseChartInput(req.body.chart), req.body.section, !!req.body.technical)));

// ── Partner readings (paid) ──────────────────────────────────────────────────
// Your chart beside another person, a business or a moment. The calculation is
// returned straight away; the written reading is a separate call.
// The calculation is open to anyone who has paid; the written reading counts as a reading.
const premiumAccess = (req, res, next) => req.preview ? next()
  : identify(req, res, () => requireUser(req, res, () => req.user.member ? next() : res.status(403).json({ error: "paid_required" })));
const partnerReadingAccess = chargeReading(req => hashKey("partner:", JSON.stringify(parsePartnerInput(req.body))));
function partnerFrom(req, res) {
  try { const parsed = parsePartnerInput(req.body); return { parsed, out: partnerReading(parsed) }; }
  catch (err) {
    if (err instanceof ChartInputError) res.status(400).json({ error: err.message });
    else sendError(res, err);
    return null;
  }
}
app.post("/api/partner", chartLimit, premiumAccess, (req, res) => {
  const r = partnerFrom(req, res);
  if (!r) return;
  const { prompt, facts, ...shown } = r.out;
  res.json(shown);
});
app.post("/api/partner-reading", explainLimit, partnerReadingAccess, (req, res) => {
  const r = partnerFrom(req, res);
  if (r) respondWithText(res, () => r.out.prompt);
});

// ── One person's year ────────────────────────────────────────────────────────
// The free part is calculated; the full year is written by Claude in the background,
// and the page asks after it. Open in the preview. On the site it's a one-off US$3 per
// person and year, with no credits involved, and is switched on with YEAR_SALES=1.
const yearLimit = rateLimit({ windowMs: 10 * 60 * 1000, max: 40 });
const yearWriteLimit = rateLimit({ windowMs: 10 * 60 * 1000, max: Number(process.env.PERSONAL_FORECASTS_PER_10MIN) || 8 });
const yearPollLimit = rateLimit({ windowMs: 10 * 60 * 1000, max: 400 });
const yearsKept = () => !!billing && !schemaMissing.some(m => m.migration.startsWith("0009"));
function yearsOnSale() { return process.env.YEAR_SALES === "1" && yearsKept(); }
// Buying without an account needs its own table, and a secret to sign private links with.
const LINK_SECRET = process.env.FREE_LIMIT_SECRET || process.env.CHART_ENCRYPTION_KEY || "";
function guestsCanBuy() { return yearsOnSale() && !!LINK_SECRET && !schemaMissing.some(m => m.migration.startsWith("0010")); }
const previewOnly = (req, res, next) => req.preview ? next() : res.status(404).json({ error: "not found" });
const onSale = (req, res, next) => yearsOnSale() ? next() : res.status(404).json({ error: "not found" });
// Years already bought stay open to their buyers if sales are switched off.
const bought = (req, res, next) => yearsKept() ? next() : res.status(404).json({ error: "not found" });
const previewOrSale = (req, res, next) => req.preview ? next() : onSale(req, res, next);
// The terms say 18 and over, so a year isn't sold for anyone younger.
function requireAdult(person) {
  const [y, m, d] = person.date.split("-").map(Number);
  if (Date.UTC(y + 18, m - 1, d) > Date.now()) throw new ChartInputError("under 18");
}
const personRoute = fn => (req, res) => {
  try { const p = parsePersonInput(req.body); if (!req.preview) requireAdult(p); res.json(fn(p)); }
  catch (err) { err instanceof ChartInputError ? res.status(400).json({ error: err.message }) : sendError(res, err); }
};
app.post("/api/personal-forecast", previewOrSale, yearLimit, personRoute(p => freePart(personalFacts(p))));
// Asked for again once it's written (after "change", or in another tab): it comes straight back.
app.post("/api/personal-forecast/write", previewOnly, yearWriteLimit, personRoute(p => { const job = startWriting(p); return job.status === "ready" ? finished(job) : progress(job); }));
app.get("/api/personal-forecast/write/:id", previewOnly, (req, res) => {
  const job = writingById(String(req.params.id));
  if (!job) return res.status(404).json({ error: "not_found" });
  if (job.status === "failed") return sendError(res, job.error);
  res.set("Cache-Control", "no-store");
  res.json(job.status === "ready" ? finished(job) : progress(job));
});

// Bought years. The key stands for one account and one set of birth details, so the
// same year can't be bought twice, and it says nothing about the person.
const yearKey = (userId, person) => crypto.createHmac("sha256", process.env.FREE_LIMIT_SECRET || "divinaity-year")
  .update(userId + "|" + JSON.stringify(person)).digest("hex").slice(0, 40);
const round2 = n => Math.round(n * 100) / 100;            // about 1 km, as saved charts are
const savingYears = new Set();
// Writes a paid year, or carries on with it, and saves it when it's done whether or not
// anyone is still on the page.
function writeYearFor(userId, row) {
  const job = startWriting(row.person), id = userId + "|" + row.key;
  if (!savingYears.has(id)) {
    savingYears.add(id);
    Promise.resolve(job.over).then(() => job.status === "ready" && store.saveYear(userId, row.key, finished(job)))
      .catch(err => console.error("Couldn't save a paid year:", err.message || err)).finally(() => savingYears.delete(id));
  }
  return job;
}
async function writePaidYear(userId, key, sale) {
  const row = await store.getYear(userId, key);
  if (!row || !row.paid_at) return;
  const job = row.data ? null : writeYearFor(userId, row);
  mailBuyer(userId, row, job, sale).catch(err => console.error("Couldn't email a paid year:", err.message || err));
}
// One email for each order, however many times Stripe or the page tells us it's paid: the
// year itself once it's written, or word that it's on its way if the writing failed. The
// address is the one given to Stripe, used for this and not kept.
async function mailBuyer(userId, row, job, sale) {
  if (!mailer || !sale || !sale.email) return;
  const id = "mail:" + crypto.createHash("sha256").update(userId + "|" + row.key).digest("hex").slice(0, 40);
  if (await store.claimEvent(id, "year_mail") !== "new") return;
  try {
    if (job) await job.over;
    const data = row.data || (job.status === "ready" ? finished(job) : null);
    await mailer.send({ to: sale.email, once: id, ...mailFor(userId, row, data, { at: sale.at, ref: row.key.slice(0, 8).toUpperCase() }) });
    await store.finishEvent(id, "year_mail");
    console.log("Emailed a paid year" + (data ? "" : " (not written yet)"));
  } catch (err) { await store.releaseEvent(id).catch(() => {}); throw err; }
}
function mailFor(userId, row, data, sale) {
  const guest = userId === GUEST, base = (process.env.PUBLIC_URL || "https://www.divinaity.com").replace(/\/+$/, "");
  return yearMail({ year: row.year, guest, link: base + "/forecast/you/" + row.year + (guest ? "#year=" + linkCode(row.key) : ""), data, sale });
}
// A private link's code: the order's random id, then the server's signature of it.
const linkSig = id => crypto.createHmac("sha256", LINK_SECRET).update("guest-year|" + id).digest("hex").slice(0, 40);
const linkCode = id => id + "." + linkSig(id);
function idFromCode(code) {
  const m = /^([0-9a-f]{40})\.([0-9a-f]{40})$/.exec(String(code || ""));
  return LINK_SECRET && m && crypto.timingSafeEqual(Buffer.from(m[2]), Buffer.from(linkSig(m[1]))) ? m[1] : null;
}
const yearView = (row, rest) => ({ key: row.key, paid: !!row.paid_at, year: row.year, person: { date: row.person.date, time: row.person.time }, ...rest });
const yearReady = (row, done) => yearView(row, { ...done, status: "ready", free: freePart(done.facts) });
const yearWriting = (row, job) => job.status === "ready" ? yearReady(row, finished(job)) : yearView(row, { ...progress(job), free: freePart(job.facts) });

// Checks the birth details, then hands them to fn(person, page to come back to).
const orderRoute = fn => async (req, res) => {
  let p;
  try { p = parsePersonInput(req.body); p = { ...p, lat: round2(p.lat), lon: round2(p.lon) }; requireAdult(p); }
  catch (err) { return err instanceof ChartInputError ? res.status(400).json({ error: err.message }) : sendError(res, err); }
  try {
    const base = (process.env.PUBLIC_URL || req.protocol + "://" + req.get("host")).replace(/\/+$/, "");
    res.json(await fn(p, base + "/forecast/you/" + p.year, req));
  } catch (err) {
    if (err && String(err.type).startsWith("Stripe")) { console.error("Billing error:", err.message); return res.status(502).json({ error: "billing_upstream" }); }
    sendError(res, err);
  }
};
app.post("/api/personal-years", onSale, accountLimit, identify, requireUser, orderRoute(async (p, page, req) => {
  const key = yearKey(req.user.id, p), old = await store.getYear(req.user.id, key);
  if (old && old.paid_at) return { key, paid: true };
  await store.orderYear(req.user.id, key, { year: p.year, person: p });
  return { key, paid: false, url: await billing.checkoutYear(req.user, { key, year: p.year }, page) };
}));
app.get("/api/personal-years", bought, accountLimit, identify, requireUser, async (req, res) => {
  try { res.json({ years: (await store.listYears(req.user.id)).map(r => yearView(r, { ready: !!r.data, boughtAt: r.paid_at })) }); }
  catch (err) { sendError(res, err); }
});
// One bought year: written, being written, or not paid for yet. Asking for a paid one
// that a restart interrupted starts it again, at no cost to the buyer.
app.get("/api/personal-years/:key", bought, yearPollLimit, identify, requireUser, async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const key = String(req.params.key);
    let row = await store.getYear(req.user.id, key);
    if (row && !row.paid_at && req.query.session_id && await billing.confirmYear(req.user, key, req.query.session_id)) row = await store.getYear(req.user.id, key);
    showYear(res, req.user.id, row);
  } catch (err) { sendError(res, err); }
});
// more: what to add to the answer (a guest's private link code, in place of the key).
function showYear(res, owner, row, more = {}) {
  const send = view => res.json({ ...view, ...more });
  if (!row) return res.status(404).json({ error: "not_found" });
  if (!row.paid_at) return send(yearView(row, { status: "unpaid", free: freePart(personalFacts(row.person)) }));
  if (row.data) return send(yearReady(row, row.data));
  const job = writingFor(row.person);
  if (job && job.status === "failed") return sendError(res, job.error);
  send(yearWriting(row, writeYearFor(owner, row)));
}
// Trying again after a failure.
app.post("/api/personal-years/:key/write", bought, yearWriteLimit, identify, requireUser, async (req, res) => {
  try {
    const row = await store.getYear(req.user.id, String(req.params.key));
    if (!row || !row.paid_at) return res.status(404).json({ error: "not_found" });
    res.json(row.data ? yearReady(row, row.data) : yearWriting(row, writeYearFor(req.user.id, row)));
  } catch (err) { sendError(res, err); }
});

// Without an account: one press to Stripe and back. What's bought is opened by a private
// link, whose code is given only once Stripe says the order is paid.
const guestSale = (req, res, next) => guestsCanBuy() ? next() : res.status(404).json({ error: "not found" });
app.post("/api/guest-years", guestSale, yearLimit, orderRoute(async (p, page) => {
  const key = crypto.randomBytes(20).toString("hex");
  await store.orderYear(GUEST, key, { year: p.year, person: p });
  return { paid: false, url: await billing.checkoutGuestYear({ key, year: p.year }, page) };
}));
// By its private link's code or, straight after paying, by Stripe's checkout id.
app.get("/api/guest-years/:code", bought, yearPollLimit, async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const code = String(req.params.code), back = code.startsWith("cs_") ? await billing.confirmGuestYear(code) : null;
    if (back && !back.paid) return res.json({ status: "unpaid" });
    const id = back ? back.key : idFromCode(code);
    if (!id) return res.status(404).json({ error: "not_found" });
    showYear(res, GUEST, await store.getYear(GUEST, id), { key: linkCode(id), guest: true });
  } catch (err) { sendError(res, err); }
});
app.post("/api/guest-years/:code/write", bought, yearWriteLimit, async (req, res) => {
  try {
    const id = idFromCode(req.params.code), row = id && await store.getYear(GUEST, id);
    if (!row || !row.paid_at) return res.status(404).json({ error: "not_found" });
    res.json({ ...(row.data ? yearReady(row, row.data) : yearWriting(row, writeYearFor(GUEST, row))), key: linkCode(id), guest: true });
  } catch (err) { sendError(res, err); }
});
// Sent again, or to another address: for a mistyped email at checkout. A few times a day for each order.
const resends = new Map();
app.post("/api/guest-years/:code/email", bought, accountLimit, async (req, res) => {
  try {
    const id = idFromCode(req.params.code), row = mailer && id && await store.getYear(GUEST, id), to = String((req.body || {}).email || "").trim();
    if (!row || !row.paid_at || !row.data) return res.status(404).json({ error: "not_found" });
    if (to.length > 254 || !/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(to)) return res.status(400).json({ error: "bad email" });
    const day = today(), n = resends.get(day + id) || 0;
    if (n >= 3) return res.status(429).json({ error: "too many emails" });
    for (const k of resends.keys()) if (!k.startsWith(day)) resends.delete(k);
    resends.set(day + id, n + 1);
    await mailer.send({ to, ...mailFor(GUEST, row, row.data) }, [1500]);
    res.json({ ok: true });
  } catch (err) { console.error("Couldn't email a year again:", err.message || err); res.status(502).json({ error: "email failed" }); }
});
app.delete("/api/guest-years/:code", bought, accountLimit, async (req, res) => {
  try {
    const id = idFromCode(req.params.code);
    if (!id) return res.status(404).json({ error: "not_found" });
    await store.deleteGuestYear(id);
    res.json({ ok: true });
  } catch (err) { sendError(res, err); }
});

// How far visits to the personal year page get, and which ad they came from: one daily
// total for each step, with nothing about the visitor.
const YEAR_STEPS = new Set(["view", "free", "buy", "paid"]);
const stepLimit = rateLimit({ windowMs: 10 * 60 * 1000, max: 60 });
app.post("/api/year-step", onSale, stepLimit, (req, res) => {
  const { step, from } = req.body || {};
  if (!YEAR_STEPS.has(step)) return res.status(400).json({ error: "unknown step" });
  const ad = from == null || from === "" ? "direct" : /^div-[1-9]$/.test(from) ? from : "other";
  store.bumpPreview(today(), "year:" + step + ":" + ad).catch(err => console.error("Couldn't count a step:", err.message || err));
  res.json({ ok: true });
});

// ── Billing ──────────────────────────────────────────────────────────────────
// Return pages Stripe may send people back to (relative to the site).
const RETURN_PATHS = new Set(["/account", "/preview/account", "/", "/preview"]);
function returnUrl(req) {
  const path = RETURN_PATHS.has(req.body && req.body.returnPath) ? req.body.returnPath : "/account";
  const base = (process.env.PUBLIC_URL || req.protocol + "://" + req.get("host")).replace(/\/+$/, "");
  return base + path;
}
const billingRoute = fn => async (req, res) => {
  if (!billing) return res.status(503).json({ error: "billing_off" });
  try { res.json({ url: await fn(req) }); }
  catch (err) {
    if (err instanceof BillingError) return res.status(err.status).json({ error: err.code });
    console.error("Billing error:", err.message || err);
    res.status(502).json({ error: "billing_upstream" });
  }
};
app.post("/api/billing/checkout", accountLimit, identify, requireUser,
  billingRoute(req => billing.checkout(req.user, String(req.body.kind || ""), returnUrl(req))));
app.post("/api/billing/portal", accountLimit, identify, requireUser,
  billingRoute(req => billing.portal(req.user, returnUrl(req))));

app.use("/api", (req, res) => res.status(404).json({ error: "not found" }));

// The forecast is a test page: reachable by link, but not to be listed.
// (Not in robots.txt, which would publish the address.)
app.use((req, res, next) => {
  if (/^(\/preview)?\/forecast(\/|$)/i.test(req.path)) res.setHeader("X-Robots-Tag", "noindex, nofollow");
  next();
});

// Production: serve the built client with SPA fallback.
app.use(express.static(dist, { index: false, maxAge: "1h" }));
app.use((req, res, next) => {
  if (req.method !== "GET") return next();
  res.sendFile(path.join(dist, "index.html"), err => err && next());
});

app.listen(PORT, () => {
  console.log("Divinaity listening on http://localhost:" + PORT);
  // Build the place index now so the first birth-place search is instant.
  setImmediate(() => { const t = Date.now(); warmPlaces(); console.log("Place index ready in " + (Date.now() - t) + " ms"); });
  if (store.accounts) checkSchema();
});
