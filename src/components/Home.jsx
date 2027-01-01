import { T, SCRIPT, GRAD } from "../theme.js";
import { CHART_SYSTEMS } from "./ChartScreen.jsx";
import { PricingCards, useChoose, useYearsOn } from "./Billing.jsx";
import { FooterLinks, ContactLink } from "./common.jsx";
import { PREVIEW } from "../preview.js";
import { YEAR_PRICE, defaultYear } from "../forecast-years.js";

const primary = { background: GRAD, border: "none", borderRadius: 999, color: "#fff", fontWeight: 700, cursor: "pointer", letterSpacing: 0.5 };
const serif = "Georgia,'Times New Roman',serif";
const eyebrow = { fontSize: 10, letterSpacing: 2.5, textTransform: "uppercase", color: T.purple, fontWeight: 700, margin: "0 0 10px" };
const h2 = { fontFamily: serif, fontWeight: 400, fontSize: "clamp(24px,4.2vw,32px)", color: T.text, margin: "0 0 10px", lineHeight: 1.25, textWrap: "balance" };
const body = { fontSize: 15, color: T.muted, lineHeight: 1.75, margin: 0, maxWidth: 620 };
const card = { background: T.surface, border: "1px solid " + T.border, borderRadius: 18, padding: 22 };
const section = { maxWidth: 980, margin: "0 auto", padding: "56px max(18px, env(safe-area-inset-left, 0px)) 0" };

const SYSTEM_BLURB = {
  "gene-keys": ["Gene Keys", "Your Activation, Venus and Pearl sequences: the shadows you meet, the gifts they open into."],
  "human-design": ["Human Design", "Your bodygraph: type, strategy, inner authority, defined centres and channels."],
  "natal": ["Natal astrology", "The Western chart of your birth moment: planets, houses, aspects and patterns."],
  "vedic": ["Vedic astrology", "Jyotish in the sidereal zodiac: your Lagna, nakshatras and the dasha period you're in."],
  "numerology": ["Numerology", "Your life path and the numbers in your birth name, the long stretches of life, and the year you're in."],
};

const FAQ = [
  ["Does it predict the future?", "No. Divinaity is a tool for reflection: a prompt to look at your situation from a new angle. Take every interpretation with a grain of salt."],
  ["Do I need an account?", "Not for the free readings or charts. An account is where a bundle's credits or Premium live, along with your saved charts and reading history."],
  ["What's the difference between free and paid readings?", "Free readings are written by a faster, lighter AI model. Paid readings and answers (a bundle or Premium) are written by our deepest model, which reads the cards and your question more closely."],
  ["How do credits work?", "A US$5 bundle gives you 20 credits. A reading uses 4 and a question to the oracle uses 1, so that's 5 readings, 20 questions, or any mix. A chart's AI reading counts as a reading, and its explanations are then open all month. Credits never expire."],
  ["What happens to my birth details?", "They're used to calculate your chart and then discarded, unless you save the chart to your account or, with a bundle or Premium, chat about it. See the safety page for the details."],
  ["Are there ads?", "No."],
  ["Can I cancel Premium?", "Any time, from Manage billing on your account page. You keep Premium until the end of the period you've paid for, and any credits you've bought stay."],
];

export function Home({ onDraw, onContinue, onChart, onAccount, onSignUp, auth, onPage, onCrisis }) {
  const signedIn = !!(auth && auth.session);
  const premium = PREVIEW || (auth && auth.me && auth.me.plan === "paid");
  const { busy, error: err, choose, billingOn } = useChoose(auth, onSignUp || onAccount);
  // Shown unless personal years are switched off, so nothing jumps while the page checks.
  const yearsOn = useYearsOn(), showYear = PREVIEW || yearsOn !== false, year = defaultYear();
  const openYear = () => onChart("forecast/you/" + year);

  return (
    <div style={{ background: "radial-gradient(1200px 520px at 50% -120px, #ece4ff 0%, " + T.bg + " 62%)" }}>
      {/* ── Hero ─────────────────────────────────────────────────────────── */}
      <header style={{ ...section, paddingTop: 72, textAlign: "center" }}>
        <h1 style={{ fontSize: "clamp(56px,11vw,88px)", fontWeight: 400, color: T.text, margin: "0 0 4px", lineHeight: 1.05, letterSpacing: 2, fontFamily: SCRIPT }}>Divinaity</h1>
        <p style={{ fontSize: 15, color: T.muted, margin: "0 0 18px", letterSpacing: 0.5 }}>what does the universe know?</p>
        <p style={{ ...body, margin: "0 auto 30px", maxWidth: 520, fontFamily: serif, fontSize: 16.5 }}>
          An I Ching hexagram and seven Tarot cards, drawn from this exact moment and read together.
          Then, if you like, bring in your birth charts to see what they add.
        </p>
        <p style={{ fontSize: 13, color: T.muted, margin: "0 0 18px", fontStyle: "italic", fontFamily: serif }}>Think of a question for the oracle, or write it down, then draw.</p>
        <button onClick={onDraw} style={{ ...primary, padding: "17px 46px", fontSize: 17 }}>draw my reading ✦</button>
        <p style={{ margin: "14px 0 0", fontSize: 11, color: T.dim, letterSpacing: 2, textTransform: "uppercase" }}>2 free readings a day · no account needed</p>
        {onContinue && <p style={{ margin: "18px 0 0" }}><button className="link-btn" onClick={onContinue} style={{ fontSize: 14, color: T.purple, fontWeight: 600 }}>or continue your last reading →</button></p>}
        {showYear && <p style={{ margin: "18px 0 0" }}><button className="link-btn" onClick={openYear} style={{ fontSize: 14, color: T.purple, fontWeight: 600 }}>or read your own {year} →</button></p>}
      </header>

      {/* ── Ways in ──────────────────────────────────────────────────────── */}
      <section style={section} aria-labelledby="ways">
        <p style={eyebrow}>{showYear ? "three ways in" : "two ways in"}</p>
        <h2 id="ways" style={h2}>{showYear ? "Ask the oracle, read your chart, or see your year" : "Ask the oracle, or read your chart"}</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(260px,1fr))", gap: 14, marginTop: 18 }}>
          <div style={card}>
            <div style={{ fontSize: 34, color: T.gold, lineHeight: 1, marginBottom: 10 }} aria-hidden="true">䷀ ✦</div>
            <h3 style={{ fontFamily: serif, fontWeight: 400, fontSize: 20, margin: "0 0 6px", color: T.text }}>I Ching + Tarot</h3>
            <p style={{ ...body, fontSize: 14 }}>A hexagram and a seven-card spread, cast independently from the moment you press draw and seeded with quantum noise. Each is interpreted, then woven together.</p>
            <button onClick={onDraw} style={{ ...primary, padding: "10px 22px", fontSize: 13, marginTop: 14 }}>draw ✦</button>
          </div>
          <div style={card}>
            <div style={{ fontSize: 30, color: T.purple, lineHeight: 1, marginBottom: 10, fontFamily: serif }} aria-hidden="true">☉ ☽ ✶</div>
            <h3 style={{ fontFamily: serif, fontWeight: 400, fontSize: 20, margin: "0 0 6px", color: T.text }}>Your birth charts</h3>
            <p style={{ ...body, fontSize: 14 }}>Enter your birth details once and open five charts: four calculated from your birth moment, with today's transits and a two-week forecast, plus numerology from your birth name and date.</p>
            <button onClick={() => onChart("natal")} style={{ ...primary, padding: "10px 22px", fontSize: 13, marginTop: 14 }}>open my chart ✦</button>
          </div>
          {showYear && <div style={card}>
            <div style={{ fontSize: 30, color: T.gold, lineHeight: 1, marginBottom: 10, fontFamily: serif }} aria-hidden="true">{year}</div>
            <h3 style={{ fontFamily: serif, fontWeight: 400, fontSize: 20, margin: "0 0 6px", color: T.text }}>Your own {year}</h3>
            <p style={{ ...body, fontSize: 14 }}>Your year, read from your birth details by six systems. Your main theme, a twelve-month chart and two turning points are free. The full year is {YEAR_PRICE}, paid once.</p>
            <button onClick={openYear} style={{ ...primary, padding: "10px 22px", fontSize: 13, marginTop: 14 }}>read my {year} ✦</button>
          </div>}
        </div>
      </section>

      {/* ── Five charts ──────────────────────────────────────────────────── */}
      <section style={section} aria-labelledby="charts">
        <p style={eyebrow}>one set of birth details, five lenses</p>
        <h2 id="charts" style={h2}>Five charts from the same few details</h2>
        <p style={body}>Switch between them freely: your details carry across, and each system speaks only its own language.</p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(210px,1fr))", gap: 12, marginTop: 18 }}>
          {CHART_SYSTEMS.map(s => (
            <button key={s.id} onClick={() => onChart(s.id)} style={{ ...card, textAlign: "left", cursor: "pointer", display: "grid", gap: 6, alignContent: "start", font: "inherit", padding: 18 }}>
              <span style={{ fontFamily: serif, fontSize: 18, color: T.text }}>{SYSTEM_BLURB[s.id][0]}</span>
              <span style={{ fontSize: 13, color: T.muted, lineHeight: 1.6 }}>{SYSTEM_BLURB[s.id][1]}</span>
              <span style={{ fontSize: 12, color: T.purple, fontWeight: 700, marginTop: 4 }}>open →</span>
            </button>
          ))}
        </div>
      </section>

      {/* ── Ask with your charts ─────────────────────────────────────────── */}
      <section style={section} aria-labelledby="together">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))", gap: 28, alignItems: "center" }}>
          <div>
            <p style={eyebrow}>bundle or premium</p>
            <h2 id="together" style={h2}>Bring your charts into the conversation</h2>
            <p style={body}>After a reading, chat with the oracle about what's on your mind. Link your charts and it looks up what's relevant to your question, makes sense of it alongside the cards, and answers in plain words, without the jargon.</p>
          </div>
          <div aria-label="Example conversation" style={{ ...card, background: "linear-gradient(180deg,#ffffff,#f5f0ff)", display: "grid", gap: 10 }}>
            <div style={{ fontSize: 9, letterSpacing: 2, color: T.dim, textTransform: "uppercase", fontWeight: 700 }}>example</div>
            <div style={{ justifySelf: "end", maxWidth: "85%", padding: "10px 14px", borderRadius: "16px 16px 4px 16px", background: GRAD, color: "#fff", fontSize: 14, fontFamily: serif, lineHeight: 1.6 }}>Should I say yes to the new role?</div>
            <div style={{ maxWidth: "92%", padding: "10px 14px", borderRadius: "16px 16px 16px 4px", background: T.surface, border: "1px solid " + T.border, color: T.muted, fontSize: 14, fontFamily: serif, lineHeight: 1.7 }}>
              The cards point to a door that's already half open, and you tend to know your answer only once you've slept on it. Give yourself a night before you reply. What would feel true tomorrow morning?
            </div>
            <div style={{ fontSize: 11, color: T.purple, lineHeight: 1.5 }}>✦ drew on: how you make decisions (Human Design) · what's moving in your sky this week (Natal astrology)</div>
          </div>
        </div>
      </section>

      {/* ── Pricing ──────────────────────────────────────────────────────── */}
      <section id="pricing" style={section} aria-labelledby="price">
        <p style={eyebrow}>pricing</p>
        <h2 id="price" style={h2}>Start free. Go deeper when you want to.</h2>
        <p style={body}>Free readings use a faster, lighter AI model. Paid readings and answers use our deepest model.</p>
        <div style={{ marginTop: 18 }}>
          <PricingCards choose={choose} busy={busy} signedIn={signedIn} billingOn={billingOn} current={premium ? "premium" : null} />
          {err && <p role="alert" style={{ margin: "10px 0 0", fontSize: 13, color: T.pink, textAlign: "center" }}>{err}</p>}
        </div>
      </section>

      {/* ── FAQ ──────────────────────────────────────────────────────────── */}
      <section style={section} aria-labelledby="faq">
        <p style={eyebrow}>questions</p>
        <h2 id="faq" style={h2}>Good to know</h2>
        <div style={{ display: "grid", gap: 8, marginTop: 14 }}>
          {FAQ.map(([q, a]) => (
            <details key={q} style={{ ...card, padding: "14px 18px" }}>
              <summary style={{ cursor: "pointer", fontFamily: serif, fontSize: 16, color: T.text }}>{q}</summary>
              <p style={{ ...body, fontSize: 14, marginTop: 8 }}>{a}</p>
            </details>
          ))}
        </div>
      </section>

      <div style={{ ...section, paddingTop: 48, paddingBottom: 8, textAlign: "center" }}>
        <p style={{ fontSize: 12, color: T.dim, lineHeight: 1.8, margin: 0 }}>Questions or feedback? Email <ContactLink/>.</p>
      </div>
      <FooterLinks onPage={onPage} onCrisis={onCrisis} />
    </div>
  );
}
