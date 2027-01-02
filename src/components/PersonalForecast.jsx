import { useState, useEffect, useRef } from "react";
import { T, GRAD } from "../theme.js";
import { AREAS, THEME_LABELS, THEME_LINES, VOICES, MONTH_SYSTEMS } from "../../shared/forecast/systems.js";
import { DateFields } from "./DateFields.jsx";
import { PlacePicker } from "./ChartScreen.jsx";
import { loadSession, saveSession } from "../session.js";
import { personalYear, writeYear, yearProgress, orderYear, orderGuestYear, deleteGuestYear, emailGuestYear, isGuestKey, boughtYear, rewriteYear, boughtYears, billingErrorText, chartErrorText, oracleErrorText } from "../api.js";
import { PREVIEW } from "../preview.js";
import { useYearsOn, useGuestYearsOn, useYearEmailOn } from "./Billing.jsx";
import { codeInAddress, countStep, deviceYears, dropDeviceYear, keepDeviceYear, yearLink } from "../year-link.js";
import { YEARS, YEAR_PRICE, defaultYear } from "../forecast-years.js";
import { Agreement, Areas, ChapterWords, Hero, Strip, Summary, SystemSection, TurningPoints, body, card, h2, pad, small, system } from "./Forecast.jsx";

// One person's year. The free part (main theme, twelve months, two turning
// points) is calculated from the birth details; the full year is written on
// request. No name is asked for. In the preview the full year is open; on the
// site it's bought once, through Stripe, and kept with the buyer's account.

// Back from Stripe: which order, and the checkout to confirm it with. Bought without an
// account, the checkout itself stands for the order until the server gives its private link.
function fromStripe() {
  const q = new URLSearchParams(window.location.search), state = q.get("checkout");
  if (!state) return {};
  window.history.replaceState(null, "", window.location.pathname);
  return state === "year" ? { order: q.get("order") || q.get("session_id"), session: q.get("session_id") } : { cancelled: true };
}

const button = { background: GRAD, border: "none", borderRadius: 999, color: "#fff", fontWeight: 700, cursor: "pointer", letterSpacing: 0.5, padding: "13px 28px", fontSize: 15, minHeight: 46 };
const field = { width: "100%", padding: "10px 12px", border: "1px solid " + T.border, borderRadius: 10, fontSize: 16, color: T.text, background: T.bg, fontFamily: "Georgia,serif" };
const label = { display: "block", fontSize: 10, letterSpacing: 2, textTransform: "uppercase", color: T.muted, fontWeight: 700, margin: "0 0 6px" };

// The chart pages' person on screen, if there is one, saves typing it again.
// asked: the year in the address (/forecast/you/2027), if there is one.
function startFrom(asked) {
  const s = loadSession(), kept = s.ownYear && s.ownYear.form;
  if (kept) return asked ? { ...kept, year: asked } : kept;
  const p = s.person;
  return p && p.date ? { year: asked || defaultYear(), date: p.date, time: p.time || "", unknown: false, place: p.place && isFinite(p.place.lat) ? p.place : null } : { year: asked || defaultYear(), date: "", time: "", unknown: false, place: null };
}
const personOf = f => ({ year: +f.year, date: f.date, ...(f.unknown ? { timeUnknown: true } : { time: f.time }), tz: f.place.tz, lat: f.place.lat, lon: f.place.lon });

function Form({ start, asked, saved, busy, error, onSubmit, owned, onOpen }) {
  const [f, setF] = useState(() => YEARS.includes(start.year) ? start : { ...start, year: defaultYear() }), [missing, setMissing] = useState(null);
  const set = patch => { setF(x => ({ ...x, ...patch })); setMissing(null); };
  const submit = e => {
    e.preventDefault();
    const m = !f.date ? "Enter your birth date." : !f.unknown && !f.time ? "Enter your birth time, or tick “I don't know my birth time”." : !f.place ? "Choose your birth place from the list." : +f.date.slice(0, 4) >= +f.year ? "The birth year has to be before " + f.year + "." : null;
    if (m) return setMissing(m);
    onSubmit(f);
  };
  // Saved charts with a place can be used as they are.
  const usable = saved.filter(c => c.birth && c.birth.tz && isFinite(c.birth.lat) && c.birth.lat != null);
  return (
    <form onSubmit={submit} noValidate style={{ ...card, padding: "22px 20px" }}>
      {owned.length > 0 && (
        <div style={{ margin: "0 0 18px", paddingBottom: 16, borderBottom: "1px solid " + T.border }}>
          <p style={label}>Years you've bought</p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {owned.map(o => <button key={o.key} type="button" onClick={() => onOpen(o.key)}
              style={{ fontSize: 14, minHeight: 42, padding: "0 16px", borderRadius: 999, cursor: "pointer", border: "1px solid " + T.purple + "66", background: T.surface, color: T.purple, fontWeight: 650 }}>{o.year} {o.person ? " · born " + new Date(o.person.date + "T12:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }) : ""}</button>)}
          </div>
        </div>
      )}
      {!asked && YEARS.length > 1 && <fieldset style={{ border: "none", margin: "0 0 18px", padding: 0 }}>
        <legend style={label}>Year</legend>
        <div style={{ display: "flex", gap: 8 }}>
          {YEARS.map(y => <button key={y} type="button" aria-pressed={y === f.year} onClick={() => set({ year: y })}
            style={{ fontSize: 14.5, fontWeight: 700, minHeight: 42, padding: "0 20px", borderRadius: 999, cursor: "pointer", border: "1px solid " + (y === f.year ? T.purple : T.border), background: y === f.year ? T.purple : T.surface, color: y === f.year ? "#fff" : T.purple }}>{y}</button>)}
        </div>
      </fieldset>}
      {usable.length > 0 && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", margin: "0 0 16px" }}>
          <span style={small}>Your saved charts:</span>
          {usable.map(c => <button key={c.slot} type="button" onClick={() => set({ date: c.birth.date, time: c.birth.time, unknown: false, place: { label: c.birth.place || c.birth.tz, tz: c.birth.tz, lat: c.birth.lat, lon: c.birth.lon } })}
            style={{ fontSize: 13, padding: "6px 14px", borderRadius: 999, cursor: "pointer", border: "1px solid " + T.border, background: T.bg, color: T.text }}>{c.name || "Slot " + c.slot}</button>)}
        </div>
      )}
      <div style={{ display: "grid", gap: 16 }}>
        <div><label style={label} htmlFor="ydate">Birth date</label><DateFields id="ydate" value={f.date} onChange={date => set({ date })}/></div>
        <div>
          <label style={label} htmlFor="ytime">Birth time</label>
          <input id="ytime" type="time" style={{ ...field, maxWidth: 220, opacity: f.unknown ? 0.45 : 1 }} disabled={f.unknown} value={f.unknown ? "" : f.time} onChange={e => set({ time: e.target.value })}/>
          <label style={{ display: "flex", gap: 10, alignItems: "center", minHeight: 40, fontSize: 14.5, color: T.text, cursor: "pointer" }}>
            <input type="checkbox" checked={f.unknown} onChange={e => set({ unknown: e.target.checked })} style={{ width: 18, height: 18, accentColor: T.purple, flexShrink: 0 }}/> I don't know my birth time
          </label>
          {f.unknown && <p style={small}>That's fine. We'll use only what stays true for the whole day, so some sections will be shorter.</p>}
        </div>
        <div><label style={label} htmlFor="place">Birth place</label><PlacePicker value={f.place} onPick={place => set({ place })}/></div>
        {(missing || error) && <p role="alert" style={{ margin: 0, fontSize: 14, color: "#b91c1c" }}>{missing || error}</p>}
        <div><button type="submit" disabled={busy} style={{ ...button, opacity: busy ? 0.6 : 1 }}>{busy ? "Calculating…" : "See my " + f.year}</button></div>
        <p style={small}>No name needed. Your birth details are used only to calculate your year. {PREVIEW ? "They stay in this browser tab and aren't saved to an account." : "They stay in this browser tab, unless you buy your full year: then they're kept, encrypted, so you can come back to it. For people 18 and over."}</p>
      </div>
    </form>
  );
}

// What each chart brings to the year, in the order they're read.
const BRINGS = {
  "western": ["☉", "Planets and eclipses on your birth chart"],
  "vedic": ["☽", "Your Moon and your planetary period"],
  "chinese": ["年", "Your animal and element meet the year's"],
  "human-design": ["△", "The channels this year switches on"],
  "gene-keys": ["䷀", "Your Keys, lit by planets and Moons"],
  "numerology": ["9", "Your place in a nine-year cycle"],
};
function SixCharts() {
  return (
    <section aria-label="The six charts your year is read from" style={{ padding: "18px 0 14px" }}>
      <p style={{ ...body, fontSize: 14, lineHeight: 1.5, textAlign: "center", color: T.muted, margin: "0 4px 10px" }}>We read all six and look for where they agree.</p>
      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(max(150px,30%),1fr))", gap: 8 }}>
        {MONTH_SYSTEMS.map(s => (
          <li key={s.id} style={{ background: T.surface, border: "1px solid " + T.border, borderRadius: 14, padding: "9px 12px" }}>
            <p style={{ margin: 0, fontSize: 14, lineHeight: 1.3, fontWeight: 700, color: T.text }}><span aria-hidden="true" style={{ color: T.gold, fontSize: 17, fontWeight: 400, marginRight: 7 }}>{BRINGS[s.id][0]}</span>{s.label}</p>
            <p style={{ ...small, lineHeight: 1.45, marginTop: 2 }}>{BRINGS[s.id][1]}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

const PACES = { quiet: ["A quieter year than most", "Fewer big contacts and changes than about three in four people have."], steady: ["A steady year", "About as eventful as most people's."], full: ["A fuller year than most", "More big contacts and changes than about three in four people have."] };
function MainTheme({ free, onMore }) {
  const pace = PACES[free.pace];
  return (
    <section aria-labelledby="p-theme" style={{ ...card, padding: 20, textAlign: "center" }}>
      <h2 id="p-theme" style={{ ...h2, marginBottom: 6 }}>Your main theme</h2>
      <p style={{ fontSize: 25, lineHeight: 1.3, fontWeight: 700, color: T.text, margin: 0 }}>{THEME_LABELS[free.lead]}</p>
      <p style={{ ...body, fontSize: 15.5, margin: "6px 0 0" }}>{THEME_LINES[free.lead]}</p>
      <p style={{ ...small, marginTop: 6 }}>{free.leadVoices > 1 ? free.leadVoices + " of " + VOICES.length + " voices point to it" : "A mixed year: this is its strongest single thread"}</p>
      {pace ? <p style={{ ...body, fontSize: 15, marginTop: 14, padding: "12px 14px", borderRadius: 12, background: T.bg }}><b style={{ color: T.purple }}>{pace[0]}.</b> {pace[1]}</p>
        : <p style={{ ...small, marginTop: 14, padding: "12px 14px", borderRadius: 12, background: T.bg }}>Read without a birth time: only what holds true for the whole day is counted.</p>}
      {onMore && <p style={{ margin: "14px 0 0" }}><button className="link-btn" onClick={onMore} style={{ color: T.purple, fontWeight: 650, fontSize: 14.5 }}>See what’s in your full {free.year} ↓</button></p>}
    </section>
  );
}

function Offer({ free, job, error, notice, busy, confirming, signedIn, noAccount, emails, owned, onWrite, onSample }) {
  const writing = job && job.status === "writing";
  return (
    <section aria-labelledby="p-full" style={{ ...card, padding: 20, border: "1px solid " + T.purple + "55" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
        <h2 id="p-full" style={{ fontSize: 20, fontWeight: 700, color: T.text, margin: 0 }}>Your full {free.year}</h2>
        <p style={{ margin: 0, fontSize: 15, color: T.text }}><b style={{ fontSize: 20 }}>{YEAR_PRICE}</b> once</p>
      </div>
      <ul style={{ ...body, margin: "10px 0 16px", paddingLeft: 20, fontSize: 14.5, lineHeight: 1.7 }}>
        <li>Your year in four chapters, written for you</li>
        <li>All {free.turning.length + free.more} turning points, and what each could bring</li>
        <li>{AREAS.map(a => a.label.toLowerCase()).join("; ").replace(/^./, c => c.toUpperCase())}</li>
        <li>What each of your six charts says about this year: Western, Vedic and Chinese astrology, Human Design, Gene Keys and numerology</li>
        <li>Where your year differs from everyone else's</li>
      </ul>
      {confirming ? <p role="status" style={{ ...body, fontWeight: 650 }}>Thanks. Confirming your payment…</p> : writing ? (
        <div role="status" aria-live="polite">
          <p style={{ ...body, fontWeight: 650 }}>Writing your year… {job.done} of {job.of} parts done</p>
          <div aria-hidden="true" style={{ height: 8, borderRadius: 8, background: T.bg, border: "1px solid " + T.border, marginTop: 8, overflow: "hidden" }}>
            <div style={{ width: Math.max(4, 100 * job.done / job.of) + "%", height: "100%", background: T.purple, transition: "width .6s" }}/>
          </div>
          <p style={{ ...small, marginTop: 8 }}>This can take a minute or two. You can leave this page open and come back to it.</p>
        </div>
      ) : <>
        {error && <p role="alert" style={{ margin: "0 0 12px", fontSize: 14, color: "#b91c1c" }}>{error}</p>}
        {notice && <p role="status" style={{ margin: "0 0 12px", fontSize: 14, color: T.muted }}>{notice}</p>}
        <button onClick={onWrite} disabled={busy} style={{ ...button, opacity: busy ? 0.6 : 1 }}>{busy ? "One moment…" : PREVIEW || owned ? (error ? "Try again" : "Write my full year") : "Get my full " + free.year + " · " + YEAR_PRICE}</button>
        <p style={{ ...small, marginTop: 10 }}>{PREVIEW ? `Free while you're in the preview. On the site it's ${YEAR_PRICE}, paid once, with no credits or subscription.`
          : owned ? "You've paid for this year, so trying again costs nothing."
          : (signedIn ? "" : noAccount ? (emails ? "No account needed: we'll email it to you. " : "No account needed. ") : "You'll create an account first, so your year has a home. ") + "Paid once, in US dollars, with no subscription. Secure checkout with Stripe."}</p>
        {!PREVIEW && !owned && <p style={{ ...small, marginTop: 6 }}>Want to see the style first? <button className="link-btn" onClick={onSample} style={{ color: T.purple, fontWeight: 650, fontSize: 12.5 }}>Read the year for everyone, free</button></p>}
      </>}
    </section>
  );
}

// Bought without an account: the way back is a private link.
function PrivateLink({ year, code, onDeleted }) {
  const emails = useYearEmailOn() === true, [to, setTo] = useState(""), [sending, setSending] = useState(false);
  const [said, setSaid] = useState(null), [asking, setAsking] = useState(false);
  const link = yearLink(year, code);
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setSaid("Link copied."); }
    catch (e) { setSaid("Couldn't copy it. Press and hold the link below to copy it yourself."); }
  };
  const send = async e => {
    e.preventDefault(); setSending(true); setSaid(null);
    try { await emailGuestYear(code, to.trim()); setSaid("Sent to " + to.trim() + ". It can take a minute or two."); setTo(""); }
    catch (err) { setSaid(err && err.code === "bad email" ? "Check the email address." : err && err.code === "too many emails" ? "That's enough emails for today. Copy your link instead." : "That couldn't be sent. Copy your link instead, or try again."); }
    setSending(false);
  };
  const remove = async () => {
    try { await deleteGuestYear(code); onDeleted(); }
    catch (e) { setAsking(false); setSaid("That couldn't be deleted. Try again."); }
  };
  const quiet = { background: "none", border: "1px solid " + T.border, borderRadius: 999, color: T.purple, fontWeight: 650, cursor: "pointer", padding: "0 18px", fontSize: 14, minHeight: 42, display: "inline-flex", alignItems: "center", textDecoration: "none" };
  return (
    <section aria-labelledby="p-link" style={{ ...card, padding: 20, border: "1px solid " + T.purple + "55" }}>
      <h2 id="p-link" style={{ fontSize: 18, fontWeight: 700, color: T.text, margin: 0 }}>Keep your link</h2>
      <p style={{ ...body, fontSize: 14.5, margin: "6px 0 12px" }}>This private link is how you come back to your year, on any device. Anyone who has it can read your year, so share it only with people you trust.{emails && " We also email it, with your whole year, to the address you gave at checkout."}</p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button onClick={copy} style={{ ...button, padding: "0 20px", fontSize: 14, minHeight: 42 }}>Copy my link</button>
        {!emails && <a href={"mailto:?subject=" + encodeURIComponent("My " + year + " from Divinaity") + "&body=" + encodeURIComponent(link)} style={quiet}>Email it to myself</a>}
      </div>
      {emails && <form onSubmit={send} style={{ marginTop: 14 }}>
        <label htmlFor="resend" style={{ ...small, display: "block", marginBottom: 6 }}>Didn't get the email? Send it again:</label>
        <div style={{ display: "flex", gap: 8 }}>
          <input id="resend" type="email" required autoComplete="email" value={to} onChange={e => setTo(e.target.value)} placeholder="you@example.com" style={{ flex: 1, minWidth: 0, fontSize: 16, minHeight: 42, padding: "0 12px", borderRadius: 10, border: "1px solid " + T.border, background: T.bg, color: T.text }}/>
          <button type="submit" disabled={sending} style={{ ...quiet, opacity: sending ? 0.6 : 1 }}>{sending ? "Sending…" : "Send"}</button>
        </div>
      </form>}
      {said && <p role="status" style={{ ...small, marginTop: 10 }}>{said}</p>}
      <p style={{ ...small, marginTop: 10, overflowWrap: "anywhere" }}>{link}</p>
      <p style={{ ...small, marginTop: 8 }}>{asking
        ? <>Delete this year for good? It can't be opened again. <button className="link-btn" onClick={remove} style={{ color: T.pink, fontWeight: 650, fontSize: 12.5 }}>Yes, delete it</button> · <button className="link-btn" onClick={() => setAsking(false)} style={{ color: T.purple, fontWeight: 650, fontSize: 12.5 }}>Keep it</button></>
        : <button className="link-btn" onClick={() => setAsking(true)} style={{ color: T.muted, fontSize: 12.5 }}>Delete this year</button>}</p>
    </section>
  );
}

function Differs({ facts, text }) {
  const rows = [["Stronger for you", facts.differs.yours], ["Strong for both", facts.differs.both], ["Stronger for everyone else", facts.differs.others]].filter(([, t]) => t.length);
  return (
    <section aria-labelledby="p-differs" style={card}>
      <h2 id="p-differs" style={h2}>Where your year differs</h2>
      <p style={body}>{text}</p>
      <dl style={{ ...small, margin: "12px 0 0", display: "grid", gap: 6 }}>
        {rows.map(([k, t]) => <div key={k} style={{ display: "flex", flexWrap: "wrap", gap: "0 8px" }}><dt style={{ fontWeight: 650 }}>{k}:</dt><dd style={{ margin: 0 }}>{t.map(x => THEME_LABELS[x]).join(", ")}</dd></div>)}
      </dl>
    </section>
  );
}

function FullYear({ facts, text }) {
  const y = facts.year;
  return <>
    <Summary text={text}/>
    <Agreement facts={facts}/>
    <section aria-labelledby="p-chapters" style={{ marginTop: 28 }}>
      <h2 id="p-chapters" style={{ ...h2, margin: "0 0 0 4px" }}>Your year in four chapters</h2>
      {facts.chapters.map((c, i) => <div key={c.from} style={card}><ChapterWords from={y + "-" + pad(c.from)} to={y + "-" + pad(c.to)} words={text.chapters[i]}/></div>)}
    </section>
    <TurningPoints festivals={false} turning={facts.turning} lines={text.turning.map((l, i) => <>{l}<Source e={facts.turning[i]}/></>)}/>
    <Areas strip={facts.strip} year={y} text={text}/>
    <Differs facts={facts} text={text.differs}/>
    <h2 style={{ ...h2, margin: "28px 0 0 4px" }}>What each system says about your {y}</h2>
    {MONTH_SYSTEMS.map(s => <SystemSection key={s.id} s={s} facts={facts.systems[s.id]} text={text.systems[s.id]} quiet="No strong theme"/>)}
  </>;
}
// What a turning point is about, and which system it comes from. The birthday belongs to none.
const Source = ({ e }) => !e.theme ? null : <span style={{ display: "block" }}><b style={{ color: T.purple, fontWeight: 600 }}>{THEME_LABELS[e.theme]}</b> · {system(e.system).label}</span>;

export default function PersonalForecast({ path, auth, onNav, onSignUp }) {
  const back = useRef(null);
  if (!back.current) back.current = PREVIEW ? {} : fromStripe();
  const yearsOn = useYearsOn(), noAccount = useGuestYearsOn() === true, emails = useYearEmailOn() === true, signedIn = !!(auth && auth.session);
  const asked = YEARS.find(y => path === "forecast/you/" + y) || null;
  // A private link (#year=…) opens that year, whatever this tab was showing.
  const linked = useRef(undefined);
  if (linked.current === undefined) linked.current = PREVIEW ? null : codeInAddress();
  const kept = useRef(linked.current && linked.current !== loadSession().yearOrder ? null : loadSession().ownYear || null);
  // A free result for a year that's over isn't brought back (a bought one is).
  if (kept.current && !loadSession().yearOrder && !YEARS.includes(String(kept.current.free.year))) kept.current = null;
  const [form, setForm] = useState(() => startFrom(asked));
  const [free, setFree] = useState(kept.current ? kept.current.free : null);
  const [job, setJob] = useState(kept.current ? kept.current.job : null);          // {id, status, done, of, facts, text}
  const [busy, setBusy] = useState(false), [error, setError] = useState(null), [writeError, setWriteError] = useState(null);
  const [order, setOrder] = useState(back.current.order || linked.current || (!PREVIEW && loadSession().yearOrder) || null);      // a bought (or just paid for) year
  const [buying, setBuying] = useState(false), [owned, setOwned] = useState([]);
  const top = useRef(null), guest = isGuestKey(order), code = guest && !order.startsWith("cs_") ? order : null;
  useEffect(() => { countStep("view"); }, []);
  // The address is the private link while a year bought without an account is open.
  useEffect(() => {
    if (PREVIEW) return;
    if (code && codeInAddress() !== code) window.history.replaceState(null, "", window.location.pathname + "#year=" + code);
    else if (!order && codeInAddress()) window.history.replaceState(null, "", window.location.pathname);
  }, [code, order, path]);
  // Kept in this tab, so a refresh doesn't lose the year or the writing in progress.
  useEffect(() => { saveSession({ ownYear: free ? { form, free, job } : null, yearOrder: order }); }, [form, free, job, order]);
  useEffect(() => {
    document.title = (free ? "Your " + free.year : "Your year") + " · Divinaity";
    return () => { document.title = "Divinaity — I Ching + Tarot"; };
  }, [free]);

  const calculate = async f => {
    setBusy(true); setError(null); setWriteError(null);
    try { const r = await personalYear(personOf(f)); setForm(f); setJob(null); setOrder(null); setFree(r); countStep("free"); if (path !== "forecast/you/" + f.year) onNav("forecast/you/" + f.year); if (top.current) top.current.scrollIntoView({ block: "start" }); }
    catch (e) { setError(e && e.code === "invalid birth year" ? "Check the birth year." : e && e.code === "under 18" ? "Divinaity is for people 18 and over." : chartErrorText(e)); }
    setBusy(false);
  };
  // Another year for the same person: from its button here, or from that year's own page.
  const showing = free && String(free.year);
  const goYear = y => { if (y !== showing && !busy) calculate({ ...form, year: y }); };
  useEffect(() => { if (asked && showing && asked !== showing) goYear(asked); }, [asked]);   // eslint-disable-line react-hooks/exhaustive-deps
  const buy = async () => {
    setWriteError(null); back.current = {};
    if (!order) countStep("buy");
    if (!signedIn && noAccount && !order) {
      setBuying(true);
      try { return window.location.assign((await orderGuestYear(personOf(form))).url); }
      catch (e) { setWriteError(e && e.code === "under 18" ? "Divinaity is for people 18 and over." : billingErrorText(e)); }
      return setBuying(false);
    }
    if (!signedIn && !guest) { saveSession({ afterSignIn: "forecast/you/" + free.year }); return onSignUp(); }
    setBuying(true);
    try {
      if (order) { setJob(await rewriteYear(order)); setBuying(false); return; }
      const r = await orderYear(personOf(form));
      if (!r.paid) return window.location.assign(r.url);
      setOrder(r.key);
    } catch (e) { setWriteError(e && e.code === "under 18" ? "Divinaity is for people 18 and over." : order ? oracleErrorText(e) : billingErrorText(e)); }
    setBuying(false);
  };
  // A bought year: confirmed, then followed until it's written. It's kept with the
  // account, so this also opens it on another day or device.
  const waiting = !PREVIEW && order && (signedIn || guest) && !(job && job.status === "ready") && !writeError;
  useEffect(() => {
    if (!waiting) return;
    let live = true, timer, misses = 0, unpaid = 0;
    const ask = async () => {
      try {
        const r = await boughtYear(order, back.current.session);
        if (!live) return;
        misses = 0;
        if (r.free) { setFree(r.free); setForm(f => ({ ...f, year: String(r.year), date: r.person.date, time: r.person.time || "", unknown: !r.person.time })); }
        if (back.current.session && r.status !== "unpaid") { countStep("paid"); back.current = {}; }
        if (r.status === "unpaid") {
          if (++unpaid < 16) { timer = setTimeout(ask, 2500); return; }
          setOrder(null); return setWriteError("We haven't heard from Stripe about your payment yet. If you paid, refresh this page in a few minutes: you won't be charged twice. Still stuck? Email hello@madehappen.com.");
        }
        setJob(r);
        // Paid for: from here on it's followed by its private link, not Stripe's checkout.
        if (r.guest) { keepDeviceYear(r.key, r.year); if (r.key !== order) return setOrder(r.key); }
        if (r.status === "writing") timer = setTimeout(ask, 2500);
      } catch (e) {
        if (!live) return;
        if (e && ["network", "timeout"].includes(e.code) && ++misses < 20) { timer = setTimeout(ask, 4000); return; }
        if (e && e.status === 404) { dropDeviceYear(order); if (guest && !free) setError("That link doesn't open a year any more. It may have been deleted."); return setOrder(null); }
        setWriteError(oracleErrorText(e));
      }
    };
    ask();
    return () => { live = false; clearTimeout(timer); };
  }, [waiting, order]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (PREVIEW || free) return;
    setOwned(deviceYears());
    if (signedIn) boughtYears().then(r => setOwned([...r.years, ...deviceYears()]), () => {});
  }, [signedIn, free]);
  const write = async () => {
    setWriteError(null);
    try { setJob(await writeYear(personOf(form))); }
    catch (e) { setJob(null); setWriteError(e && e.status === 429 ? "That's a lot of years at once. Wait ten minutes, then try again." : oracleErrorText(e)); }
  };
  // While it's being written, ask every few seconds. A network blip is retried;
  // if the server has restarted and lost the job, it's started again once.
  const restarted = useRef(false);
  const writing = PREVIEW && job && job.status === "writing" ? job.id : null;
  useEffect(() => {
    if (!writing) return;
    let live = true, timer, misses = 0;
    const ask = async () => {
      try {
        const r = await yearProgress(writing);
        if (!live) return;
        misses = 0; setJob(r);
        if (r.status === "writing") timer = setTimeout(ask, 2500);
      } catch (e) {
        if (!live) return;
        if (e && e.status === 404 && !restarted.current) { restarted.current = true; return write(); }
        if (e && ["network", "timeout"].includes(e.code) && ++misses < 20) { timer = setTimeout(ask, 4000); return; }
        setJob(null); setWriteError(oracleErrorText(e));
      }
    };
    timer = setTimeout(ask, 1200);
    return () => { live = false; clearTimeout(timer); };
  }, [writing]);   // eslint-disable-line react-hooks/exhaustive-deps

  const done = job && job.status === "ready" && job.text;
  const birth = free && (new Date(form.date + "T12:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric" }) + (form.unknown ? ", time unknown" : ", " + form.time) + (form.place ? ", " + form.place.label : ""));
  const forEveryone = <p style={{ textAlign: "center", margin: "0 0 4px" }}><button className="link-btn" onClick={() => onNav("forecast/" + (free ? free.year : form.year))} style={{ color: T.purple, fontWeight: 650, fontSize: 14 }}>← The year for everyone</button></p>;
  return (
    <div ref={top} style={{ paddingTop: 6 }}>
      {(PREVIEW || free) && forEveryone}
      {!PREVIEW && yearsOn === false && !order ? <section style={{ ...card, padding: 20, textAlign: "center" }}><p style={body}>Personal years aren't open yet. The year for everyone is free to read.</p></section>
      : !free && order ? <p role="status" style={{ textAlign: "center", color: T.muted, padding: 40 }}>{writeError ? <span role="alert" style={{ color: "#b91c1c" }}>{writeError}</span> : signedIn || guest ? "Opening your year…" : <>Sign in to open your year. <button className="link-btn" onClick={() => { saveSession({ afterSignIn: "forecast/you" }); onSignUp(); }} style={{ color: T.purple, fontWeight: 650 }}>Sign in</button></>}</p>
      : !free ? <>
        <Hero title={asked ? `What’s your ${asked} about?` : "What’s your year about?"} line="Six charts, cast from your birth details and read together as one year" big/>
        {!PREVIEW && <p style={{ ...body, fontSize: 14, lineHeight: 1.5, textAlign: "center", color: T.muted, margin: "0 4px 12px" }}>Your main theme, twelve-month chart and two turning points are free.</p>}
        <Form start={form} asked={asked} saved={auth && auth.me ? auth.me.charts || [] : []} busy={busy} error={error} onSubmit={calculate} owned={owned} onOpen={key => { setJob(null); setWriteError(null); setOrder(key); }}/>
        <SixCharts/>
        {!PREVIEW && forEveryone}
      </> : <>
        <Hero title={"Your " + free.year} line={done ? done.title : waiting && job ? `Thanks. Writing your year now: ${job.done} of ${job.of} parts done` : "Six charts, read together as one year"} big/>
        {YEARS.length > 1 && <nav aria-label="Your other years" style={{ display: "flex", gap: 8, justifyContent: "center", margin: "12px 0" }}>
          {YEARS.map(y => <button key={y} onClick={() => goYear(y)} disabled={busy} aria-current={y === showing ? "page" : undefined}
            style={{ fontSize: 14.5, fontWeight: 700, minHeight: 42, padding: "0 20px", borderRadius: 999, cursor: "pointer", border: "1px solid " + (y === showing ? T.purple : T.border), background: y === showing ? T.purple : T.surface, color: y === showing ? "#fff" : T.purple }}>Your {y}</button>)}
        </nav>}
        {error && <p role="alert" style={{ ...small, textAlign: "center", color: "#b91c1c" }}>{error}</p>}
        <p style={{ ...small, textAlign: "center", marginTop: 4 }}>{birth} · <button className="link-btn" onClick={() => { setFree(null); setJob(null); setOrder(null); setWriteError(null); }} style={{ color: T.purple, fontWeight: 650, fontSize: 12.5 }}>change</button></p>
        <MainTheme free={free} onMore={done || job || order ? null : () => { const el = document.getElementById("p-full"); if (el) el.scrollIntoView({ behavior: "smooth", block: "center" }); }}/>
        <Strip strip={free.strip} year={String(free.year)}/>
        {done ? <>
          {code && <PrivateLink year={String(free.year)} code={code} onDeleted={() => { dropDeviceYear(code); setFree(null); setJob(null); setOrder(null); }}/>}
          <FullYear facts={job.facts} text={done}/>
        </> : <>
          <TurningPoints festivals={false} turning={free.turning} lines={free.turning.map(e => <Source key={e.title} e={e}/>)}>
            {free.more > 0 && <p style={{ ...small, borderTop: "1px solid " + T.border, paddingTop: 10 }}>And {free.more} more in your full year.</p>}
          </TurningPoints>
          <Offer free={free} job={job} error={writeError} notice={back.current.cancelled ? "Nothing was charged." : null} busy={buying} signedIn={signedIn} noAccount={noAccount} emails={emails} onSample={() => onNav("forecast/" + free.year)}
            confirming={waiting && !job} owned={!!order} onWrite={PREVIEW ? write : buy}/>
        </>}
        <section aria-label="About this page" style={{ ...small, padding: "18px 6px 0", display: "grid", gap: 8 }}>
          <p style={{ margin: 0 }}>Your positions and dates are calculated from your birth details, and the agreement is counted from them. The words are written by AI, which is given what was calculated, not your birth details. It's for reflection, not a prediction or advice.</p>
          <p style={{ margin: 0 }}>Human Design and Gene Keys read the same 64 gates, so together they count as one voice: six systems, five voices.</p>
        </section>
      </>}
    </div>
  );
}
