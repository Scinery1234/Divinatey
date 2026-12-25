import { useState, useEffect, useRef } from "react";
import { T, SCRIPT } from "../theme.js";
import { MONTH_SYSTEMS, VOICES, THEME_LABELS } from "../../shared/months/systems.js";

// The monthly forecast: the same for everyone, no birth details. What the sky is
// doing is calculated (<year>.facts.json); the words are written ahead of time
// (<year>.text.json). See scripts/months. Unlisted while it's being tested.
const FILES = import.meta.glob("../../shared/months/*.json", { import: "default" });
const file = (year, kind) => FILES[`../../shared/months/${year}.${kind}.json`];
const YEARS = [...new Set(Object.keys(FILES).map(f => f.match(/(\d{4})\.\w+\.json$/)[1]))].filter(y => file(y, "facts") && file(y, "text")).sort();
const MONTHS = YEARS.flatMap(y => Array.from({ length: 12 }, (_, i) => y + "-" + String(i + 1).padStart(2, "0")));

const monthName = key => new Date(+key.slice(0, 4), +key.slice(5) - 1, 1).toLocaleDateString("en-AU", { month: "long", year: "numeric" });
const keyOf = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
// The month in the address; with none, this month, or the nearest one we have.
const monthFromPath = path => {
  const want = path.split("/")[1];
  if (want) return want;
  const now = keyOf(new Date());
  return now < MONTHS[0] ? MONTHS[0] : now > MONTHS[MONTHS.length - 1] ? MONTHS[MONTHS.length - 1] : now;
};
// Festivals are calendar days; everything else is an instant, shown on the visitor's own date.
const localDate = e => e.day ? new Date(+e.day.slice(0, 4), +e.day.slice(5, 7) - 1, +e.day.slice(8)) : new Date(e.at);
const system = id => MONTH_SYSTEMS.find(s => s.id === id);
const list = a => a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1];

const card = { background: T.surface, border: "1px solid " + T.border, borderRadius: 16, padding: "18px 18px 16px", margin: "14px 0 0" };
const h2 = { fontSize: 11, fontWeight: 700, letterSpacing: 2, textTransform: "uppercase", color: T.purple, margin: "0 0 12px" };
const body = { fontSize: 15, lineHeight: 1.75, color: T.text, margin: 0 };
const small = { fontSize: 12.5, lineHeight: 1.6, color: T.muted, margin: 0 };
const navBtn = { width: 44, height: 44, flexShrink: 0, borderRadius: 999, border: "1px solid " + T.border, background: T.surface, color: T.purple, fontSize: 18, cursor: "pointer" };

function MonthPicker({ month, onPick }) {
  const i = MONTHS.indexOf(month), prev = MONTHS[i - 1], next = i < 0 ? null : MONTHS[i + 1];
  return (
    <nav aria-label="Choose a month" style={{ display: "flex", gap: 10, alignItems: "center", justifyContent: "center" }}>
      <button onClick={() => onPick(prev)} disabled={!prev} aria-label={prev ? "Previous month, " + monthName(prev) : "No earlier month"} style={{ ...navBtn, opacity: prev ? 1 : 0.35 }}>←</button>
      <select aria-label="Month" value={i < 0 ? "" : month} onChange={e => onPick(e.target.value)}
        style={{ fontSize: 16, fontWeight: 600, color: T.text, background: T.surface, border: "1px solid " + T.border, borderRadius: 999, padding: "0 14px", height: 44, minWidth: 0, flex: "0 1 220px" }}>
        {i < 0 && <option value="" disabled>Choose a month</option>}
        {YEARS.map(y => <optgroup key={y} label={y}>{MONTHS.filter(k => k.startsWith(y)).map(k => <option key={k} value={k}>{monthName(k)}</option>)}</optgroup>)}
      </select>
      <button onClick={() => onPick(next)} disabled={!next} aria-label={next ? "Next month, " + monthName(next) : "No later month"} style={{ ...navBtn, opacity: next ? 1 : 0.35 }}>→</button>
    </nav>
  );
}

function Voices({ n }) {
  return (
    <span style={{ display: "inline-flex", gap: 8, alignItems: "center", whiteSpace: "nowrap", fontSize: 12.5, color: T.muted }}>
      <span aria-hidden="true" style={{ display: "inline-flex", gap: 3 }}>
        {VOICES.map((v, i) => <span key={v} style={{ width: 9, height: 9, borderRadius: 9, background: i < n ? T.purple : "transparent", border: "1.5px solid " + (i < n ? T.purple : T.dim) }}/>)}
      </span>
      {n} of {VOICES.length} voices
    </span>
  );
}

// Counted from the facts, never taken from the written text.
function Agreement({ facts }) {
  const why = (id, theme) => facts.systems[id].themes.find(t => t.theme === theme).why.join(", ");
  const names = side => list(side.systems.map(id => system(id).short));
  return (
    <section aria-labelledby="m-agree" style={card}>
      <h2 id="m-agree" style={h2}>Where the systems agree</h2>
      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 14 }}>
        {facts.shared.map(s => (
          <li key={s.theme}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: "2px 12px", flexWrap: "wrap", alignItems: "baseline" }}>
              <h3 style={{ fontSize: 15.5, fontWeight: 700, color: T.text, margin: 0, flex: "1 1 230px" }}>{THEME_LABELS[s.theme]}</h3>
              <Voices n={s.voices}/>
            </div>
            <ul style={{ ...small, listStyle: "none", padding: 0, marginTop: 3 }}>
              {s.systems.map(id => <li key={id}><b style={{ fontWeight: 650 }}>{system(id).short}:</b> {why(id, s.theme)}</li>)}
            </ul>
          </li>
        ))}
      </ul>
      {facts.pull && (
        <div style={{ borderTop: "1px solid " + T.border, marginTop: 16, paddingTop: 14 }}>
          <h2 style={h2}>Where they pull apart</h2>
          <p style={{ ...body, fontSize: 14.5, lineHeight: 1.65 }}>
            <b>{THEME_LABELS[facts.pull[0].theme]}</b> ({names(facts.pull[0])}) against <b>{THEME_LABELS[facts.pull[1].theme].toLowerCase()}</b> ({names(facts.pull[1])}).
          </p>
        </div>
      )}
      <p style={{ ...small, marginTop: 14 }}>Human Design and Gene Keys read the same 64 gates, so together they count as one voice: six systems, five voices.</p>
    </section>
  );
}

function KeyDates({ events, month }) {
  const rows = events.map(e => ({ ...e, date: localDate(e) })).filter(e => keyOf(e.date) === month).sort((a, b) => a.date - b.date);
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return (
    <section aria-labelledby="m-dates" style={card}>
      <h2 id="m-dates" style={h2}>Key dates</h2>
      <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>
        {rows.map((e, i) => (
          <li key={(e.at || e.day) + e.title} style={{ display: "flex", gap: 14, padding: "9px 0", borderTop: i ? "1px solid " + T.border : "none" }}>
            <span style={{ width: 52, flexShrink: 0, fontSize: 13, lineHeight: 1.45, color: T.muted, fontWeight: 600 }}>
              {e.date.toLocaleDateString("en-AU", { day: "numeric", month: "short" })}
              <span style={{ display: "block", fontWeight: 400 }}>{e.date.toLocaleDateString("en-AU", { weekday: "short" })}</span>
            </span>
            <span style={{ minWidth: 0 }}>
              <span style={{ display: "block", fontSize: 14.5, lineHeight: 1.45, color: T.text, fontWeight: e.big ? 700 : 500 }}>{e.title}</span>
              <span style={{ ...small, display: "block" }}>{e.notes.map(n => system(n.system).short + (n.text && n.text !== "exact" ? ": " + n.text : "")).join(" · ")}</span>
            </span>
          </li>
        ))}
      </ol>
      <p style={{ ...small, marginTop: 10 }}>Dates are in your time zone{zone ? " (" + zone.replace(/_/g, " ") + ")" : ""}. Lunar festivals use the Chinese calendar date.</p>
    </section>
  );
}

function SystemSection({ s, facts, text }) {
  return (
    <section aria-labelledby={"m-" + s.id} style={card}>
      <h2 id={"m-" + s.id} style={{ fontSize: 18, fontWeight: 700, color: T.text, margin: "0 0 6px" }}>{s.label}</h2>
      <p style={{ ...small, color: T.purple, fontWeight: 600, marginBottom: 8 }}>{facts.themes.length ? facts.themes.map(t => THEME_LABELS[t.theme]).join(" · ") : "Quiet month"}</p>
      <p style={body}>{text}</p>
      <details style={{ marginTop: 12 }}>
        <summary style={{ fontSize: 13, color: T.purple, fontWeight: 600, cursor: "pointer", padding: "4px 0" }}>What this is based on</summary>
        <ul style={{ ...small, paddingLeft: 18, marginTop: 6, display: "grid", gap: 4 }}>{facts.facts.map(f => <li key={f}>{f}</li>)}</ul>
      </details>
    </section>
  );
}

export default function Monthly({ path, onNav }) {
  const month = monthFromPath(path), year = month.slice(0, 4), known = MONTHS.includes(month);
  const [data, setData] = useState({});          // {[year]: {facts, text}}
  const [failed, setFailed] = useState(null);
  const top = useRef(null), first = useRef(true);

  useEffect(() => {
    if (!known || data[year]) return;
    let live = true;
    setFailed(null);
    Promise.all([file(year, "facts")(), file(year, "text")()])
      .then(([facts, text]) => { if (live) setData(d => ({ ...d, [year]: { facts, text } })); })
      .catch(() => { if (live) setFailed(year); });
    return () => { live = false; };
  }, [year, known, data]);
  useEffect(() => {
    document.title = (known ? monthName(month) : "Monthly forecast") + " · Divinatey";
    if (!first.current && top.current) top.current.scrollIntoView({ block: "start" });
    first.current = false;
  }, [month, known]);
  // Leaving the page puts the site's own title back.
  useEffect(() => () => { document.title = "Divinatey — I Ching + Tarot"; }, []);

  const got = data[year], facts = got && got.facts.months[month], text = got && got.text[month];
  return (
    <div ref={top} style={{ paddingTop: 6 }}>
      <MonthPicker month={month} onPick={k => onNav("monthly/" + k)}/>
      {!known || (got && !(facts && text)) ? (
        <div style={{ ...card, textAlign: "center", padding: 32 }}>
          <h1 style={{ fontSize: 20, color: T.text, margin: "0 0 8px" }}>No forecast for that month yet</h1>
          <p style={body}>Forecasts run from {monthName(MONTHS[0])} to {monthName(MONTHS[MONTHS.length - 1])}. Pick a month above.</p>
        </div>
      ) : failed === year ? (
        <p role="alert" style={{ ...body, textAlign: "center", padding: 40 }}>This month couldn't load. Please refresh and try again.</p>
      ) : !got ? (
        <p role="status" style={{ ...body, textAlign: "center", padding: 40, color: T.muted }}>Loading…</p>
      ) : <>
        <header style={{ textAlign: "center", padding: "22px 8px 4px" }}>
          <h1 style={{ fontSize: 40, lineHeight: 1.15, fontWeight: 400, color: T.text, margin: 0, fontFamily: SCRIPT }}>{monthName(month)}</h1>
          <p style={{ fontSize: 17, lineHeight: 1.4, color: T.purple, fontWeight: 600, margin: "8px 0 0" }}>{text.title}</p>
        </header>
        <section aria-label="Summary" style={{ ...card, padding: 20 }}>
          <p style={{ ...body, fontSize: 16.5 }}>{text.summary}</p>
          <p style={{ ...body, fontSize: 15, marginTop: 14, padding: "12px 14px", borderRadius: 12, background: T.bg }}><b style={{ color: T.purple }}>Try this:</b> {text.try}</p>
        </section>
        <Agreement facts={facts}/>
        <KeyDates events={got.facts.events} month={month}/>
        {MONTH_SYSTEMS.map(s => <SystemSection key={month + s.id} s={s} facts={facts.systems[s.id]} text={text.systems[s.id]}/>)}
        <section aria-label="About this page" style={{ ...small, padding: "18px 6px 0", display: "grid", gap: 8 }}>
          <p style={{ margin: 0 }}>This forecast is the same for everyone and doesn't use your birth details. The positions and dates are calculated, and the agreement is counted from them. The words were written by AI.</p>
          <p style={{ margin: 0 }}>Western and Vedic astrology start the zodiac from different points, so the same planet can sit in different signs. Chinese season names follow the northern hemisphere.</p>
        </section>
      </>}
    </div>
  );
}
