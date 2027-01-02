import { useState, useEffect } from "react";
import { T, GRAD } from "../theme.js";
import { startCheckout, openPortal, billingErrorText, getConfig } from "../api.js";
import { href, PREVIEW } from "../preview.js";

// ── Pricing ─────────────────────────────────────────────────────────────────
// Free: 2 readings a day (fast model), one question each, no account.
// Bundle: $5 for 20 credits (a reading uses 4, a question 1), never expire.
// Premium: $20/month or $180/year, the deepest model, 100 readings and
// 300 questions a month, everything else unlocked.
export const PLANS = [
  { kind: "monthly", name: "Monthly", price: "US$20", per: "a month", note: "Cancel any time" },
  { kind: "yearly", name: "Yearly", price: "US$180", per: "a year", note: "Save US$60 · three months free" },
];
export const FREE_FEATURES = [
  "2 readings a day",
  "1 question to the oracle about each reading",
  "Every birth chart, for two people a day",
  "Written by our faster, lighter AI model",
  "No account needed",
];
export const BUNDLE_FEATURES = [
  "20 credits: 5 readings or 20 questions, or any mix",
  "Written by our deepest AI model",
  "Bring your birth charts into your questions",
  "Chart readings, chart chat and partner readings",
  "Save your charts; credits never expire",
];
export const PREMIUM_FEATURES = [
  "Our deepest AI model for every reading and answer",
  "100 readings and 300 questions every month",
  "Bring your birth charts into your questions",
  "AI readings and explanations of every chart, and chat about them",
  "Partner readings: you beside another person, a business, the next New or Full Moon, or a year (Vedic first)",
  "Two saved charts, your reading history, no daily chart limit",
  "Need more in a month? Add a US$5 bundle any time",
];

const primary = { background: GRAD, border: "none", borderRadius: 999, color: "#fff", fontWeight: 700, cursor: "pointer", letterSpacing: 0.5 };
const ghost = { fontSize: 13, color: T.muted, background: "none", border: "1px solid " + T.border, borderRadius: 999, padding: "8px 16px", cursor: "pointer", fontWeight: 600 };
const lbl = { fontSize: 10, letterSpacing: 2, textTransform: "uppercase", color: T.muted, fontWeight: 700, margin: 0 };
const serif = "Georgia,'Times New Roman',serif";
const fmtDay = iso => iso ? new Date(iso).toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric" }) : "";

// Sends the browser to Stripe. Returns an error message, or nothing.
export async function goToCheckout(kind, returnTo = "account") {
  try { const { url } = await startCheckout(kind, href(returnTo)); window.location.assign(url); return null; }
  catch (e) { return billingErrorText(e); }
}

// Whether payments are switched on, and whether personal years are on sale (one
// request per page load).
let configOnce = null;
function useConfigFlag(name) {
  const [on, setOn] = useState(null);
  useEffect(() => {
    configOnce ||= getConfig().catch(() => ({}));
    configOnce.then(c => setOn(!!c[name]));
  }, [name]);
  return on;
}
export const useBillingOn = () => useConfigFlag("billing");
export const useYearsOn = () => useConfigFlag("years");
// Whether a bought year is emailed to the buyer.
export const useYearEmailOn = () => useConfigFlag("yearEmail");
// Whether a year can be bought without an account.
export const useGuestYearsOn = () => useConfigFlag("guestYears");

// Choosing a bundle or a plan: signed-in people go straight to Stripe; others
// create an account first (paid things need somewhere to live).
export function useChoose(auth, onSignUp, returnTo = "account") {
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const billingOn = useBillingOn();
  const choose = async kind => {
    if (!(auth && auth.session)) return onSignUp && onSignUp();
    setBusy(kind); setError(null);
    const e = await goToCheckout(kind, returnTo);
    if (e) { setError(e); setBusy(null); }
  };
  return { busy, error, choose, billingOn };
}

const Ticks = ({ items }) => (
  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: T.muted, lineHeight: 1.75 }}>{items.map(f => <li key={f}>{f}</li>)}</ul>
);

// Free, bundle and Premium side by side (home page and account page).
export function PricingCards({ choose, busy, showFree = true, signedIn, billingOn, current }) {
  const card = { background: T.surface, border: "1px solid " + T.border, borderRadius: 18, padding: 20, display: "grid", gap: 10, alignContent: "start" };
  const price = (p, per) => <div><span style={{ fontFamily: serif, fontSize: 30, color: T.text }}>{p}</span> {per && <span style={{ fontSize: 13, color: T.muted }}>{per}</span>}</div>;
  const off = billingOn === false;
  const btn = (kind, label) => off ? null
    : <button disabled={!!busy} onClick={() => choose(kind)} style={{ ...primary, padding: "11px 18px", fontSize: 14 }}>{busy === kind ? "opening…" : label}</button>;
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(230px,1fr))", gap: 14 }}>
      {showFree && <div style={card}>
        <h3 style={{ ...lbl, color: T.muted }}>free</h3>
        {price("$0")}
        <Ticks items={FREE_FEATURES} />
      </div>}
      <div style={card}>
        <h3 style={{ ...lbl, color: T.purple }}>bundle</h3>
        {price("US$5", "one-off")}
        <Ticks items={BUNDLE_FEATURES} />
        {btn("bundle", "Buy a bundle")}
      </div>
      <div style={{ ...card, border: "1px solid " + T.purple + "66", background: "#f7f2ff" }}>
        <h3 style={{ ...lbl, color: T.purple }}>premium</h3>
        {price("US$20", "a month")}
        <div style={{ fontSize: 12, color: T.dim, marginTop: -6 }}>or US$180 a year (three months free)</div>
        <Ticks items={PREMIUM_FEATURES} />
        {current === "premium" ? <p style={{ margin: 0, fontSize: 13, color: T.cyan, fontWeight: 600 }}>{PREVIEW ? "Unlocked in this preview." : "You're on Premium."}</p>
          : !off && <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>{btn("monthly", "Monthly")}{btn("yearly", "Yearly")}</div>}
      </div>
      {(off || !signedIn) && <p style={{ gridColumn: "1 / -1", margin: 0, fontSize: 12, color: T.dim, textAlign: "center" }}>
        {off ? "Payments open soon." : "You'll create an account first, so your credits and charts have a home. Secure checkout with Stripe."}</p>}
    </div>
  );
}

const TITLES = {
  question: ["Keep the conversation going", "Your free question about this reading is used."],
  reading: ["This is part of a paid reading", "Chart readings, explanations and partner readings use our deepest AI model."],
  draw: ["That's today's 2 free readings", "Free readings come back tomorrow."],
  chat: ["Chat about your chart", "Ask anything about this chart, answered by our deepest AI model."],
};

// Shown where someone runs out of something free: the bundle and Premium, in brief.
export function Paywall({ auth, what = "question", onSignUp, returnTo = "", style }) {
  const { busy, error, choose, billingOn } = useChoose(auth, onSignUp, returnTo);
  const [title, sub] = TITLES[what] || TITLES.question;
  const signedIn = !!(auth && auth.session);
  const credits = auth && auth.me ? auth.me.credits || 0 : 0;
  return (
    <section aria-label={title} style={{ margin: "4px 0 18px", padding: 18, borderRadius: 18, border: "1px solid " + T.purple + "44", background: "linear-gradient(180deg,#ffffff,#f4efff)", display: "grid", gap: 10, textAlign: "center", ...style }}>
      <div style={{ fontSize: 9, letterSpacing: 2, color: T.purple, textTransform: "uppercase", fontWeight: 700 }}>✦ {title}</div>
      <p style={{ margin: 0, fontSize: 14, color: T.muted, lineHeight: 1.6, fontFamily: serif }}>
        {sub} Paid readings and answers are written by our deepest AI model.{credits > 0 ? ` You have ${credits} credit${credits === 1 ? "" : "s"} left.` : ""}</p>
      {billingOn === false ? <p style={{ margin: 0, fontSize: 12, color: T.dim }}>Payments open soon.</p> : <>
        <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
          <button disabled={!!busy} onClick={() => choose("bundle")} style={{ ...primary, padding: "11px 20px", fontSize: 14 }}>
            {busy === "bundle" ? "opening…" : "US$5 bundle · 5 readings or 20 questions"}</button>
          {!(auth && auth.me && auth.me.plan === "paid") && <button disabled={!!busy} onClick={() => choose("monthly")} style={{ ...ghost, color: T.purple, borderColor: T.purple + "66" }}>
            {busy === "monthly" ? "opening…" : "Premium · US$20 a month"}</button>}
        </div>
        <p style={{ margin: 0, fontSize: 11, color: T.dim, lineHeight: 1.6 }}>
          {signedIn ? "Secure checkout with Stripe. Credits never expire." : "You'll create an account first, so your credits have a home. Secure checkout with Stripe."}</p>
      </>}
      {error && <p role="alert" style={{ margin: 0, fontSize: 13, color: T.pink }}>{error}</p>}
    </section>
  );
}

// What's left: Premium's month and/or credits. One short line.
export function balanceText(b) {
  if (!b) return "";
  const parts = [];
  if (b.month) parts.push(`this month: ${b.month.readings.used} of ${b.month.readings.max} readings, ${b.month.questions.used} of ${b.month.questions.max} questions`);
  if (b.credits || !b.month) parts.push(`${b.credits || 0} credit${b.credits === 1 ? "" : "s"} left`);
  return parts.join(" · ");
}

// The billing part of the account page.
export function BillingPanel({ me, refreshMe }) {
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const b = me.billing || {};

  // Back from Stripe: say what happened, and refresh until the webhook has landed.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("checkout");
    if (!q) return;
    window.history.replaceState(null, "", window.location.pathname);
    if (q === "cancelled") return;
    setNotice(q === "bundle" ? "Thanks: your 20 credits are being added." : "Thanks: Premium is being switched on.");
    let tries = 0;
    const t = setInterval(() => { tries++; refreshMe(); if (tries >= 8) clearInterval(t); }, 2000);
    return () => clearInterval(t);
  }, [refreshMe]);

  const choose = async kind => { setBusy(kind); setError(null); const e = await goToCheckout(kind); if (e) { setError(e); setBusy(null); } };
  const manage = async () => {
    setBusy("portal"); setError(null);
    try { const { url } = await openPortal(href("account")); window.location.assign(url); }
    catch (e) { setError(billingErrorText(e)); setBusy(null); }
  };
  const premium = me.plan === "paid";
  const credits = me.credits || 0;

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <h3 style={lbl}>Plan and credits</h3>
      {notice && <p role="status" style={{ margin: 0, fontSize: 13, color: T.cyan }}>{notice}</p>}
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        {premium && <span style={{ fontSize: 11, letterSpacing: 2, textTransform: "uppercase", fontWeight: 700, padding: "5px 12px", borderRadius: 999, color: "#fff", background: GRAD }}>Premium</span>}
        {premium && b.interval && <span style={{ fontSize: 13, color: T.muted }}>{b.interval === "year" ? "US$180 a year" : "US$20 a month"}</span>}
        <span style={{ fontSize: 13, color: T.text, fontWeight: 600 }}>{credits} credit{credits === 1 ? "" : "s"}</span>
        <span style={{ fontSize: 12, color: T.dim }}>(a reading uses 4, a question 1)</span>
      </div>
      {premium && me.month && <p style={{ margin: 0, fontSize: 13, color: T.muted }}>
        This month: {me.month.readings.used} of {me.month.readings.max} readings and {me.month.questions.used} of {me.month.questions.max} questions. After that, credits are used.</p>}
      {premium && b.status === "past_due" && <p role="alert" style={{ margin: 0, fontSize: 13, color: T.pink }}>Your last payment didn't go through. Update your card in Manage billing to keep Premium.</p>}
      {premium && b.renewsAt && <p style={{ margin: 0, fontSize: 13, color: T.muted }}>{b.cancelAtPeriodEnd ? "Ends on " : "Renews on "}{fmtDay(b.renewsAt)}</p>}
      {premium && !b.subscribed && <p style={{ margin: 0, fontSize: 12, color: T.dim }}>Premium was set up by hand, so there's nothing to manage here.</p>}
      {!premium && !me.member && <p style={{ margin: 0, fontSize: 13, color: T.muted, lineHeight: 1.6 }}>
        You haven't bought anything yet, so this account gets the same as everyone: 2 free readings a day with a question each. A bundle or Premium unlocks the rest.</p>}
      {b.enabled ? <>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button style={{ ...primary, padding: "9px 18px", fontSize: 13 }} disabled={!!busy} onClick={() => choose("bundle")}>{busy === "bundle" ? "opening…" : "Buy a bundle · US$5 for 20 credits"}</button>
          {b.hasCustomer && <button style={ghost} disabled={!!busy} onClick={manage}>{busy === "portal" ? "opening…" : "Manage billing"}</button>}
        </div>
        {!premium && <PricingCards choose={choose} busy={busy} showFree={false} signedIn billingOn />}
        <p style={{ margin: 0, fontSize: 11, color: T.dim }}>Payments are handled by Stripe. Credits never expire. Cancel Premium any time from Manage billing; you keep it until the end of the period.</p>
      </> : <p style={{ margin: 0, fontSize: 13, color: T.muted }}>Payments open soon: a US$5 bundle (5 readings or 20 questions), or Premium at US$20 a month or US$180 a year.</p>}
      {error && <p role="alert" style={{ margin: 0, fontSize: 13, color: T.pink }}>{error}</p>}
    </div>
  );
}
