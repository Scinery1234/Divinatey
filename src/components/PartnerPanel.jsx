// Partner readings (paid): your chart beside another person, a business, or a
// moment (the next New or Full Moon, or a year). The server calculates; the
// written reading is a separate, optional step.
import { useState } from "react";
import { T, GRAD } from "../theme.js";
import { DateFields } from "./DateFields.jsx";
import { PlacePicker } from "./ChartScreen.jsx";
import { partnerChart, partnerText, partnerDays, chartErrorText, oracleErrorText } from "../api.js";

const KINDS = [
  ["person", "🤝", "A person", "Partner, friend or family: the classical Ashtakoota match"],
  ["business", "🏢", "A business", "Its founding date: how it sits with your chart"],
  ["new_moon", "🌑", "New Moon", "The next one, or from any date"],
  ["full_moon", "🌕", "Full Moon", "The next one, or from any date"],
  ["date", "📅", "A day", "Any date and time, in your chart"],
  ["year", "🗓", "A year", "Your solar year (Varshaphala)"],
];
const field = { width: "100%", padding: "10px 12px", border: "1px solid " + T.border, borderRadius: 10, fontSize: 16, color: T.text, background: T.bg, fontFamily: "Georgia,serif" };
const lbl = { display: "block", fontSize: 10, letterSpacing: 2, textTransform: "uppercase", color: T.muted, fontWeight: 700, margin: "0 0 6px" };
const primary = { background: GRAD, border: "none", borderRadius: 999, color: "#fff", fontWeight: 700, cursor: "pointer", letterSpacing: 0.5, padding: "10px 22px", fontSize: 14 };
const TONE = { good: "#059669", mixed: T.gold, hard: T.pink };

function Locked({ signedOut, onUpgrade }) {
  return (
    <div style={{ padding: 18, borderRadius: 14, background: "linear-gradient(135deg,#ede8ff,#fce7f3)", border: "1px solid " + T.purple + "44" }}>
      <div style={{ fontSize: 10, letterSpacing: 2, textTransform: "uppercase", color: T.purple, fontWeight: 700, marginBottom: 6 }}>✦ Partner readings · paid plan</div>
      <p style={{ margin: "0 0 10px", fontSize: 13, lineHeight: 1.7, color: T.muted }}>
        Set your chart beside a partner's, a business's founding date, the next New or Full Moon, or a year ahead, with the classical scores and an AI reading of what they mean.</p>
      <button onClick={onUpgrade} style={primary}>{signedOut ? "create an account ✦" : "see the paid plan ✦"}</button>
    </div>
  );
}

function Score({ score }) {
  const pct = score.total / score.max;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 14, margin: "4px 0 14px" }}>
      <div role="img" aria-label={`${score.total} out of ${score.max}`} style={{ width: 74, height: 74, borderRadius: 999, flexShrink: 0,
        background: `conic-gradient(${T.purple} ${pct * 360}deg, ${T.border} 0)`, display: "grid", placeItems: "center" }}>
        <div style={{ width: 58, height: 58, borderRadius: 999, background: T.surface, display: "grid", placeItems: "center", fontWeight: 800, color: T.text, fontSize: 16 }}>
          {score.total}<span style={{ fontSize: 10, color: T.dim, fontWeight: 600, marginTop: -8 }}>/ {score.max}</span></div>
      </div>
      <div style={{ fontSize: 13.5, color: T.muted, lineHeight: 1.6 }}>Guna Milan score: <strong style={{ color: T.text }}>{score.band}</strong>.<br />
        <span style={{ fontSize: 12, color: T.dim }}>18 or more is traditionally workable; one lens, not a verdict.</span></div>
    </div>
  );
}

// Good days for two people: a simplified muhurta over the coming weeks.
const BAND = { excellent: ["#059669", "excellent"], good: ["#10b981", "good"], fair: [T.gold, "fair"], "not ideal": ["#f59e0b", "not ideal"], avoid: [T.pink, "avoid"] };
const fmtDay = iso => new Date(iso + "T12:00:00Z").toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
function DayCard({ d }) {
  const [col, label] = BAND[d.band];
  return (
    <div data-day={d.date} style={{ border: "1px solid " + T.border, borderLeft: "4px solid " + col, borderRadius: 12, padding: "10px 12px", background: T.bg }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
        <strong style={{ fontSize: 14, color: T.text }}>{fmtDay(d.date)}</strong>
        <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: 1, textTransform: "uppercase", color: col }}>{label}</span>
      </div>
      <div style={{ fontSize: 12, color: T.dim, margin: "2px 0 6px" }}>Moon in {d.moon} · {d.tithi}</div>
      <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 2 }}>
        {d.reasons.map((r, i) => <li key={i} style={{ fontSize: 12.5, color: T.muted, lineHeight: 1.5 }}><span aria-hidden="true" style={{ color: r.tone === "good" ? "#059669" : T.pink, fontWeight: 800 }}>{r.tone === "good" ? "+ " : "− "}</span>{r.text}</li>)}
      </ul>
    </div>
  );
}
function CoupleDays({ chart, pairing }) {
  const [purpose, setPurpose] = useState("together"), [range, setRange] = useState(30);
  const [busy, setBusy] = useState(false), [error, setError] = useState(null), [res, setRes] = useState(null), [all, setAll] = useState(false);
  const find = async () => {
    setBusy(true); setError(null);
    try { setRes(await partnerDays(chart, pairing.partner, { purpose, days: range })); setAll(false); }
    catch (e) { setError(chartErrorText(e)); }
    setBusy(false);
  };
  const best = res ? res.best.map(d => res.days.find(x => x.date === d)).sort((a, b) => a.date.localeCompare(b.date)) : [];
  return (
    <div style={{ marginTop: 18, paddingTop: 16, borderTop: "1px solid " + T.border }}>
      <h4 style={{ fontFamily: "Georgia,serif", fontWeight: 400, fontSize: 19, margin: "0 0 4px", color: T.text }}>Good days for the two of you</h4>
      <p style={{ fontSize: 12.5, color: T.muted, margin: "0 0 12px", lineHeight: 1.6 }}>A simplified muhurta: the Moon's star and sign for both of you, the lunar day and the weekday, read at midday in your time zone.</p>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
        <div style={{ flex: "1 1 200px" }}><label style={lbl} htmlFor="dpurpose">For</label>
          <select id="dpurpose" style={field} value={purpose} onChange={e => setPurpose(e.target.value)}>
            <option value="together">Time together</option><option value="talk">Important conversations</option><option value="begin">Starting something together</option>
          </select></div>
        <div style={{ flex: "0 1 140px" }}><label style={lbl} htmlFor="drange">Over the next</label>
          <select id="drange" style={field} value={range} onChange={e => setRange(Number(e.target.value))}>
            <option value={30}>30 days</option><option value={60}>60 days</option><option value={90}>90 days</option>
          </select></div>
        <button onClick={find} disabled={busy} style={primary}>{busy ? "searching…" : "find good days ✦"}</button>
      </div>
      {error && <p role="alert" style={{ fontSize: 13, color: T.pink, margin: "10px 0 0" }}>{error}</p>}
      {res && <div style={{ marginTop: 14 }}>
        <div style={{ ...lbl, color: T.purple }}>Best days for {res.label.toLowerCase()}</div>
        {best.length ? <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(230px,1fr))", gap: 8 }}>{best.map(d => <DayCard key={d.date} d={d} />)}</div>
          : <p style={{ fontSize: 13, color: T.muted, margin: 0 }}>No strongly supported days in this stretch. Try a longer range or another purpose.</p>}
        <button className="link-btn" onClick={() => setAll(a => !a)} style={{ fontSize: 12.5, color: T.purple, fontWeight: 600, marginTop: 12 }}>{all ? "hide the other days" : `show all ${res.days.length} days`}</button>
        {all && <div role="list" aria-label="Every day" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(96px,1fr))", gap: 6, marginTop: 8 }}>
          {res.days.map(d => <div role="listitem" key={d.date} title={d.reasons.map(r => (r.tone === "good" ? "+ " : "− ") + r.text).join("\n")}
            style={{ border: "1px solid " + T.border, borderTop: "3px solid " + BAND[d.band][0], borderRadius: 8, padding: "6px 8px", fontSize: 11.5, background: T.surface }}>
            <div style={{ fontWeight: 700, color: T.text }}>{fmtDay(d.date)}</div><div style={{ color: BAND[d.band][0], fontWeight: 700 }}>{BAND[d.band][1]}</div></div>)}
        </div>}
        <p style={{ fontSize: 11, color: T.dim, margin: "10px 0 0", lineHeight: 1.6 }}>For a wedding or other big ceremony, a Jyotishi will also check the rising sign and hour of the day itself.</p>
      </div>}
    </div>
  );
}

function Result({ out, onRead, text, reading, readError, onAsk, chart, pairing }) {
  return (
    <div style={{ marginTop: 16 }}>
      <h4 style={{ fontFamily: "Georgia,serif", fontWeight: 400, fontSize: 19, margin: "0 0 4px", color: T.text }}>{out.title}</h4>
      {out.score && <Score score={out.score} />}
      {out.sections.map(sec => (
        <div key={sec.title} style={{ marginTop: 12 }}>
          <div style={{ ...lbl, color: T.purple }}>{sec.title}</div>
          <div style={{ border: "1px solid " + T.border, borderRadius: 12, overflow: "hidden" }}>
            {sec.rows.map((r, i) => (
              <div key={i} style={{ display: "grid", gridTemplateColumns: "10px minmax(90px,30%) 1fr", gap: 10, alignItems: "baseline", padding: "9px 12px", background: i % 2 ? T.bg : T.surface, fontSize: 13 }}>
                <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 999, background: TONE[r.tone] || T.dim, alignSelf: "center" }} />
                <span style={{ fontWeight: 700, color: T.text }}>{r.label}{r.value && <div style={{ fontWeight: 600, color: T.purple, fontSize: 12.5 }}>{r.value}</div>}</span>
                <span style={{ color: T.muted, lineHeight: 1.55 }}>{r.note}</span>
              </div>
            ))}
          </div>
        </div>
      ))}
      <p style={{ fontSize: 11, color: T.dim, margin: "8px 0 0" }}><span style={{ color: TONE.good }}>●</span> supportive · <span style={{ color: TONE.mixed }}>●</span> mixed · <span style={{ color: TONE.hard }}>●</span> asks for care</p>
      <div style={{ marginTop: 14 }}>
        {text ? <div style={{ padding: 16, borderRadius: 14, background: "linear-gradient(135deg,#f6f1ff,#fdf2f8)", border: "1px solid " + T.purple + "33", fontFamily: "Georgia,serif", fontSize: 15, lineHeight: 1.85, color: T.text, whiteSpace: "pre-wrap" }}>{text}</div>
          : <button onClick={onRead} disabled={reading} style={primary}>{reading ? "reading the pairing…" : "read this ✦"}</button>}
        {onAsk && <button onClick={onAsk} style={{ ...primary, background: "none", color: T.purple, border: "1px solid " + T.purple + "66", marginLeft: text ? 0 : 8, marginTop: text ? 12 : 0 }}>ask about this ✦</button>}
        {readError && <p role="alert" style={{ fontSize: 13, color: T.pink, margin: "8px 0 0" }}>{readError}</p>}
      </div>
      {out.kind === "person" && pairing && <CoupleDays key={JSON.stringify(pairing)} chart={chart} pairing={pairing} />}
    </div>
  );
}

// onResult({kind, title, partner, role}) reports the pairing on screen, so the
// chat below can talk about it; onAsk opens that conversation.
export function PartnerPanel({ chart, allowed, signedOut, onUpgrade, onResult, onAsk }) {
  const [kind, setKind] = useState(null);
  const [date, setDate] = useState(""), [time, setTime] = useState("12:00"), [place, setPlace] = useState(null);
  const [role, setRole] = useState("");
  const born = Number(String(chart.date || "").slice(0, 4)) || 1990;
  const [year, setYear] = useState(new Date().getFullYear());
  const [busy, setBusy] = useState(false), [error, setError] = useState(null), [out, setOut] = useState(null);
  const [text, setText] = useState(null), [reading, setReading] = useState(false), [readError, setReadError] = useState(null);
  const [sent, setSent] = useState(null);
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const [mdate, setMdate] = useState(today), [mtime, setMtime] = useState("12:00");
  const lunation = kind === "new_moon" || kind === "full_moon";
  const needsChart = kind === "person" || kind === "business";

  const run = async k => {
    const which = k || kind;
    const partner = which === "year" ? { kind: which, year: Number(year) }
      : (which === "person" || which === "business") ? { kind: which, date, time, tz: place && place.tz, lat: place && place.lat, lon: place && place.lon }
      : which === "date" ? { kind: which, date: mdate, time: mtime }
      : { kind: which, ...(mdate && mdate !== today ? { date: mdate } : {}) };     // a lunation: the next one, or the first after a chosen date
    if (which === "date" && !mdate) return setError("Choose a date.");
    if ((which === "person" || which === "business") && (!date || !place)) return setError("Enter a date and choose a place.");
    setBusy(true); setError(null); setOut(null); setText(null); setReadError(null);
    try {
      const res = await partnerChart(chart, partner, which === "person" ? role : "");
      const pairing = { partner, role: which === "person" ? role : "" };
      setOut(res); setSent(pairing);
      onResult && onResult({ kind: which, title: res.title, ...pairing });
    }
    catch (e) { setError(e.code && e.code !== "internal" && e.status === 400 ? "Check the details: " + e.code + "." : chartErrorText(e)); }
    setBusy(false);
  };
  const pick = k => { setKind(k); setOut(null); setText(null); setError(null); if (k === "new_moon" || k === "full_moon") run(k); };
  const readIt = async () => {
    setReading(true); setReadError(null);
    try { setText((await partnerText(chart, sent.partner, sent.role)).text); } catch (e) { setReadError(oracleErrorText(e)); }
    setReading(false);
  };

  return (
    <section aria-labelledby="partner-h" style={{ marginTop: 18, padding: "18px 16px", borderRadius: 16, background: T.surface, border: "1px solid " + T.border }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
        <h3 id="partner-h" style={{ fontFamily: "Georgia,serif", fontWeight: 400, fontSize: 21, margin: 0, color: T.text }}>Partner readings</h3>
        <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase", color: "#fff", background: GRAD, borderRadius: 999, padding: "3px 9px" }}>paid</span>
      </div>
      <p style={{ fontSize: 13, color: T.muted, margin: "6px 0 14px", lineHeight: 1.6 }}>Set this chart beside someone or something else.</p>
      {!allowed ? <Locked signedOut={signedOut} onUpgrade={onUpgrade} /> : <>
        <div role="group" aria-label="Partner" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(140px,1fr))", gap: 8 }}>
          {KINDS.map(([k, icon, name, sub]) => (
            <button key={k} onClick={() => pick(k)} aria-pressed={kind === k} style={{ textAlign: "left", padding: "10px 12px", borderRadius: 12, cursor: "pointer",
              border: "1.5px solid " + (kind === k ? T.purple : T.border), background: kind === k ? "#f6f1ff" : T.bg }}>
              <div style={{ fontWeight: 700, fontSize: 14, color: T.text }}><span aria-hidden="true">{icon} </span>{name}</div>
              <div style={{ fontSize: 11.5, color: T.dim, lineHeight: 1.45, marginTop: 2 }}>{sub}</div>
            </button>
          ))}
        </div>
        {needsChart && <form onSubmit={e => { e.preventDefault(); run(); }} style={{ display: "grid", gap: 12, marginTop: 14 }}>
          <div><label style={lbl} htmlFor="pdate">{kind === "business" ? "Founding date" : "Their birth date"}</label><DateFields id="pdate" value={date} onChange={setDate} /></div>
          <div style={{ maxWidth: 220 }}><label style={lbl} htmlFor="ptime">{kind === "business" ? "Time (12:00 if unknown)" : "Birth time"}</label>
            <input id="ptime" type="time" style={field} value={time} onChange={e => setTime(e.target.value)} /></div>
          <div><label style={lbl} htmlFor="place">{kind === "business" ? "Where it was founded" : "Birth place"}</label><PlacePicker value={place} onPick={setPlace} /></div>
          {kind === "person" && <div style={{ maxWidth: 320 }}><label style={lbl} htmlFor="prole">Classical roles (optional)</label>
            <select id="prole" style={field} value={role} onChange={e => setRole(e.target.value)}>
              <option value="">Not specified (both directions averaged)</option><option value="bride">I'm the bride</option><option value="groom">I'm the groom</option>
            </select>
            <p style={{ fontSize: 11, color: T.dim, margin: "6px 0 0", lineHeight: 1.5 }}>Three of the eight kootas were written for a bride and groom. Leave this unset for any other pairing.</p></div>}
          <div><button type="submit" disabled={busy} style={primary}>{busy ? "calculating…" : "compare ✦"}</button></div>
        </form>}
        {(lunation || kind === "date") && <form onSubmit={e => { e.preventDefault(); run(); }} style={{ display: "grid", gap: 12, marginTop: 14 }}>
          <div><label style={lbl} htmlFor="mdate">{lunation ? "From this date" : "Date"}</label><DateFields id="mdate" value={mdate} onChange={setMdate} futureYears={30} /></div>
          {kind === "date" && <div style={{ maxWidth: 220 }}><label style={lbl} htmlFor="mtime">Time</label>
            <input id="mtime" type="time" style={field} value={mtime} onChange={e => setMtime(e.target.value)} /></div>}
          {lunation && <p style={{ fontSize: 11.5, color: T.dim, margin: "-4px 0 0" }}>Shows the first {kind === "new_moon" ? "New" : "Full"} Moon on or after this date, in your birth place's time.</p>}
          <div><button type="submit" disabled={busy} style={primary}>{busy ? "calculating…" : lunation ? "find it ✦" : "read the day ✦"}</button></div>
        </form>}
        {kind === "year" && <form onSubmit={e => { e.preventDefault(); run(); }} style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap", marginTop: 14 }}>
          <div><label style={lbl} htmlFor="pyear">Year</label>
            <select id="pyear" style={{ ...field, width: 130 }} value={year} onChange={e => setYear(e.target.value)}>
              {Array.from({ length: 12 }, (_, i) => new Date().getFullYear() - 1 + i).filter(y => y >= born).map(y => <option key={y} value={y}>{y}</option>)}
            </select></div>
          <button type="submit" disabled={busy} style={primary}>{busy ? "calculating…" : "see the year ✦"}</button>
        </form>}
        {busy && lunation && <p role="status" style={{ fontSize: 13, color: T.dim, margin: "12px 0 0" }}>finding the {kind === "new_moon" ? "New" : "Full"} Moon…</p>}
        {error && <p role="alert" style={{ fontSize: 13, color: T.pink, margin: "12px 0 0" }}>{error}</p>}
        {out && <Result out={out} onRead={readIt} text={text} reading={reading} readError={readError} onAsk={onAsk} chart={chart} pairing={sent} />}
      </>}
    </section>
  );
}
