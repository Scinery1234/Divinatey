// Stripe billing: Premium ($20/month or $180/year) and $5 bundles of credits.
//
// Prices are found by lookup key (created by scripts/stripe-setup.mjs), or set
// directly with STRIPE_PRICE_MONTHLY / _YEARLY / _BUNDLE. The webhook is the only
// thing that turns the paid plan on or off.
//
// A personal year (/forecast/you) is a one-off US$3. Its price is set here, so it needs
// nothing created in Stripe first.
import Stripe from "stripe";
import { GUEST } from "./store.js";

export const PRICE_KEYS = { monthly: "divinatey_monthly", yearly: "divinatey_yearly", bundle: "divinaity_bundle" };
// What one $5 bundle adds: a reading uses 4 credits, a question 1.
// Tag on every checkout, subscription and customer this app creates.
export const APP = "divinaity";
export const BUNDLE_CREDITS = 20;
export const YEAR_CENTS = 300;
const PAID_STATUSES = new Set(["active", "trialing", "past_due"]);
const ENDED_STATUSES = new Set(["canceled", "incomplete_expired"]);
// "no_payment_required": a promotion code covered the whole price. (An "unpaid"
// checkout used a slow payment method; another event follows when the money lands.)
const SETTLED = new Set(["paid", "no_payment_required"]);
const isOurs = o => !!(o && o.metadata && o.metadata.app === APP);
const isLive = sub => PAID_STATUSES.has(sub.status);
const idOf = x => x && typeof x === "object" ? x.id : x || null;

export class BillingError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}

// onYearPaid(userId, key): called when a personal year's payment has gone through.
export function createBilling({ store, env = process.env, onYearPaid = () => {}, emails = false }) {
  if (!env.STRIPE_SECRET_KEY) return null;
  const opts = {};
  if (env.STRIPE_API_BASE) {                 // tests: point the SDK at a local fake
    const u = new URL(env.STRIPE_API_BASE);
    Object.assign(opts, { host: u.hostname, port: Number(u.port), protocol: u.protocol.replace(":", "") });
  }
  const stripe = new Stripe(env.STRIPE_SECRET_KEY, opts);
  const priceCache = {};

  async function priceId(kind) {
    const direct = { monthly: env.STRIPE_PRICE_MONTHLY, yearly: env.STRIPE_PRICE_YEARLY, bundle: env.STRIPE_PRICE_BUNDLE }[kind];
    if (direct) return direct;
    if (!priceCache[kind]) {
      const list = await stripe.prices.list({ lookup_keys: [PRICE_KEYS[kind]], active: true, limit: 1 });
      if (!list.data.length) throw new Error(`Stripe price with lookup key ${PRICE_KEYS[kind]} not found. Run scripts/stripe-setup.mjs.`);
      priceCache[kind] = list.data[0].id;
    }
    return priceCache[kind];
  }

  // For lookups that only add safety: if this Stripe key isn't allowed to make one,
  // log it and carry on, so nobody is stopped from paying or cancelling.
  async function ifAllowed(fn, otherwise) {
    try { return await fn(); }
    catch (e) {
      if (e.type !== "StripePermissionError") throw e;
      console.error("The Stripe key is missing a permission:", e.message);
      return otherwise;
    }
  }

  // False for a customer that was deleted, or that belongs to another Stripe key
  // (one made in test mode, say).
  async function customerExists(id) {
    try { return !(await stripe.customers.retrieve(id)).deleted; }
    catch (e) {
      if (e.code === "resource_missing") return false;
      if (e.type === "StripePermissionError") return true;      // can't look: assume it's fine
      throw e;
    }
  }

  async function customerFor(user) {
    const profile = await store.getProfile(user.id, user);
    if (profile.stripe_customer_id && await customerExists(profile.stripe_customer_id)) return profile.stripe_customer_id;
    const c = await stripe.customers.create({ email: user.email || undefined, metadata: { user_id: user.id, app: APP } });
    await store.setCustomer(user.id, c.id);
    return c.id;
  }

  // Every Premium subscription this account has with Stripe, ended ones included.
  async function subscriptionsOf(customer, userId) {
    try {
      const list = await ifAllowed(() => stripe.subscriptions.list({ customer, status: "all", limit: 100 }), { data: [] });
      return list.data.filter(s => isOurs(s) && (!s.metadata.user_id || s.metadata.user_id === userId));
    } catch (e) { if (e.code === "resource_missing") return []; throw e; }
  }

  // Closes checkout pages still open in other tabs, so the same thing can't be paid for twice.
  async function closeOpenCheckouts(customer, mode) {
    const open = await stripe.checkout.sessions.list({ customer, status: "open", limit: 100 });
    for (const s of open.data) {
      if (!isOurs(s) || (mode && s.mode !== mode)) continue;
      try { await stripe.checkout.sessions.expire(s.id); }
      catch (e) { if (e.type !== "StripeInvalidRequestError") throw e; }      // finished a moment ago
    }
  }

  // Sets the plan from what Stripe says now, not from the event: events can arrive late
  // or out of order, and an account can have an old subscription as well as a new one.
  // A live subscription wins; an ended one only ever switches off itself.
  async function syncSubscription(userId, customer, fromEvent) {
    const all = customer ? await subscriptionsOf(customer, userId) : [];
    let sub = all.find(s => s.id === fromEvent.id);
    if (!sub) {
      try { sub = await stripe.subscriptions.retrieve(fromEvent.id); }
      catch (e) {                                       // can't be read: go by what the event says
        if (!fromEvent.status || (e.code !== "resource_missing" && e.type !== "StripePermissionError")) throw e;
        sub = fromEvent;
      }
    }
    const live = all.filter(isLive).sort((a, b) => (a.status === "past_due") - (b.status === "past_due") || (b.created || 0) - (a.created || 0));
    const current = live[0] || sub;
    await store.applySubscription(userId, subscriptionFields(current), { onlyIfCurrent: !isLive(current) });
    return current;
  }

  // This app's own billing portal settings (made by scripts/stripe-setup.mjs). Without
  // them Stripe opens the account's default portal, which every site on it shares.
  let portalConfig = null;
  async function portalConfiguration() {
    if (!portalConfig) {
      const list = await ifAllowed(() => stripe.billingPortal.configurations.list({ active: true, limit: 100 }), { data: [] });
      const own = list.data.find(c => c.metadata && ["divinatey", APP].includes(c.metadata.app));
      portalConfig = own ? own.id : null;
    }
    return portalConfig;
  }

  // Runs fn once for this id, even if Stripe asks twice at the same moment.
  async function once(id, type, fn) {
    const claim = await store.claimEvent(id, type);
    if (claim === "done") return "duplicate";
    if (claim === "busy") throw new BillingError(409, "in_progress");         // Stripe tries again later
    let result;
    try { result = await fn(); }
    catch (e) {                                                              // let Stripe's next try start afresh
      await store.releaseEvent(id).catch(err => console.error("Couldn't release a Stripe event:", err.message || err));
      throw e;
    }
    // Applied: a failure to note it down must not make Stripe send it again.
    await store.finishEvent(id, type).catch(err => console.error("Couldn't mark a Stripe event as done:", err.message || err));
    return result;
  }

  // A checkout by its id, or null if Stripe doesn't have it (or won't say).
  async function checkoutSession(id) {
    if (!/^cs_\w+$/.test(String(id || ""))) return null;
    try { return await stripe.checkout.sessions.retrieve(id); }
    catch (e) {
      if (e.code === "resource_missing") return null;
      if (e.type === "StripePermissionError") { console.error("The Stripe key is missing a permission:", e.message); return null; }
      throw e;
    }
  }

  const isYear = s => s.mode === "payment" && s.metadata.kind === "year" && !!s.metadata.year_key;
  // s: the checkout, for the buyer's email (used once, to send them their year) and the receipt line.
  async function settleYear(userId, key, s) {
    const found = await store.payYear(userId, key);
    if (found) onYearPaid(userId, key, { email: (s.customer_details && s.customer_details.email) || s.customer_email || null, at: (s.created || Date.now() / 1000) * 1000 });
    else console.error("A personal year was paid for, but its order isn't in the database. Refund it in Stripe: order", key);
    return found;
  }

  // A year bought without an account: paid for by whoever holds its private link.
  const isGuestYear = s => isYear(s) && s.metadata.guest === "1";

  // Applies one event about something this app sold. Returns what it did.
  async function apply(type, o) {
    if (type === "checkout.session.completed" || type === "checkout.session.async_payment_succeeded") {
      if (isGuestYear(o)) return !SETTLED.has(o.payment_status) ? "ignored" : await settleYear(GUEST, o.metadata.year_key, o) ? "year" : "year_missing";
      const userId = o.client_reference_id || o.metadata.user_id, customer = idOf(o.customer);
      if (!userId) return "ignored";
      if (customer) await store.setCustomer(userId, customer);
      if (o.mode === "subscription" && o.subscription) {
        await syncSubscription(userId, customer, { id: idOf(o.subscription) });
        return "subscribed";
      }
      if (o.mode === "payment" && o.metadata.kind === "bundle" && SETTLED.has(o.payment_status)) {
        // Stripe can send two separate events about one checkout, so the checkout counts once too.
        return once(o.id, type, async () => { await store.addCredits(userId, BUNDLE_CREDITS); return "bundle"; });
      }
      if (isYear(o) && SETTLED.has(o.payment_status)) return await settleYear(userId, o.metadata.year_key, o) ? "year" : "year_missing";
      return "ignored";
    }
    if (type.startsWith("customer.subscription.")) {
      const customer = idOf(o.customer), userId = o.metadata.user_id || await store.userByCustomer(customer);
      if (!userId) return "ignored";
      const now = await syncSubscription(userId, customer, type === "customer.subscription.deleted" ? { ...o, status: "canceled" } : o);
      return "subscription_" + now.status;
    }
    return "ignored";
  }

  // Subscription → profile fields. current_period_end lives on the item in newer API versions.
  function subscriptionFields(sub) {
    const item = sub.items && sub.items.data && sub.items.data[0];
    const end = sub.current_period_end || (item && item.current_period_end);
    return {
      plan: PAID_STATUSES.has(sub.status) ? "paid" : "free",
      subscription_id: sub.id,
      subscription_status: sub.status,
      billing_interval: item && item.price && item.price.recurring ? item.price.recurring.interval : null,
      cancel_at_period_end: !!sub.cancel_at_period_end,
      plan_renews_at: end ? new Date(end * 1000).toISOString() : null,
    };
  }

  return {
    // A Stripe Checkout page for Premium or for a bundle (anyone signed in can buy one).
    async checkout(user, kind, returnUrl) {
      if (!PRICE_KEYS[kind]) throw new BillingError(400, "unknown plan");
      const bundle = kind === "bundle";
      const profile = await store.getProfile(user.id, user);
      const subscribed = profile.plan === "paid" && profile.subscription_id;
      if (!bundle && subscribed) throw new BillingError(409, "already_subscribed");
      const customer = await customerFor(user);
      if (!bundle) {
        // One Premium at a time, even if the first was only just paid for in another tab.
        await ifAllowed(() => closeOpenCheckouts(customer, "subscription"));
        const live = (await subscriptionsOf(customer, user.id)).find(isLive);
        if (live) {
          await store.applySubscription(user.id, subscriptionFields(live));
          throw new BillingError(409, "already_subscribed");
        }
      }
      const session = await stripe.checkout.sessions.create({
        mode: bundle ? "payment" : "subscription",
        customer,
        client_reference_id: user.id,
        line_items: [{ price: await priceId(kind), quantity: 1 }],
        metadata: { user_id: user.id, kind, app: APP },
        ...(bundle ? {} : { subscription_data: { metadata: { user_id: user.id, app: APP } } }),
        allow_promotion_codes: true,
        success_url: returnUrl + (returnUrl.includes("?") ? "&" : "?") + "checkout=" + (bundle ? "bundle" : "success"),
        cancel_url: returnUrl + (returnUrl.includes("?") ? "&" : "?") + "checkout=cancelled",
      });
      return session.url;
    },

    // A Stripe Checkout page for one personal year. Stripe is told the year and the
    // order's key, never the birth details.
    async checkoutYear(user, { key, year }, returnUrl) {
      const customer = await customerFor(user);
      // The same year can't be paid for twice from two tabs.
      await ifAllowed(async () => {
        const open = await stripe.checkout.sessions.list({ customer, status: "open", limit: 100 });
        for (const s of open.data) {
          if (!isOurs(s) || s.metadata.year_key !== key) continue;
          try { await stripe.checkout.sessions.expire(s.id); }
          catch (e) { if (e.type !== "StripeInvalidRequestError") throw e; }
        }
      });
      const meta = { user_id: user.id, kind: "year", year_key: key, app: APP };
      const session = await stripe.checkout.sessions.create({
        mode: "payment", customer, client_reference_id: user.id,
        line_items: [{ quantity: 1, price_data: { currency: "usd", unit_amount: YEAR_CENTS,
          product_data: { name: `Your ${year}, written for you`, description: "Your personal year from Divinaity. Paid once, kept in your account." } } }],
        metadata: meta, payment_intent_data: { metadata: meta, description: `Divinaity: your ${year}` },
        success_url: `${returnUrl}?checkout=year&order=${key}&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${returnUrl}?checkout=cancelled`,
      });
      return session.url;
    },

    // The same, without an account. Stripe asks the buyer for an email itself.
    async checkoutGuestYear({ key, year }, returnUrl) {
      const meta = { kind: "year", guest: "1", year_key: key, app: APP };
      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        line_items: [{ quantity: 1, price_data: { currency: "usd", unit_amount: YEAR_CENTS,
          product_data: { name: `Your ${year}, written for you`, description: "Your personal year from Divinaity. Paid once. " + (emails ? "We'll email it to you, with a private link to come back to it." : "You get a private link to come back to it.") } } }],
        metadata: meta, payment_intent_data: { metadata: meta, description: `Divinaity: your ${year}` },
        success_url: `${returnUrl}?checkout=year&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${returnUrl}?checkout=cancelled`,
      });
      return session.url;
    },
    // Back from Stripe: which guest order this checkout was for, and whether it's paid.
    async confirmGuestYear(sessionId) {
      const s = await checkoutSession(sessionId);
      if (!s || !isOurs(s) || !isGuestYear(s)) return null;
      const paid = SETTLED.has(s.payment_status);
      return { key: s.metadata.year_key, paid: paid && await settleYear(GUEST, s.metadata.year_key, s) };
    },

    // Back from Stripe: asks it directly whether this order was paid, in case its
    // message to us is late (the server may have been asleep). True once it's paid.
    async confirmYear(user, key, sessionId) {
      const s = await checkoutSession(sessionId);
      if (!s || !isOurs(s) || !isYear(s) || s.metadata.user_id !== user.id || s.metadata.year_key !== key || !SETTLED.has(s.payment_status)) return false;
      return settleYear(user.id, key, s);
    },

    // Stripe's billing portal: change plan, update card, cancel, invoices.
    async portal(user, returnUrl) {
      const profile = await store.getProfile(user.id, user);
      if (!profile.stripe_customer_id) throw new BillingError(400, "no_billing");
      const configuration = await portalConfiguration();
      const s = await stripe.billingPortal.sessions.create({ customer: profile.stripe_customer_id, return_url: returnUrl, ...(configuration ? { configuration } : {}) });
      return s.url;
    },

    // Ends every subscription at once when its account is deleted, so a deleted
    // account is never charged again. Stripe keeps its own invoice records.
    async cancelForDeletion(profile, userId) {
      const ids = new Set();
      if (profile.subscription_id && !ENDED_STATUSES.has(profile.subscription_status)) ids.add(profile.subscription_id);
      if (profile.stripe_customer_id && await customerExists(profile.stripe_customer_id)) {
        await ifAllowed(() => closeOpenCheckouts(profile.stripe_customer_id));
        for (const s of await subscriptionsOf(profile.stripe_customer_id, userId)) if (!ENDED_STATUSES.has(s.status)) ids.add(s.id);
      }
      for (const id of ids) {
        try { await stripe.subscriptions.cancel(id); }
        catch (e) { if (e.code !== "resource_missing") throw e; }
      }
      return ids.size > 0;
    },

    // Verifies and applies a webhook event. Returns what it did, for logs and tests.
    async webhook(rawBody, signature) {
      let event;
      try { event = stripe.webhooks.constructEvent(rawBody, signature, env.STRIPE_WEBHOOK_SECRET); }
      catch (e) { throw new BillingError(400, "bad_signature"); }
      // The Stripe account is shared with other sites, whose events arrive here too:
      // act only on checkouts and subscriptions this app created.
      const o = event.data.object;
      if (!isOurs(o)) return "ignored";
      return once(event.id, event.type, () => apply(event.type, o));
    },
  };
}
