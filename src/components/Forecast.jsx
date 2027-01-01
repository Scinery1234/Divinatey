import { useState, useEffect, useRef } from "react";
import { T, SCRIPT } from "../theme.js";
import { PREVIEW } from "../preview.js";
import { useYearsOn } from "./Billing.jsx";
import { MONTH_SYSTEMS, VOICES, THEME_LABELS, AREAS, themeStrip, areaMonths } from "../../shared/forecast/systems.js";

// The forecast: a page for the year, with its months underneath. The same for
// everyone, no birth details. What the sky is doing is calculated
// (<year>.facts.json); the words are written ahead of time (<year>.text.json).
// See scripts/forecast. Unlisted while it's being tested.
const FILES = import.meta.glob("../../shared/forecast/*.json", { import: "default" });
const file = (year, kind) => FILES[`../../shared/forecast/${year}.${kind}.json`];
export const YEARS = [...new Set(Object.keys(FILES).map(f => f.match(/(\d{4})\.\w+\.json$/)[1]))].filter(y => file(y, "facts") && file(y, "text")).sort();
export const pad = n => String(n).padStart(2, "0");
const MONTHS = YEARS.flatMap(y => Array.from({ length: 12 }, (_, i) => y + "-" + pad(i + 1)));

const nameOf = (key, opts) => new Date(+key.slice(0, 4), +key.slice(5) - 1, 1).toLocaleDateString("en-AU", opts);
const monthName = key => nameOf(key, { month: "long", year: "numeric" });
export const justMonth = key => nameOf(key, { month: "long" });
const keyOf = d => d.getFullYear() + "-" + pad(d.getMonth() + 1);
const pathOf = key => "forecast/" + key.replace("-", "/");
// /forecast, /forecast/2027 or /forecast/2027/03 → {year, month}. With no year:
// this one, or the coming one from December, or the nearest we have.
const parsePath = path => {
  const [, year, month] = path.split("/");
  if (year) return { year, month: month ? year + "-" + month : null };
  const now = new Date(), want = String(now.getFullYear() + (now.getMonth() === 11 ? 1 : 0));
  return { year: want < YEARS[0] ? YEARS[0] : YEARS.includes(want) ? want : YEARS[YEARS.length - 1], month: null };
};
// Festivals are calendar days; everything else is an instant, shown on the visitor's own date.
const localDate = e => e.day ? new Date(+e.day.slice(0, 4), +e.day.slice(5, 7) - 1, +e.day.slice(8)) : new Date(e.at);
export const system = id => MONTH_SYSTEMS.find(s => s.id === id);
const list = a => a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1];

export const card = { background: T.surface, border: "1px solid " + T.border, borderRadius: 16, padding: "18px 18px 16px", margin: "14px 0 0" };
export const h2 = { fontSize: 11, fontWeight: 700, letterSpacing: 2, textTransform: "uppercase", color: T.purple, margin: "0 0 12px" };
export const body = { fontSize: 15, lineHeight: 1.75, color: T.text, margin: 0 };
export const small = { fontSize: 12.5, lineHeight: 1.6, color: T.muted, margin: 0 };
const navBtn = { width: 44, height: 44, flexShrink: 0, borderRadius: 999, border: "1px solid " + T.border, background: T.surface, color: T.purple, fontSize: 18, cursor: "pointer" };

function MonthPicker({ month, onPick }) {
  const i = MONTHS.indexOf(month), prev = MONTHS[i - 1], next = MONTHS[i + 1];
  return (
    <nav aria-label="Choose a month" style={{ display: "flex", gap: 10, alignItems: "center", justifyContent: "center" }}>
      <button onClick={() => onPick(prev)} disabled={!prev} aria-label={prev ? "Previous month, " + monthName(prev) : "No earlier month"} style={{ ...navBtn, opacity: prev ? 1 : 0.35 }}>←</button>
      <select aria-label="Month" value={month} onChange={e => onPick(e.target.value)}
        style={{ fontSize: 16, fontWeight: 600, color: T.text, background: T.surface, border: "1px solid " + T.border, borderRadius: 999, padding: "0 14px", height: 44, minWidth: 0, flex: "0 1 220px" }}>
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
export function Agreement({ facts }) {
  const why = (id, theme) => facts.systems[id].themes.find(t => t.theme === theme).why.join(", ");
  const names = side => list(side.systems.map(id => system(id).short));
  return (
    <section aria-labelledby="m-agree" style={card}>
      <h2 id="m-agree" style={h2}>Where the systems agree</h2>
      {!facts.shared.length && <p style={body}>No theme is held by two or more voices, so this is a mixed year: each system points somewhere different.</p>}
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

function DateRows({ rows }) {
  return (
    <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>
      {rows.map((e, i) => (
        <li key={(e.at || e.day) + e.title + i} style={{ display: "flex", gap: 14, padding: "9px 0", borderTop: i ? "1px solid " + T.border : "none" }}>
          <span style={{ width: 52, flexShrink: 0, fontSize: 13, lineHeight: 1.45, color: T.muted, fontWeight: 600 }}>
            {e.date.toLocaleDateString("en-AU", e.about ? { month: "short" } : { day: "numeric", month: "short" })}
            <span style={{ display: "block", fontWeight: 400 }}>{e.about ? "about" : e.date.toLocaleDateString("en-AU", { weekday: "short" })}</span>
          </span>
          <span style={{ minWidth: 0 }}>
            <span style={{ display: "block", fontSize: 14.5, lineHeight: 1.45, color: T.text, fontWeight: e.big ? 700 : 500 }}>{e.title}</span>
            <span style={{ ...small, display: "block" }}>{e.sub}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
function ZoneNote({ festivals = true }) {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return <p style={{ ...small, marginTop: 10 }}>Dates are in your time zone{zone ? " (" + zone.replace(/_/g, " ") + ")" : ""}.{festivals && " Lunar festivals use the Chinese calendar date."}</p>;
}
const sources = e => e.notes.map(n => system(n.system).short + (n.text && n.text !== "exact" ? ": " + n.text : "")).join(" · ");

function KeyDates({ events, month }) {
  const rows = events.map(e => ({ ...e, date: localDate(e), sub: sources(e) })).filter(e => keyOf(e.date) === month).sort((a, b) => a.date - b.date);
  return (
    <section aria-labelledby="m-dates" style={card}>
      <h2 id="m-dates" style={h2}>Key dates</h2>
      <DateRows rows={rows}/>
      <ZoneNote/>
    </section>
  );
}

export function SystemSection({ s, facts, text, quiet = "Quiet month" }) {
  const starts = (facts.starts || []).map(x => localDate(x).toLocaleDateString("en-AU", { day: "numeric", month: "long" }) + " (" + x.note + ")");
  return (
    <section aria-labelledby={"m-" + s.id} style={card}>
      <h2 id={"m-" + s.id} style={{ fontSize: 18, fontWeight: 700, color: T.text, margin: "0 0 6px" }}>{s.label}</h2>
      <p style={{ ...small, color: T.purple, fontWeight: 600, marginBottom: 8 }}>{facts.themes.length ? facts.themes.map(t => THEME_LABELS[t.theme]).join(" · ") : quiet}</p>
      <p style={body}>{text}</p>
      {starts.length > 0 && <p style={{ ...small, marginTop: 10 }}><b style={{ fontWeight: 650 }}>Its year starts:</b> {list(starts)}.</p>}
      {facts.facts.length > 0 && <details style={{ marginTop: 12 }}>
        <summary style={{ fontSize: 13, color: T.purple, fontWeight: 600, cursor: "pointer", padding: "4px 0" }}>What this is based on</summary>
        <ul style={{ ...small, paddingLeft: 18, marginTop: 6, display: "grid", gap: 4 }}>{facts.facts.map(f => <li key={f}>{f}</li>)}</ul>
      </details>}
    </section>
  );
}

// ─── The year ───────────────────────────────────────────────────────────────
// One hue, light to dark, for 0 to 5 voices.
const STEPS = ["#f3eefc", "#bb9cf5", "#9b6ff0", "#7c3aed", "#5b21b6", "#3b1080"];
const cellText = (n, theme, key) => justMonth(key) + ", " + THEME_LABELS[theme] + ": " + (n ? n + " of " + VOICES.length + " voices" : "no voices");

export function Strip({ strip, year, onOpen }) {
  const [at, setAt] = useState(null);                         // {theme, i}
  const keys = Array.from({ length: 12 }, (_, i) => year + "-" + pad(i + 1));
  const on = (theme, i) => at && at.theme === theme && at.i === i;
  return (
    <section aria-labelledby="y-strip" style={card}>
      <h2 id="y-strip" style={h2}>When each theme peaks</h2>
      <table style={{ width: "100%", borderCollapse: "separate", borderSpacing: 2, tableLayout: "fixed" }} onMouseLeave={() => setAt(null)}>
        <caption className="sr-only">How many of the five voices point to each theme, month by month</caption>
        <colgroup><col style={{ width: "33%" }}/>{keys.map(k => <col key={k}/>)}</colgroup>
        <thead><tr><th scope="col" style={{ textAlign: "left" }}><span className="sr-only">Theme</span></th>
          {keys.map(k => <th key={k} scope="col" style={{ fontSize: 11.5, fontWeight: 600, color: T.muted, padding: 0 }}><span aria-hidden="true">{justMonth(k)[0]}</span><span className="sr-only">{justMonth(k)}</span></th>)}</tr></thead>
        <tbody>
          {Object.entries(strip).map(([theme, row]) => (
            <tr key={theme}>
              <th scope="row" style={{ textAlign: "left", fontSize: "clamp(11.5px, 3.6vw, 12.5px)", lineHeight: 1.25, fontWeight: 500, color: T.text, paddingRight: 6 }}>{THEME_LABELS[theme]}</th>
              {row.map((n, i) => (
                <td key={i} onMouseEnter={() => setAt({ theme, i })} onClick={() => setAt({ theme, i })}
                  style={{ height: 30, padding: 0, borderRadius: 4, background: STEPS[n], cursor: "pointer", outline: on(theme, i) ? "2px solid " + T.text : "none", outlineOffset: -1 }}><span className="sr-only">{n}</span></td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px 16px", marginTop: 10, minHeight: 32 }}>
        <span style={{ ...small, display: "inline-flex", alignItems: "center", gap: 6 }}>
          0 {STEPS.map((c, i) => <span key={c} aria-hidden="true" style={{ width: 16, height: 12, borderRadius: 3, background: c, marginLeft: i ? -3 : 0 }}/>)} {VOICES.length} voices
        </span>
        <span style={small}>{at
          ? <>{cellText(strip[at.theme][at.i], at.theme, keys[at.i])}. {onOpen && <button className="link-btn" onClick={() => onOpen(keys[at.i])} style={{ color: T.purple, fontWeight: 650, fontSize: 12.5 }}>Open {justMonth(keys[at.i])}</button>}</>
          : "Tap a square to see the count."}</span>
      </div>
    </section>
  );
}

export const ChapterWords = ({ from, to, words }) => <>
  <p style={{ ...small, color: T.purple, fontWeight: 600 }}>{justMonth(from)} to {justMonth(to)}</p>
  <h3 style={{ fontSize: 18, fontWeight: 700, color: T.text, margin: "2px 0 6px" }}>{words.title}</h3>
  <p style={body}>{words.text}</p>
</>;

function Chapters({ facts, text, onOpen }) {
  const y = facts.year, now = keyOf(new Date());
  return (
    <section aria-labelledby="y-chapters" style={{ marginTop: 28 }}>
      <h2 id="y-chapters" style={{ ...h2, margin: "0 0 0 4px" }}>The year in {facts.annual.chapters.length === 4 ? "four" : facts.annual.chapters.length} chapters</h2>
      {facts.annual.chapters.map((c, i) => {
        const keys = Array.from({ length: c.to - c.from + 1 }, (_, k) => y + "-" + pad(c.from + k)), words = text.year.chapters[i];
        return (
          <div key={c.from} style={card}>
            <ChapterWords from={keys[0]} to={keys[keys.length - 1]} words={words}/>
            <ul style={{ listStyle: "none", margin: "12px 0 0", padding: 0 }}>
              {keys.map(k => (
                <li key={k} style={{ borderTop: "1px solid " + T.border }}>
                  <button className="link-btn" onClick={() => onOpen(k)} style={{ display: "flex", width: "100%", minHeight: 46, alignItems: "center", gap: 12, textAlign: "left", fontSize: 14.5, color: T.text }}>
                    <span style={{ width: 84, flexShrink: 0, fontWeight: 650 }}>{justMonth(k)}{k === now && <span style={{ display: "block", fontSize: 11.5, fontWeight: 600, color: T.purple }}>this month</span>}</span>
                    <span style={{ flex: 1, minWidth: 0, lineHeight: 1.4, color: T.muted }}>{text[k].title}</span>
                    <span aria-hidden="true" style={{ color: T.purple, fontSize: 16 }}>→</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </section>
  );
}

// lines: what each one brings, in the same order.
export function TurningPoints({ turning, lines, festivals, children }) {
  const rows = turning.map((e, i) => ({ ...e, date: localDate(e), sub: lines[i] }));
  return (
    <section aria-labelledby="y-turning" style={card}>
      <h2 id="y-turning" style={h2}>Turning points</h2>
      <DateRows rows={rows}/>
      {children}
      <ZoneNote festivals={festivals}/>
    </section>
  );
}

const chip = { fontSize: 13, fontWeight: 600, color: T.purple, background: T.bg, border: "1px solid " + T.border, borderRadius: 999, padding: "6px 14px" };
export function Areas({ strip, year, text, onOpen }) {
  return (
    <section aria-labelledby="y-areas" style={card}>
      <h2 id="y-areas" style={h2}>Areas of life</h2>
      <div style={{ display: "grid", gap: 20 }}>
        {AREAS.map(a => (
          <div key={a.id}>
            <h3 style={{ fontSize: 16.5, fontWeight: 700, color: T.text, margin: "0 0 4px" }}>{a.label}</h3>
            <p style={body}>{text.areas[a.id]}</p>
            {areaMonths(strip, a).length > 0 && <p style={{ ...small, marginTop: 8, display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>Strongest:
              {areaMonths(strip, a).map(m => { const k = year + "-" + pad(m); return onOpen
                ? <button key={k} onClick={() => onOpen(k)} style={{ ...chip, cursor: "pointer" }}>{justMonth(k)}</button>
                : <span key={k} style={chip}>{justMonth(k)}</span>; })}
            </p>}
          </div>
        ))}
      </div>
    </section>
  );
}

function YearView({ year, facts, text, onOpen }) {
  const strip = themeStrip(facts.months), t = text.year;
  return <>
    <Hero title={year} line={t.title} big/>
    <Summary text={t}/>
    <Agreement facts={facts.annual}/>
    <Strip key={year} strip={strip} year={year} onOpen={onOpen}/>
    <Chapters facts={facts} text={text} onOpen={onOpen}/>
    <TurningPoints turning={facts.annual.turning} lines={t.turning}/>
    <Areas strip={strip} year={year} text={t} onOpen={onOpen}/>
    <section aria-labelledby="y-shift" style={card}>
      <h2 id="y-shift" style={h2}>From {facts.annual.before.year} to {year}</h2>
      <p style={body}>{t.shift}</p>
    </section>
    <h2 style={{ ...h2, margin: "28px 0 0 4px" }}>What each system says about {year}</h2>
    {MONTH_SYSTEMS.map(s => <SystemSection key={year + s.id} s={s} facts={facts.annual.systems[s.id]} text={t.systems[s.id]}/>)}
  </>;
}

function MonthView({ month, facts, text }) {
  const f = facts.months[month], t = text[month];
  return <>
    <Hero title={monthName(month)} line={t.title}/>
    <Summary text={t}/>
    <Agreement facts={f}/>
    <KeyDates events={facts.events} month={month}/>
    {MONTH_SYSTEMS.map(s => <SystemSection key={month + s.id} s={s} facts={f.systems[s.id]} text={t.systems[s.id]}/>)}
  </>;
}

export const Hero = ({ title, line, big }) => (
  <header style={{ textAlign: "center", padding: "22px 8px 4px" }}>
    <h1 style={{ fontSize: big ? 60 : 40, lineHeight: 1.15, fontWeight: 400, color: T.text, margin: 0, fontFamily: SCRIPT }}>{title}</h1>
    <p style={{ fontSize: 17, lineHeight: 1.4, color: T.purple, fontWeight: 600, margin: "8px 0 0" }}>{line}</p>
  </header>
);
export const Summary = ({ text }) => (
  <section aria-label="Summary" style={{ ...card, padding: 20 }}>
    {text.summary.split("\n\n").map((p, i) => <p key={i} style={{ ...body, fontSize: 16.5, marginTop: i ? 12 : 0 }}>{p}</p>)}
    <p style={{ ...body, fontSize: 15, marginTop: 14, padding: "12px 14px", borderRadius: 12, background: T.bg }}><b style={{ color: T.purple }}>Try this:</b> {text.try}</p>
  </section>
);

function YearPicker({ year, current, onPick }) {
  return (
    <nav aria-label="Choose a year" style={{ display: "flex", gap: 8, justifyContent: "center", marginBottom: 12 }}>
      {YEARS.map(y => {
        const on = y === year;
        return <button key={y} onClick={() => onPick(y)} aria-current={on && current ? "page" : undefined}
          style={{ fontSize: 14.5, fontWeight: 700, minHeight: 42, padding: "0 20px", borderRadius: 999, cursor: "pointer", border: "1px solid " + (on ? T.purple : T.border), background: on && current ? T.purple : T.surface, color: on && current ? "#fff" : T.purple }}>{on && !current ? "← " + y + " overview" : y}</button>;
      })}
    </nav>
  );
}

export default function Forecast({ path, onNav }) {
  const { year, month } = parsePath(path), known = YEARS.includes(year) && (!month || MONTHS.includes(month));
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
    document.title = (!known ? "Forecast" : month ? monthName(month) : year + " forecast") + " · Divinaity";
    if (!first.current && top.current) top.current.scrollIntoView({ block: "start" });
    first.current = false;
  }, [year, month, known]);
  // Leaving the page puts the site's own title back.
  useEffect(() => () => { document.title = "Divinaity — I Ching + Tarot"; }, []);

  const yearsOn = useYearsOn();
  const got = data[year], ready = got && (month ? got.text[month] : got.text.year);
  const open = key => onNav(pathOf(key));
  return (
    <div ref={top} style={{ paddingTop: 6 }}>
      <YearPicker year={year} current={known && !month} onPick={y => onNav("forecast/" + y)}/>
      {(PREVIEW || yearsOn) && <p style={{ textAlign: "center", margin: "0 0 12px" }}><button className="link-btn" onClick={() => onNav("forecast/you" + (known ? "/" + year : ""))} style={{ color: T.purple, fontWeight: 650, fontSize: 14 }}>Read your own {known ? year : "year"} →</button></p>}
      {known && month && <MonthPicker month={month} onPick={open}/>}
      {!known || (got && !ready) ? (
        <div style={{ ...card, textAlign: "center", padding: 32 }}>
          <h1 style={{ fontSize: 20, color: T.text, margin: "0 0 8px" }}>No forecast for that time yet</h1>
          <p style={body}>Forecasts run from {monthName(MONTHS[0])} to {monthName(MONTHS[MONTHS.length - 1])}. Pick a year above.</p>
        </div>
      ) : failed === year ? (
        <p role="alert" style={{ ...body, textAlign: "center", padding: 40 }}>This forecast couldn't load. Please refresh and try again.</p>
      ) : !got ? (
        <p role="status" style={{ ...body, textAlign: "center", padding: 40, color: T.muted }}>Loading…</p>
      ) : <>
        {month ? <MonthView month={month} facts={got.facts} text={got.text}/> : <YearView year={year} facts={got.facts} text={got.text} onOpen={open}/>}
        <section aria-label="About this page" style={{ ...small, padding: "18px 6px 0", display: "grid", gap: 8 }}>
          <p style={{ margin: 0 }}>This forecast is the same for everyone and doesn't use your birth details. The positions and dates are calculated, and the agreement is counted from them. The words were written by AI.</p>
          <p style={{ margin: 0 }}>Western and Vedic astrology start the zodiac from different points, so the same planet can sit in different signs. Chinese season names follow the northern hemisphere.</p>
        </section>
      </>}
    </div>
  );
}
