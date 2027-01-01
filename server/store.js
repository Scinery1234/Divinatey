// Accounts, saved charts and free-tier usage.
//
// With SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY set, everything lives in
// Supabase (see supabase/migrations). Without them the server runs with an
// in-memory store: accounts are off, and the free chart counts reset when the
// server restarts. AUTH_TEST_TOKENS=1 (tests only, never with Supabase) makes
// the memory store accept bearer tokens of the form "test:<id>:<email>:<plan>".
import { createClient } from "@supabase/supabase-js";
import { createVault, withVault } from "./vault.js";

const SLOTS = [1, 2];
// Stands in for an account id on years bought without one (table guest_years).
export const GUEST = "guest";
// What each migration adds, checked at startup so a missing one is reported plainly.
const SCHEMA = [
  ["0001_accounts_and_charts.sql", "profiles", "id, plan"], ["0001_accounts_and_charts.sql", "charts", "user_id"],
  ["0001_accounts_and_charts.sql", "free_chart_usage", "day"], ["0002_linked_questions.sql", "linked_questions", "user_id"],
  ["0003_billing.sql", "profiles", "subscription_id, extra_questions"], ["0003_billing.sql", "stripe_events", "id"],
  ["0005_free_accounts_and_history.sql", "account_usage", "user_id"], ["0005_free_accounts_and_history.sql", "readings", "user_id"],
  ["0006_chart_chats.sql", "chart_chats", "user_id"],
  ["0007_preview_usage.sql", "preview_usage", "day"],
  ["0008_credits.sql", "profiles", "credits, credits_bought"],
  ["0009_personal_years.sql", "personal_years", "user_id"],
  ["0010_guest_years.sql", "guest_years", "key"],
];
// A database error caused by a migration that hasn't been run.
export const isMissingSchema = err => !!err && (["42P01", "42703", "PGRST205", "PGRST204"].includes(err.code) ||
  /does not exist|Could not find the (table|.*column)/i.test(err.message || ""));
const PROFILE_FIELDS = "plan, plan_renews_at, stripe_customer_id, subscription_id, subscription_status, billing_interval, cancel_at_period_end, credits, credits_bought";
const YEAR_FIELDS = "key, year, person, data, paid_at";
const EMPTY_PROFILE = { plan: "free", plan_renews_at: null, stripe_customer_id: null, subscription_id: null, subscription_status: null,
  billing_interval: null, cancel_at_period_end: false, credits: 0, credits_bought: 0 };

// A Stripe event being applied is kept as "pending:<type>" until it's done. One left
// pending for this long (the server stopped part-way) can be taken over.
const PENDING = "pending:", CLAIM_MS = 2 * 60 * 1000;

function supabaseStore(url, serviceKey) {
  const sb = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const must = ({ data, error }) => { if (error) throw error; return data; };
  let cleanedFor = "";

  return {
    accounts: true,
    // Which migrations haven't been run: each table (or column) that's missing.
    async checkSchema() {
      const missing = [];
      for (const [migration, table, cols] of SCHEMA) {
        const { error } = await sb.from(table).select(cols).limit(0);
        if (error) missing.push({ migration, table, error: error.message });
      }
      return missing;
    },
    async getUser(token) {
      const { data, error } = await sb.auth.getUser(token);
      if (error || !data || !data.user) return null;
      return { id: data.user.id, email: data.user.email || "" };
    },
    async getProfile(id) {
      const rows = must(await sb.from("profiles").select(PROFILE_FIELDS).eq("id", id).limit(1));
      if (rows.length) return rows[0];
      // The sign-up trigger normally creates this; fall back in case it wasn't installed.
      must(await sb.from("profiles").upsert({ id }, { onConflict: "id", ignoreDuplicates: true }));
      return { ...EMPTY_PROFILE };
    },
    async setCustomer(userId, customerId) {
      must(await sb.from("profiles").update({ stripe_customer_id: customerId }).eq("id", userId));
    },
    async userByCustomer(customerId) {
      const rows = must(await sb.from("profiles").select("id").eq("stripe_customer_id", customerId).limit(1));
      return rows.length ? rows[0].id : null;
    },
    // onlyIfCurrent: leave the account alone if it has moved on to another subscription.
    async applySubscription(userId, sub, { onlyIfCurrent } = {}) {
      const q = sb.from("profiles").update(sub).eq("id", userId);
      must(await (onlyIfCurrent ? q.or(`subscription_id.is.null,subscription_id.eq.${sub.subscription_id}`) : q));
    },
    async addCredits(userId, n) {
      must(await sb.rpc("add_credits", { uid: userId, n }));
    },
    // Credits left after spending n, or -1 if there weren't enough.
    async spendCredits(userId, n) {
      return Number(must(await sb.rpc("spend_credits", { uid: userId, n })));
    },
    // Takes a Stripe event for this delivery alone: "new" (apply it), "done" (already
    // applied) or "busy" (another delivery is applying it). The insert decides who gets it.
    async claimEvent(id, type) {
      const { error } = await sb.from("stripe_events").insert({ id, type: PENDING + type });
      if (!error) return "new";
      if (error.code !== "23505") throw error;                 // 23505: already there
      const rows = must(await sb.from("stripe_events").select("type").eq("id", id).limit(1));
      if (rows.length && !rows[0].type.startsWith(PENDING)) return "done";
      const taken = must(await sb.from("stripe_events").update({ received_at: new Date().toISOString() })
        .eq("id", id).like("type", PENDING + "%").lt("received_at", new Date(Date.now() - CLAIM_MS).toISOString()).select("id"));
      return taken.length ? "new" : "busy";
    },
    async finishEvent(id, type) {
      must(await sb.from("stripe_events").update({ type }).eq("id", id));
    },
    async releaseEvent(id) {
      must(await sb.from("stripe_events").delete().eq("id", id).like("type", PENDING + "%"));
    },
    async listCharts(userId) {
      return must(await sb.from("charts").select("slot, system, name, birth, updated_at").eq("user_id", userId).order("slot"));
    },
    async saveChart(userId, slot, chart) {
      must(await sb.from("charts").upsert({ user_id: userId, slot, ...chart, updated_at: new Date().toISOString() }, { onConflict: "user_id,slot" }));
    },
    async deleteChart(userId, slot) {
      must(await sb.from("charts").delete().eq("user_id", userId).eq("slot", slot));
    },
    async usage(day, ipHash) {
      if (cleanedFor !== day) {           // once per day per instance: drop earlier days
        cleanedFor = day;
        sb.from("free_chart_usage").delete().lt("day", day).then(() => {}, () => {});
      }
      return new Set(must(await sb.from("free_chart_usage").select("chart_hash").eq("day", day).eq("ip_hash", ipHash)).map(r => r.chart_hash));
    },
    async recordUsage(day, ipHash, chartHash) {
      must(await sb.from("free_chart_usage").upsert({ day, ip_hash: ipHash, chart_hash: chartHash }, { ignoreDuplicates: true }));
    },
    async linkedSeeds(userId, weekStart) {
      return new Set(must(await sb.from("linked_questions").select("seed").eq("user_id", userId).eq("week_start", weekStart)).map(r => String(r.seed)));
    },
    async recordLinked(userId, weekStart, seed) {
      must(await sb.from("linked_questions").upsert({ user_id: userId, week_start: weekStart, seed }, { ignoreDuplicates: true }));
    },
    // Free-account allowances: one row per use, keyed so repeats don't count twice.
    async usageKeys(userId, weekStart, kind) {
      return new Set(must(await sb.from("account_usage").select("key").eq("user_id", userId).eq("week_start", weekStart).eq("kind", kind)).map(r => r.key));
    },
    async recordUse(userId, weekStart, kind, key) {
      must(await sb.from("account_usage").upsert({ user_id: userId, week_start: weekStart, kind, key }, { ignoreDuplicates: true }));
    },
    async forgetUse(userId, weekStart, kind, key) {
      must(await sb.from("account_usage").delete().eq("user_id", userId).eq("week_start", weekStart).eq("kind", kind).eq("key", key));
    },
    // Past draws with their interpretation and chat, newest first.
    async listReadings(userId, limit = 50) {
      return must(await sb.from("readings").select("seed, data, created_at, updated_at").eq("user_id", userId).order("updated_at", { ascending: false }).limit(limit));
    },
    async getReading(userId, seed) {
      const rows = must(await sb.from("readings").select("seed, data, created_at, updated_at").eq("user_id", userId).eq("seed", String(seed)).limit(1));
      return rows[0] || null;
    },
    async saveReading(userId, seed, data) {
      must(await sb.from("readings").upsert({ user_id: userId, seed: String(seed), data, updated_at: new Date().toISOString() }, { onConflict: "user_id,seed" }));
    },
    async deleteReading(userId, seed) {
      const q = sb.from("readings").delete().eq("user_id", userId);
      must(await (seed == null ? q : q.eq("seed", String(seed))));
    },
    // Paid preview: how many times each feature was used, per UTC day.
    async bumpPreview(day, kind) {
      must(await sb.rpc("bump_preview_usage", { d: day, k: kind }));
    },
    async previewUsage(sinceDay) {
      return must(await sb.from("preview_usage").select("day, kind, count").gte("day", sinceDay).order("day", { ascending: false }));
    },
    // Chart and partner-reading chats (paid accounts), newest first.
    async listChats(userId, limit = 50) {
      return must(await sb.from("chart_chats").select("key, data, created_at, updated_at").eq("user_id", userId).order("updated_at", { ascending: false }).limit(limit));
    },
    async getChat(userId, key) {
      const rows = must(await sb.from("chart_chats").select("key, data, created_at, updated_at").eq("user_id", userId).eq("key", key).limit(1));
      return rows[0] || null;
    },
    async saveChat(userId, key, data) {
      must(await sb.from("chart_chats").upsert({ user_id: userId, key, data, updated_at: new Date().toISOString() }, { onConflict: "user_id,key" }));
    },
    async deleteChat(userId, key) {
      const q = sb.from("chart_chats").delete().eq("user_id", userId);
      must(await (key == null ? q : q.eq("key", key)));
    },
    async listLinked(userId) {
      return must(await sb.from("linked_questions").select("week_start, seed").eq("user_id", userId).order("week_start"));
    },
    // Personal years: ordered with the birth details, then marked paid, then written.
    async orderYear(userId, key, { year, person }) {
      const old = new Date(Date.now() - 30 * 864e5).toISOString();
      if (userId === GUEST) {
        must(await sb.from("guest_years").delete().is("paid_at", null).lt("created_at", old));
        must(await sb.from("guest_years").insert({ key, year, person }));
        return;
      }
      must(await sb.from("personal_years").delete().is("paid_at", null).lt("created_at", old));
      must(await sb.from("personal_years").upsert({ user_id: userId, key, year, person }, { onConflict: "user_id,key", ignoreDuplicates: true }));
    },
    async getYear(userId, key) {
      const q = userId === GUEST ? sb.from("guest_years").select(YEAR_FIELDS) : sb.from("personal_years").select(YEAR_FIELDS).eq("user_id", userId);
      return must(await q.eq("key", key).limit(1))[0] || null;
    },
    async listYears(userId) {
      return must(await sb.from("personal_years").select(YEAR_FIELDS).eq("user_id", userId).not("paid_at", "is", null).order("paid_at", { ascending: false }).limit(100));
    },
    // Returns whether the order is there. The first payment date stands.
    async payYear(userId, key) {
      const now = { paid_at: new Date().toISOString() };
      const q = userId === GUEST ? sb.from("guest_years").update(now) : sb.from("personal_years").update(now).eq("user_id", userId);
      must(await q.eq("key", key).is("paid_at", null));
      const there = userId === GUEST ? sb.from("guest_years").select("key") : sb.from("personal_years").select("key").eq("user_id", userId);
      return must(await there.eq("key", key).limit(1)).length > 0;
    },
    async saveYear(userId, key, data) {
      const q = userId === GUEST ? sb.from("guest_years").update({ data }) : sb.from("personal_years").update({ data }).eq("user_id", userId);
      must(await q.eq("key", key).not("paid_at", "is", null));
    },
    async deleteGuestYear(key) { must(await sb.from("guest_years").delete().eq("key", key)); },
    // Removes the account and everything kept with it. The profile, charts and
    // linked questions also cascade from auth.users; deleting them first means
    // nothing is left behind if the last step fails and is retried.
    async deleteUser(userId) {
      must(await sb.from("charts").delete().eq("user_id", userId));
      must(await sb.from("linked_questions").delete().eq("user_id", userId));
      must(await sb.from("readings").delete().eq("user_id", userId));
      must(await sb.from("chart_chats").delete().eq("user_id", userId));
      must(await sb.from("account_usage").delete().eq("user_id", userId));
      const years = await sb.from("personal_years").delete().eq("user_id", userId);
      if (years.error && !isMissingSchema(years.error)) throw years.error;      // also cascades from profiles
      const { error } = await sb.auth.admin.deleteUser(userId);
      if (error && error.status !== 404) throw error;
      must(await sb.from("profiles").delete().eq("id", userId));
    },
  };
}

function memoryStore({ testTokens }) {
  const charts = new Map();       // userId → Map(slot → chart)
  const usage = new Map();        // day|ipHash → Set(chartHash)
  const linked = new Map();       // userId|weekStart → Set(seed)
  const profiles = new Map();     // userId → profile fields set by billing
  const events = new Map();       // Stripe event id → "pending" or "done"
  const years = new Map();        // userId|key → an ordered personal year
  const deleted = new Set();
  const uses = new Map();         // userId|weekStart|kind → Set(key)
  const readings = new Map();     // userId → Map(seed → {data, created_at, updated_at})
  const preview = new Map();      // day|kind → count
  const chats = new Map();        // userId → Map(key → {data, created_at, updated_at})
  let counter = 0;      // test accounts that were deleted stop signing in
  const prof = id => { if (!profiles.has(id)) profiles.set(id, {}); return profiles.get(id); };
  return {
    accounts: !!testTokens,
    async getUser(token) {
      if (!testTokens) return null;
      // The last part is free, paid, or c<N>: a free account that starts with N credits.
      const m = /^test:([\w-]+):([^:]*):(free|paid|c\d+)$/.exec(token);
      if (!m || deleted.has(m[1])) return null;
      if (m[3][0] === "c" && !profiles.has(m[1])) profiles.set(m[1], { credits: Number(m[3].slice(1)), credits_bought: Number(m[3].slice(1)) });
      return { id: m[1], email: m[2], plan: m[3][0] === "c" ? "free" : m[3] };
    },
    async getProfile(id, user) {
      const p = profiles.get(id) || {};
      return { ...EMPTY_PROFILE, plan: (user && user.plan) || "free", ...p };
    },
    async setCustomer(userId, customerId) { prof(userId).stripe_customer_id = customerId; },
    async userByCustomer(customerId) {
      for (const [id, p] of profiles) if (p.stripe_customer_id === customerId) return id;
      return null;
    },
    async applySubscription(userId, sub, { onlyIfCurrent } = {}) {
      const p = prof(userId);
      if (!onlyIfCurrent || !p.subscription_id || p.subscription_id === sub.subscription_id) Object.assign(p, sub);
    },
    async addCredits(userId, n) { const p = prof(userId); p.credits = (p.credits || 0) + n; p.credits_bought = (p.credits_bought || 0) + n; },
    async spendCredits(userId, n) {
      const p = prof(userId);
      if (!((p.credits || 0) >= n)) return -1;
      p.credits -= n; return p.credits;
    },
    async claimEvent(id) {
      if (events.has(id)) return events.get(id) === "done" ? "done" : "busy";
      events.set(id, "pending"); return "new";
    },
    async finishEvent(id) { events.set(id, "done"); },
    async releaseEvent(id) { events.delete(id); },
    async listCharts(userId) {
      const m = charts.get(userId) || new Map();
      return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([slot, c]) => ({ slot, ...c }));
    },
    async saveChart(userId, slot, chart) {
      if (!charts.has(userId)) charts.set(userId, new Map());
      charts.get(userId).set(slot, { ...chart, updated_at: new Date().toISOString() });
    },
    async deleteChart(userId, slot) { charts.get(userId)?.delete(slot); },
    async usage(day, ipHash) {
      for (const k of usage.keys()) if (!k.startsWith(day + "|")) usage.delete(k);
      return new Set(usage.get(day + "|" + ipHash) || []);
    },
    async recordUsage(day, ipHash, chartHash) {
      const k = day + "|" + ipHash;
      if (!usage.has(k)) usage.set(k, new Set());
      usage.get(k).add(chartHash);
    },
    async linkedSeeds(userId, weekStart) { return new Set(linked.get(userId + "|" + weekStart) || []); },
    async recordLinked(userId, weekStart, seed) {
      const k = userId + "|" + weekStart;
      if (!linked.has(k)) linked.set(k, new Set());
      linked.get(k).add(String(seed));
    },
    async usageKeys(userId, weekStart, kind) { return new Set(uses.get([userId, weekStart, kind].join("|")) || []); },
    async recordUse(userId, weekStart, kind, key) {
      const k = [userId, weekStart, kind].join("|");
      if (!uses.has(k)) uses.set(k, new Set());
      uses.get(k).add(key);
    },
    async forgetUse(userId, weekStart, kind, key) { const s = uses.get([userId, weekStart, kind].join("|")); if (s) s.delete(key); },
    async listReadings(userId, limit = 50) {
      return [...(readings.get(userId) || new Map()).entries()].map(([seed, v]) => ({ seed, ...v }))
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at) || b.n - a.n).slice(0, limit).map(({ n, ...v }) => v);
    },
    async getReading(userId, seed) {
      const v = readings.get(userId)?.get(String(seed));
      if (!v) return null;
      const { n, ...rest } = v;
      return { seed: String(seed), ...rest };
    },
    async saveReading(userId, seed, data) {
      if (!readings.has(userId)) readings.set(userId, new Map());
      const m = readings.get(userId), old = m.get(String(seed)), now = new Date().toISOString();
      m.set(String(seed), { data, created_at: old ? old.created_at : now, updated_at: now, n: ++counter });
    },
    async deleteReading(userId, seed) {
      if (seed == null) readings.delete(userId); else readings.get(userId)?.delete(String(seed));
    },
    async bumpPreview(day, kind) { const k = day + "|" + kind; preview.set(k, (preview.get(k) || 0) + 1); },
    async previewUsage(sinceDay) {
      return [...preview].map(([k, count]) => { const [day, kind] = k.split("|"); return { day, kind, count }; })
        .filter(r => r.day >= sinceDay).sort((a, b) => b.day.localeCompare(a.day));
    },
    async listChats(userId, limit = 50) {
      return [...(chats.get(userId) || new Map()).entries()].map(([key, v]) => ({ key, ...v }))
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at) || b.n - a.n).slice(0, limit).map(({ n, ...v }) => v);
    },
    async getChat(userId, key) {
      const v = chats.get(userId)?.get(key);
      if (!v) return null;
      const { n, ...rest } = v;
      return { key, ...rest };
    },
    async saveChat(userId, key, data) {
      if (!chats.has(userId)) chats.set(userId, new Map());
      const m = chats.get(userId), old = m.get(key), now = new Date().toISOString();
      m.set(key, { data, created_at: old ? old.created_at : now, updated_at: now, n: ++counter });
    },
    async deleteChat(userId, key) {
      if (key == null) chats.delete(userId); else chats.get(userId)?.delete(key);
    },
    async orderYear(userId, key, { year, person }) { const k = userId + "|" + key; if (!years.has(k)) years.set(k, { key, year, person, data: null, paid_at: null }); },
    async getYear(userId, key) { const r = years.get(userId + "|" + key); return r ? { ...r } : null; },
    async listYears(userId) { return [...years].filter(([k, r]) => k.startsWith(userId + "|") && r.paid_at).map(([, r]) => ({ ...r })); },
    async payYear(userId, key) { const r = years.get(userId + "|" + key); if (r) r.paid_at ||= new Date().toISOString(); return !!r; },
    async saveYear(userId, key, data) { const r = years.get(userId + "|" + key); if (r && r.paid_at) r.data = data; },
    async deleteGuestYear(key) { years.delete(GUEST + "|" + key); },
    async listLinked(userId) {
      const out = [];
      for (const [k, seeds] of linked) if (k.startsWith(userId + "|")) for (const seed of seeds) out.push({ week_start: k.slice(userId.length + 1), seed });
      return out.sort((a, b) => a.week_start.localeCompare(b.week_start));
    },
    async deleteUser(userId) {
      charts.delete(userId); profiles.delete(userId); readings.delete(userId); chats.delete(userId); deleted.add(userId);
      for (const k of [...years.keys()]) if (k.startsWith(userId + "|")) years.delete(k);
      for (const k of [...uses.keys()]) if (k.startsWith(userId + "|")) uses.delete(k);
      for (const k of [...linked.keys()]) if (k.startsWith(userId + "|")) linked.delete(k);
    },
  };
}

export function createStore(env = process.env) {
  return withVault(baseStore(env), createVault(env));
}

function baseStore(env) {
  const url = env.SUPABASE_URL, key = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_KEY;
  if (url && key) {
    if (env.AUTH_TEST_TOKENS) throw new Error("AUTH_TEST_TOKENS must not be set together with Supabase");
    return supabaseStore(url, key);
  }
  return memoryStore({ testTokens: env.AUTH_TEST_TOKENS === "1" });
}

export { SLOTS };
