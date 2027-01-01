// The paid preview (/preview) is behind a password. Until this browser has a
// token from the server, the preview shows only the password screen.
// /preview/usage shows how much each feature has been used.
import { useEffect, useState } from "react";
import { T, SCRIPT, GRAD } from "../theme.js";
import { previewToken, setPreviewToken, routePath, BASE } from "../preview.js";
import { unlockPreview, previewUsage, ApiError } from "../api.js";

export function PreviewGate({ children }) {
  const [unlocked, setUnlocked] = useState(!!previewToken());
  if (!unlocked) return <PasswordScreen onUnlocked={function(){ setUnlocked(true); }} />;
  if (routePath() === "usage") return <UsageScreen />;
  return children;
}

const page = { minHeight: "100vh", background: T.bg, display: "flex", alignItems: "center", justifyContent: "center", padding: 24 };
const box = { background: T.surface, border: "1px solid " + T.border, borderRadius: 20, padding: 28, width: "100%", maxWidth: 360, textAlign: "center" };

function PasswordScreen({ onUnlocked }) {
  const [pw, setPw] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const submit = async function(e) {
    e.preventDefault();
    if (!pw.trim() || busy) return;
    setBusy(true); setError("");
    try {
      const { token } = await unlockPreview(pw);
      setPreviewToken(token);
      onUnlocked();
    } catch (err) {
      setError(err instanceof ApiError && err.code === "wrong_password" ? "That password isn't right."
        : err instanceof ApiError && err.status === 429 ? "Too many tries. Wait ten minutes, then try again."
        : err instanceof ApiError && err.code === "preview_off" ? "The preview is closed."
        : err instanceof ApiError && err.code === "no_password" ? "The preview has no password set yet (PREVIEW_PASSWORD on the server)."
        : "Couldn't check the password. Try again.");
    }
    setBusy(false);
  };
  return (
    <main style={page}>
      <form onSubmit={submit} style={box}>
        <h1 style={{ fontFamily: SCRIPT, fontWeight: 400, fontSize: 34, color: T.text, margin: "0 0 6px" }}>Divinaity preview</h1>
        <p style={{ fontSize: 13, color: T.muted, lineHeight: 1.6, margin: "0 0 18px" }}>Enter the preview password to try every paid feature.</p>
        <input type="password" value={pw} onChange={function(e){ setPw(e.target.value); }} autoFocus autoComplete="current-password"
          aria-label="Preview password" placeholder="Password"
          style={{ width: "100%", boxSizing: "border-box", padding: "11px 14px", fontSize: 15, borderRadius: 12, border: "1px solid " + T.border, marginBottom: 12, color: T.text }} />
        {error && <p role="alert" style={{ fontSize: 13, color: "#b91c1c", margin: "0 0 12px" }}>{error}</p>}
        <button type="submit" disabled={busy || !pw.trim()}
          style={{ width: "100%", padding: "11px 14px", fontSize: 14, fontWeight: 600, color: "#fff", background: GRAD, border: "none", borderRadius: 12, cursor: "pointer", opacity: busy || !pw.trim() ? 0.6 : 1 }}>
          {busy ? "Checking…" : "Enter"}
        </button>
        <p style={{ fontSize: 12, color: T.dim, margin: "16px 0 0" }}><a href="/" style={{ color: T.purple }}>Go to the main site</a></p>
      </form>
    </main>
  );
}

const LABELS = {
  visitor: "Devices that used the preview", unlock: "Password entered", unlock_failed: "Wrong password",
  draw: "Cards drawn", interpret: "Readings", chat: "Oracle chat messages", chart: "Charts opened", "chart-explain": "Chart explanations",
  "chart-reading": "Chart reading sections", "chart-chat": "Chart chat messages", partner: "Partner charts",
  "partner-reading": "Partner readings", "personal-forecast": "Personal years opened", "personal-forecast/write": "Personal years written",
};

function UsageScreen() {
  const [rows, setRows] = useState(null), [error, setError] = useState("");
  useEffect(function(){
    previewUsage().then(function(r){ setRows(r.rows); }, function(){ setError("Couldn't load the usage counts."); });
  }, []);
  const days = rows ? [...new Set(rows.map(function(r){ return r.day; }))] : [];
  const kinds = rows ? [...new Set(rows.map(function(r){ return r.kind; }))].filter(function(k){ return !k.startsWith("year:"); }).sort(function(a, b){
    const order = Object.keys(LABELS); return (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99) || a.localeCompare(b);
  }) : [];
  const count = function(day, kind){ const r = rows.find(function(x){ return x.day === day && x.kind === kind; }); return r ? Number(r.count) : 0; };
  const total = function(kind){ return rows.filter(function(x){ return x.kind === kind; }).reduce(function(a, x){ return a + Number(x.count); }, 0); };
  // The live site's personal year page: one row per ad, one column per step.
  const yearRows = rows ? rows.filter(function(r){ return r.kind.startsWith("year:"); }).map(function(r){ const p = r.kind.split(":"); return { step: p[1], from: p[2], n: Number(r.count) }; }) : [];
  const yearTotal = function(from, step){ return yearRows.filter(function(x){ return x.from === from && x.step === step; }).reduce(function(a, x){ return a + x.n; }, 0); };
  const cell = { padding: "6px 10px", borderBottom: "1px solid " + T.border, textAlign: "right", fontVariantNumeric: "tabular-nums" };
  return (
    <main style={{ minHeight: "100vh", background: T.bg, padding: "32px 16px" }}>
      <div style={{ maxWidth: 900, margin: "0 auto" }}>
        <a href={BASE + "/"} style={{ color: T.dim, fontSize: 12, letterSpacing: 2, textTransform: "uppercase", textDecoration: "none" }}>← preview</a>
        <h1 style={{ fontFamily: SCRIPT, fontWeight: 400, fontSize: 34, color: T.text, margin: "16px 0 4px" }}>Preview usage</h1>
        <p style={{ fontSize: 13, color: T.muted, margin: "0 0 20px" }}>Times each feature was used in the preview, per day (UTC), over the last 60 days.</p>
        {error && <p role="alert" style={{ color: "#b91c1c" }}>{error}</p>}
        {rows && !rows.length && <p style={{ color: T.muted }}>Nothing yet.</p>}
        {rows && rows.length > 0 && <div style={{ overflowX: "auto", background: T.surface, border: "1px solid " + T.border, borderRadius: 14 }}>
          <table style={{ borderCollapse: "collapse", fontSize: 13, color: T.text, width: "100%" }}>
            <thead><tr>
              <th style={{ ...cell, textAlign: "left" }}>Feature</th>
              <th style={cell}>Total</th>
              {days.map(function(d){ return <th key={d} style={{ ...cell, whiteSpace: "nowrap" }}>{d.slice(5)}</th>; })}
            </tr></thead>
            <tbody>{kinds.map(function(k){
              return <tr key={k}>
                <td style={{ ...cell, textAlign: "left", whiteSpace: "nowrap" }}>{LABELS[k] || k}</td>
                <td style={{ ...cell, fontWeight: 700 }}>{total(k)}</td>
                {days.map(function(d){ return <td key={d} style={cell}>{count(d, k) || ""}</td>; })}
              </tr>;
            })}</tbody>
          </table>
        </div>}
        {yearRows.length > 0 && <>
          <h2 style={{ fontFamily: SCRIPT, fontWeight: 400, fontSize: 26, color: T.text, margin: "32px 0 4px" }}>Personal year page, live site</h2>
          <p style={{ fontSize: 13, color: T.muted, margin: "0 0 14px" }}>How far visits got over the last 60 days, by the ad they came from. Open the page once with ?me=on to leave yourself out.</p>
          <div style={{ overflowX: "auto", background: T.surface, border: "1px solid " + T.border, borderRadius: 14 }}>
            <table style={{ borderCollapse: "collapse", fontSize: 13, color: T.text, width: "100%" }}>
              <thead><tr><th style={{ ...cell, textAlign: "left" }}>Came from</th>{[["view", "Opened"], ["free", "Saw free year"], ["buy", "Pressed buy"], ["paid", "Paid"]].map(function(s){ return <th key={s[0]} style={cell}>{s[1]}</th>; })}</tr></thead>
              <tbody>{[...new Set(yearRows.map(function(r){ return r.from; }))].sort().map(function(f){
                return <tr key={f}><td style={{ ...cell, textAlign: "left" }}>{f === "direct" ? "No ad" : f === "other" ? "Other link" : "Ad " + f}</td>{["view", "free", "buy", "paid"].map(function(s){ return <td key={s} style={cell}>{yearTotal(f, s) || ""}</td>; })}</tr>;
              })}</tbody>
            </table>
          </div>
        </>}
      </div>
    </main>
  );
}
