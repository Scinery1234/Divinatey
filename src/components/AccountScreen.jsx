import { useState, useEffect, useRef } from "react";
import { T, GRAD } from "../theme.js";
import { accountRedirect, authErrorText } from "../auth.js";
import { deleteChartSlot, getConfig, exportMyData, deleteMyAccount, listPastReadings, deletePastReading, listChartChats, keepChartChat, deleteChartChat } from "../api.js";
import { deviceChats } from "../session.js";
import { Turnstile } from "./Turnstile.jsx";
import { href } from "../preview.js";
import { CHART_SYSTEMS } from "./ChartScreen.jsx";
import { ContactLink } from "./common.jsx";
import { BillingPanel } from "./Billing.jsx";

const primaryBtn = { background: GRAD, border: "none", borderRadius: 999, color: "#fff", fontWeight: 700, cursor: "pointer", letterSpacing: 0.5, padding: "12px 28px", fontSize: 15 };
const ghostBtn = { fontSize: 13, color: T.muted, background: "none", border: "1px solid " + T.border, borderRadius: 999, padding: "8px 16px", cursor: "pointer", fontWeight: 600 };
const linkBtn = { background: "none", border: "none", padding: 0, color: T.purple, fontSize: 13, cursor: "pointer", fontWeight: 600 };
const field = { width: "100%", padding: "10px 12px", border: "1px solid " + T.border, borderRadius: 10, fontSize: 16, color: T.text, background: T.bg };
const lbl = { display: "block", fontSize: 10, letterSpacing: 2, textTransform: "uppercase", color: T.muted, fontWeight: 700, margin: "0 0 6px" };
const card = { background: T.surface, border: "1px solid " + T.border, borderRadius: 16, padding: "22px 20px", marginTop: 8 };
const h2 = { fontFamily: "Georgia,serif", fontWeight: 400, fontSize: 22, margin: "0 0 4px", color: T.text };
const MIN_PASSWORD = 8;

function Notice({ kind, children }) {
  if (!children) return null;
  return <p role={kind === "error" ? "alert" : "status"} style={{ margin: 0, fontSize: 13, lineHeight: 1.6, color: kind === "error" ? T.pink : T.cyan }}>{children}</p>;
}

function SignIn({ client, initialMode }) {
  const [mode, setMode] = useState(initialMode === "signup" ? "signup" : "signin");      // signin | signup | forgot
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);             // {kind, text}
  // Bot check (Cloudflare Turnstile), when the site has one configured.
  const [siteKey, setSiteKey] = useState(null);
  const [captcha, setCaptcha] = useState(null);
  const widget = useRef(null);
  // emails: false when the site can't send sign-in emails: no sign-in links or resets.
  const [emails, setEmails] = useState(true);
  useEffect(() => { getConfig().then(c => { setSiteKey(c.captcha || null); setEmails(c.emails !== false); }).catch(() => {}); }, []);
  const withCaptcha = o => captcha ? { ...o, captchaToken: captcha } : o;

  const run = async fn => {
    if (siteKey && !captcha) { setMsg({ kind: "error", text: "One moment: we're checking you're not a bot. Try again in a few seconds." }); return; }
    setBusy(true); setMsg(null);
    try { await fn(); } catch (e) { setMsg({ kind: "error", text: authErrorText(e) }); }
    if (siteKey && widget.current) widget.current.reset();   // tokens work once
    setBusy(false);
  };
  const needEmail = () => { if (!/^\S+@\S+\.\S+$/.test(email.trim())) { setMsg({ kind: "error", text: "Enter your email address." }); return false; } return true; };
  const needPassword = () => { if (password.length < MIN_PASSWORD) { setMsg({ kind: "error", text: `Passwords need at least ${MIN_PASSWORD} characters.` }); return false; } return true; };

  const submit = e => {
    e.preventDefault();
    if (!needEmail()) return;
    if (mode === "forgot") return run(async () => {
      const { error } = await client.auth.resetPasswordForEmail(email.trim(), withCaptcha({ redirectTo: accountRedirect() }));
      if (error) throw error;
      setMsg({ kind: "ok", text: "If there's an account for that email, a password reset link is on its way." });
    });
    if (!needPassword()) return;
    if (mode === "signup") return run(async () => {
      const { data, error } = await client.auth.signUp({ email: email.trim(), password, options: withCaptcha({ emailRedirectTo: accountRedirect() }) });
      if (error) throw error;
      if (!data.session) setMsg({ kind: "ok", text: "Check your email to confirm your account, then come back here." });
    });
    return run(async () => {
      const { error } = await client.auth.signInWithPassword({ email: email.trim(), password, options: withCaptcha({}) });
      if (error) throw error;
    });
  };
  const magicLink = () => {
    if (!needEmail()) return;
    run(async () => {
      const { error } = await client.auth.signInWithOtp({ email: email.trim(), options: withCaptcha({ emailRedirectTo: accountRedirect() }) });
      if (error) throw error;
      setMsg({ kind: "ok", text: "Check your email for a sign-in link. It works once and expires in an hour." });
    });
  };

  const tab = on => ({ flex: 1, padding: "10px 12px", border: "none", borderRadius: 999, cursor: "pointer", fontSize: 14, fontWeight: 700,
    background: on ? GRAD : "none", color: on ? "#fff" : T.muted });
  const pick = m => { setMode(m); setMsg(null); };
  return (
    <form onSubmit={submit} noValidate style={card}>
      {mode === "forgot" ? <h2 style={h2}>Reset your password</h2> :
        <div role="tablist" aria-label="Sign in or create an account" style={{ display: "flex", gap: 4, padding: 4, border: "1px solid " + T.border, borderRadius: 999, marginBottom: 16 }}>
          <button type="button" role="tab" aria-selected={mode === "signin"} style={tab(mode === "signin")} onClick={() => pick("signin")}>Sign in</button>
          <button type="button" role="tab" aria-selected={mode === "signup"} style={tab(mode === "signup")} onClick={() => pick("signup")}>Create account</button>
        </div>}
      <p style={{ fontSize: 13, color: T.muted, margin: "0 0 18px", lineHeight: 1.6 }}>
        {mode === "forgot" ? "We'll email you a link to set a new password."
          : mode === "signup" ? "An account keeps your plan and the charts you choose to save. Drawing and free charts don't need one."
          : "Welcome back. Drawing and free charts don't need an account."}
      </p>
      {mode === "signup" && <PrivacyNote />}
      <div style={{ display: "grid", gap: 14 }}>
        <div><label style={lbl} htmlFor="email">Email</label>
          <input id="email" type="email" autoComplete="email" style={field} value={email} onChange={e => setEmail(e.target.value)} /></div>
        {mode !== "forgot" && <div><label style={lbl} htmlFor="password">Password</label>
          <input id="password" type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} style={field} value={password} onChange={e => setPassword(e.target.value)} />
          {mode === "signup" && <p style={{ fontSize: 11, color: T.dim, margin: "6px 0 0" }}>At least {MIN_PASSWORD} characters.</p>}</div>}
        {siteKey && <Turnstile ref={widget} siteKey={siteKey} onToken={setCaptcha} />}
        <Notice kind={msg && msg.kind}>{msg && msg.text}</Notice>
        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <button type="submit" disabled={busy} style={primaryBtn}>{busy ? "one moment…" : { signin: "Sign in", signup: "Create account", forgot: "Send reset link" }[mode]}</button>
          {mode !== "forgot" && emails && <button type="button" disabled={busy} onClick={magicLink} style={ghostBtn}>Email me a sign-in link instead</button>}
        </div>
        <div style={{ display: "flex", gap: 16, flexWrap: "wrap", fontSize: 13, color: T.muted }}>
          {mode === "signin" && emails && <button type="button" style={linkBtn} onClick={() => pick("forgot")}>Forgot password?</button>}
          {mode === "signin" && !emails && <span>Forgot your password? Email <ContactLink /> from the address you signed up with.</span>}
          {mode === "forgot" && <button type="button" style={linkBtn} onClick={() => pick("signin")}>Back to sign in</button>}
        </div>
      </div>
    </form>
  );
}

// What happens to birth details, shown where people decide to make an account.
function PrivacyNote() {
  const item = { margin: 0, fontSize: 12.5, color: T.muted, lineHeight: 1.6 };
  return (
    <ul style={{ listStyle: "none", padding: "12px 14px", margin: "0 0 18px", border: "1px solid " + T.border, borderRadius: 12, display: "grid", gap: 6, background: T.bg }}>
      <li style={item}>🔒 Birth details are only stored when you save a chart, and only you can see them.</li>
      <li style={item}>✦ The AI is sent chart positions, never your name, email or birth place.</li>
      <li style={item}>🔮 Your readings and chats are kept so the oracle can remember them; delete any or all.</li>
      <li style={item}>🗑 Download or delete everything any time, from your account page.</li>
      <li style={{ ...item, marginTop: 2 }}><a href={href("safety")} style={{ color: T.purple, fontWeight: 600 }}>How we protect your data →</a></li>
    </ul>
  );
}

function SetPassword({ client, title, intro, onDone }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const submit = async e => {
    e.preventDefault();
    if (password.length < MIN_PASSWORD) return setMsg({ kind: "error", text: `Passwords need at least ${MIN_PASSWORD} characters.` });
    setBusy(true); setMsg(null);
    const { error } = await client.auth.updateUser({ password });
    setBusy(false);
    if (error) return setMsg({ kind: "error", text: authErrorText(error) });
    setPassword("");
    setMsg({ kind: "ok", text: "Password saved." });
    onDone && onDone();
  };
  return (
    <form onSubmit={submit} noValidate style={{ display: "grid", gap: 12 }}>
      {title && <h3 style={{ ...lbl, margin: 0 }}>{title}</h3>}
      {intro && <p style={{ fontSize: 13, color: T.muted, margin: 0, lineHeight: 1.6 }}>{intro}</p>}
      <div><label style={lbl} htmlFor="newpw">New password</label>
        <input id="newpw" type="password" autoComplete="new-password" style={field} value={password} onChange={e => setPassword(e.target.value)} /></div>
      <Notice kind={msg && msg.kind}>{msg && msg.text}</Notice>
      <div><button type="submit" disabled={busy} style={{ ...primaryBtn, padding: "10px 22px", fontSize: 14 }}>{busy ? "saving…" : "Save password"}</button></div>
    </form>
  );
}

function SavedCharts({ me, onOpen, onChanged }) {
  const [busy, setBusy] = useState(0);
  const [error, setError] = useState(null);
  const bySlot = Object.fromEntries((me.charts || []).map(c => [c.slot, c]));
  const remove = async slot => {
    setBusy(slot); setError(null);
    try { await deleteChartSlot(slot); await onChanged(); }
    catch (e) { setError("That chart couldn't be removed. Try again."); }
    setBusy(0);
  };
  return (
    <div style={{ display: "grid", gap: 10 }}>
      <h3 style={{ ...lbl, margin: 0 }}>Saved charts</h3>
      {me.plan !== "paid" && <p style={{ fontSize: 13, color: T.muted, margin: 0, lineHeight: 1.6 }}>Free accounts keep one person's details. The paid plan keeps two.</p>}
      {Array.from({ length: me.slots }, (_, i) => i + 1).map(slot => {
        const c = bySlot[slot];
        const sys = c && CHART_SYSTEMS.find(s => s.id === c.system);
        return (
          <div key={slot} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "12px 14px", border: "1px solid " + T.border, borderRadius: 12, flexWrap: "wrap" }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 10, letterSpacing: 2, textTransform: "uppercase", color: T.purple, fontWeight: 700 }}>Slot {slot}{sys ? " · " + sys.label : ""}</div>
              {c && c.locked ? <div style={{ fontSize: 13, color: T.dim, marginTop: 2 }}>This chart can't be unlocked any more (the site's encryption key changed). Remove it and save it again.</div>
                : c ? <div style={{ fontSize: 14, color: T.text, marginTop: 2 }}>{c.name || "Unnamed"} <span style={{ color: T.dim, fontSize: 12 }}>· {c.birth.date} {c.birth.time}{c.birth.place || c.birth.tz ? " · " + (c.birth.place || c.birth.tz.replace(/_/g, " ")) : ""}</span></div>
                : <div style={{ fontSize: 13, color: T.dim, marginTop: 2 }}>Empty. Generate a chart, then save it here.</div>}
            </div>
            {c && <div style={{ display: "flex", gap: 8 }}>
              {!c.locked && <button style={{ ...ghostBtn, color: T.purple }} onClick={() => onOpen(c)}>Open</button>}
              <button style={ghostBtn} disabled={busy === slot} onClick={() => remove(slot)}>{busy === slot ? "removing…" : "Remove"}</button>
            </div>}
          </div>
        );
      })}
      {error && <Notice kind="error">{error}</Notice>}
    </div>
  );
}

// Past draws kept with the account: reopen one with its chat, or delete it.
function PastReadings({ onOpen }) {
  const [list, setList] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null);
  const load = () => listPastReadings().then(r => setList(r.readings)).catch(() => setError("Your readings couldn't be loaded just now."));
  useEffect(() => { load(); }, []);
  const remove = async seed => {
    setBusy(seed); setError(null);
    try { await deletePastReading(seed); await load(); } catch { setError("That couldn't be deleted. Try again."); }
    setBusy(null);
  };
  const open = async seed => {
    setBusy(seed); setError(null);
    try { await onOpen(seed); } catch { setError("That reading couldn't be opened. Try again."); setBusy(null); }
  };
  const date = iso => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  return (
    <div style={{ display: "grid", gap: 10 }}>
      <h3 style={{ ...lbl, margin: 0 }}>Your readings</h3>
      <p style={{ fontSize: 13, color: T.muted, margin: 0, lineHeight: 1.6 }}>Draws you make while signed in are kept here with their chat, and the oracle can recall them in later readings.</p>
      {!list && !error && <p style={{ fontSize: 13, color: T.dim, margin: 0 }} role="status">Loading…</p>}
      {list && !list.length && <p style={{ fontSize: 13, color: T.dim, margin: 0 }}>None yet. Draw a reading while signed in and it will appear here.</p>}
      {list && list.map(r => (
        <div key={r.seed} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "12px 14px", border: "1px solid " + T.border, borderRadius: 12, flexWrap: "wrap" }}>
          <div style={{ minWidth: 0, flex: "1 1 200px" }}>
            <div style={{ fontSize: 10, letterSpacing: 2, textTransform: "uppercase", color: T.purple, fontWeight: 700 }}>{date(r.drawnAt)} · hexagram {r.hexagram}</div>
            <div style={{ fontSize: 13.5, color: T.text, marginTop: 2, lineHeight: 1.5 }}>{r.question ? "“" + r.question + "”" : <span style={{ color: T.dim }}>No questions asked</span>}
              {r.messages > 2 && <span style={{ color: T.dim, fontSize: 12 }}> · {Math.floor(r.messages / 2)} exchanges</span>}</div>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button style={{ ...ghostBtn, color: T.purple }} disabled={!!busy} onClick={() => open(r.seed)}>{busy === r.seed ? "opening…" : "Open"}</button>
            <button style={ghostBtn} disabled={!!busy} onClick={() => remove(r.seed)} aria-label={"Delete the reading from " + date(r.drawnAt)}>Delete</button>
          </div>
        </div>
      ))}
      {list && list.length > 1 && <div><button style={{ ...linkBtn, color: T.dim }} disabled={!!busy} onClick={() => remove("all")}>Delete all readings</button></div>}
      {error && <Notice kind="error">{error}</Notice>}
    </div>
  );
}

// Chart and partner-reading chats kept with a paid account. Chats still held in
// this browser tab are saved to the account first, so none are lost.
export async function saveDeviceChats() {
  for (const c of deviceChats()) { try { await keepChartChat(c); } catch (e) { /* skip one that no longer parses */ } }
}
function PastChartChats({ onOpen }) {
  const [list, setList] = useState(null), [error, setError] = useState(null), [busy, setBusy] = useState(null), [q, setQ] = useState("");
  const load = () => listChartChats().then(r => setList(r.chats)).catch(() => setError("Your chats couldn't be loaded just now."));
  useEffect(() => { saveDeviceChats().finally(load); }, []);
  const remove = async key => {
    setBusy(key); setError(null);
    try { await deleteChartChat(key); await load(); } catch { setError("That couldn't be deleted. Try again."); }
    setBusy(null);
  };
  const open = async key => {
    setBusy(key); setError(null);
    try { await onOpen(key); } catch { setError("That chat couldn't be opened. Try again."); setBusy(null); }
  };
  const date = iso => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  const shown = (list || []).filter(c => !q.trim() || (c.title + " " + c.lastQuestion).toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div style={{ display: "grid", gap: 10 }}>
      <h3 style={{ ...lbl, margin: 0 }}>Your chart chats</h3>
      <p style={{ fontSize: 13, color: T.muted, margin: 0, lineHeight: 1.6 }}>Every chat about a chart or a partner reading is kept here. Open one to see the chart again and carry on where you left off.</p>
      {list && list.length > 4 && <input aria-label="Search your chats" placeholder="search by name, chart or question…" value={q} onChange={e => setQ(e.target.value)} style={field} />}
      {!list && !error && <p style={{ fontSize: 13, color: T.dim, margin: 0 }} role="status">Loading…</p>}
      {list && !list.length && <p style={{ fontSize: 13, color: T.dim, margin: 0 }}>None yet. Ask about a chart or a partner reading and it will appear here.</p>}
      {shown.map(c => (
        <div key={c.key} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "12px 14px", border: "1px solid " + T.border, borderRadius: 12, flexWrap: "wrap" }}>
          <div style={{ minWidth: 0, flex: "1 1 200px" }}>
            <div style={{ fontSize: 10, letterSpacing: 2, textTransform: "uppercase", color: T.purple, fontWeight: 700 }}>{date(c.updatedAt)} · {Math.floor(c.messages / 2)} {c.messages > 3 ? "exchanges" : "exchange"}</div>
            <div style={{ fontSize: 14, color: T.text, marginTop: 2, fontWeight: 600 }}>{c.title}</div>
            {c.lastQuestion && <div style={{ fontSize: 12.5, color: T.muted, marginTop: 2, lineHeight: 1.5 }}>“{c.lastQuestion}”</div>}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button style={{ ...ghostBtn, color: T.purple }} disabled={!!busy} onClick={() => open(c.key)}>{busy === c.key ? "opening…" : "Open"}</button>
            <button style={ghostBtn} disabled={!!busy} onClick={() => remove(c.key)} aria-label={"Delete the chat: " + c.title}>Delete</button>
          </div>
        </div>
      ))}
      {list && list.length > 0 && q && !shown.length && <p style={{ fontSize: 13, color: T.dim, margin: 0 }}>No chats match that.</p>}
      {error && <Notice kind="error">{error}</Notice>}
    </div>
  );
}

function FreeAllowance({ free }) {
  if (!free) return null;
  return (
    <div style={{ display: "grid", gap: 6 }}>
      <h3 style={{ ...lbl, margin: 0 }}>Free account this week</h3>
      <p style={{ fontSize: 13, color: T.muted, margin: 0, lineHeight: 1.7 }}>
        Questions to the oracle: {free.chats.used} of {free.chats.max} · AI chart readings: {free.chartReadings.used} of {free.chartReadings.max}. Resets every Monday.
      </p>
    </div>
  );
}

// Download everything kept about the account, or delete it all.
function YourData({ auth }) {
  const [busy, setBusy] = useState(null);          // "export" | "delete"
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState("");
  const [msg, setMsg] = useState(null);
  const download = async () => {
    setBusy("export"); setMsg(null);
    try {
      const data = await exportMyData();
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url; a.download = "divinaity-my-data.json"; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { setMsg({ kind: "error", text: "Your data couldn't be downloaded just now. Try again in a moment." }); }
    setBusy(null);
  };
  const remove = async () => {
    setBusy("delete"); setMsg(null);
    try { await deleteMyAccount(); await auth.signOut(); }
    catch (e) {
      setMsg({ kind: "error", text: e.code === "billing_upstream" ? "We couldn't cancel your subscription with Stripe, so nothing was deleted. Try again in a moment."
        : "Your account couldn't be deleted just now. Nothing was removed. Try again in a moment." });
      setBusy(null);
    }
  };
  return (
    <div style={{ display: "grid", gap: 10 }}>
      <h3 style={{ ...lbl, margin: 0 }}>Your data</h3>
      <p style={{ fontSize: 13, color: T.muted, margin: 0, lineHeight: 1.6 }}>Download a copy of everything kept with your account, or delete it for good.</p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button style={ghostBtn} disabled={!!busy} onClick={download}>{busy === "export" ? "preparing…" : "Download my data"}</button>
        {!confirming && <button style={{ ...ghostBtn, color: T.pink }} disabled={!!busy} onClick={() => setConfirming(true)}>Delete my account</button>}
      </div>
      {confirming && <div style={{ border: "1px solid " + T.pink, borderRadius: 12, padding: "12px 14px", display: "grid", gap: 10 }}>
        <p style={{ fontSize: 13, color: T.text, margin: 0, lineHeight: 1.6 }}>This deletes your account, your saved charts and your question history straight away, and ends any subscription without a refund for the rest of the period. It can't be undone.</p>
        <div><label style={lbl} htmlFor="confirmdel">Type DELETE to confirm</label>
          <input id="confirmdel" style={field} value={typed} autoComplete="off" onChange={e => setTyped(e.target.value)} /></div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button style={{ ...ghostBtn, color: "#fff", background: T.pink, border: "none" }} disabled={typed.trim() !== "DELETE" || !!busy} onClick={remove}>{busy === "delete" ? "deleting…" : "Delete everything"}</button>
          <button style={ghostBtn} disabled={!!busy} onClick={() => { setConfirming(false); setTyped(""); }}>Keep my account</button>
        </div>
      </div>}
      <Notice kind={msg && msg.kind}>{msg && msg.text}</Notice>
    </div>
  );
}

export function AccountScreen({ auth, onOpenChart, onOpenReading, onOpenChat, initialMode }) {
  if (!auth.ready) return <p style={{ textAlign: "center", color: T.dim, marginTop: 40 }} role="status">Loading…</p>;
  if (!auth.enabled) return (
    <div style={card}><h2 style={h2}>Accounts are coming soon</h2>
      <p style={{ fontSize: 13, color: T.muted, margin: 0, lineHeight: 1.6 }}>Drawing and free charts work without an account.</p></div>
  );
  if (auth.recovery && auth.session) return (
    <div style={card}><SetPassword client={auth.client} title="Set a new password" intro="Choose a new password for your account." onDone={auth.endRecovery} /></div>
  );
  if (!auth.session) return <SignIn key={initialMode} client={auth.client} initialMode={initialMode} />;

  const me = auth.me;
  return (
    <div style={{ ...card, display: "grid", gap: 22 }}>
      <div>
        <h2 style={h2}>Your account</h2>
        <p style={{ fontSize: 13, color: T.muted, margin: 0 }}>{auth.session.user.email}</p>
      </div>
      {!me && auth.meError ? <div style={{ display: "grid", gap: 8 }}>
          <Notice kind="error">{auth.meError === "setup_needed" ? "Your account details can't load because the site's database setup isn't finished. (Site owner: run the Supabase migrations; /api/health lists which.)"
            : auth.meError === "network" || auth.meError === "timeout" ? "Couldn't reach Divinaity to load your plan. Check your connection." : "Your plan couldn't be loaded just now."}</Notice>
          <div><button style={ghostBtn} onClick={auth.refreshMe}>Try again</button></div>
        </div>
      : !me ? <p style={{ color: T.dim, margin: 0 }} role="status">Loading your plan…</p> : <>
        <BillingPanel me={me} refreshMe={auth.refreshMe} />
        <FreeAllowance free={me.free} />
        <SavedCharts me={me} onOpen={onOpenChart} onChanged={auth.refreshMe} />
        {onOpenChat && me.plan === "paid" && <PastChartChats onOpen={onOpenChat} />}
        {onOpenReading && <PastReadings onOpen={onOpenReading} />}
      </>}
      <YourData auth={auth} />
      <SetPassword client={auth.client} title="Password" intro="Set or change your password. Accounts made with a sign-in link can add one here." />
      <div><button style={ghostBtn} onClick={auth.signOut}>Sign out</button></div>
    </div>
  );
}
