import { useState, useEffect, useRef } from "react";
import { T, GRAD } from "../theme.js";
import { askChart, oracleErrorText } from "../api.js";
import { detectCrisis } from "../../shared/safety.js";
import { ChatTeaser, SuggestedChips } from "./ChatTeaser.jsx";
import { loadSession, saveSession } from "../session.js";

// Conversations are kept per chart for this browser tab.
const savedChat = key => ((loadSession().chats || {})[key]) || [];
function storeChat(key, msgs) {
  const chats = { ...(loadSession().chats || {}), [key]: msgs };
  const keys = Object.keys(chats);
  if (keys.length > 8) delete chats[keys[0]];
  saveSession({ chats });
}

const QUESTIONS = [
  "What are my greatest strengths in this chart?",
  "Where is my main growth edge?",
  "What's most important for me right now, with today's transits?",
];
const PAIR_PLACEHOLDER = { person: "ask about the two of you…", business: "ask about you and the business…", new_moon: "ask about this New Moon…",
  full_moon: "ask about this Full Moon…", date: "ask about this day…", year: "ask about this year…" };
// Starting questions for each kind of pairing.
const PAIR_QUESTIONS = {
  person: ["Where do we naturally get along?", "What might cause friction, and how can we handle it?", "How can we support each other right now?"],
  business: ["Is this business a good fit for me?", "Where might it strain me?", "How do I work with it at its best?"],
  new_moon: ["What should I begin at this New Moon?", "What intention fits this New Moon for me?", "Where in my life does it land?"],
  full_moon: ["What is this Full Moon bringing to light for me?", "What's ready to be released?", "How should I spend that day?"],
  date: ["How should I approach this day?", "Is it a good day to start something?", "What should I be gentle with that day?"],
  year: ["What's the main theme of this year for me?", "Where will effort pay off most this year?", "What should I handle gently this year?"],
};
const PREVIEW = ["The strongest thread running through your chart is",
  " a pull between what feels safe and what feels alive. The places where those meet are where your real work, and your real ease, begin."];
const now = () => new Date().toLocaleTimeString("en-AU", { hour: "2-digit", minute: "2-digit" });

// Chat about the chart on screen. `chart` is the request body that generated it;
// a new chart starts a new conversation.
// With `pairing` (a partner reading on screen), the chat can switch between this
// chart and the pairing; each keeps its own conversation.
// `restore` ({messages, partner?}) brings back a kept conversation once its chart
// (and partner reading) are on screen; onRestored is called when it's in.
export function ChartChat({ chart, pairing, topic = "chart", onTopic, canChat, auth, onSignIn, onAccount, onCrisis, restore, onRestored }) {
  const onPair = !!pairing && topic === "partner";
  const key = JSON.stringify(onPair ? { chart, partner: pairing.partner, role: pairing.role } : chart);
  // The messages are held with the key they belong to, so switching conversations
  // never saves one conversation's messages under another's key.
  const [held, setHeld] = useState(() => ({ key, msgs: savedChat(key) }));
  const msgs = held.key === key ? held.msgs : savedChat(key);
  const setMsgsFor = (k, v) => setHeld(h => h.key === k ? { key: k, msgs: typeof v === "function" ? v(h.msgs) : v } : h);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const conv = useRef(0);
  useEffect(() => {
    if (held.key === key) return;                    // first render already loaded this conversation
    conv.current++; setHeld({ key, msgs: savedChat(key) }); setInput(""); setError(null); setBusy(false);
  }, [key]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { storeChat(held.key, held.msgs); }, [held]);
  useEffect(() => {
    if (!restore || !!restore.partner !== onPair) return;
    conv.current++; setHeld({ key, msgs: restore.messages }); setBusy(false); setError(null);
    onRestored && onRestored();
  }, [restore, key, onPair]);   // eslint-disable-line react-hooks/exhaustive-deps

  if (!canChat) return (
    <div style={{ marginTop: 20 }}>
      <ChatTeaser questions={QUESTIONS} preview={PREVIEW} auth={auth} onSignIn={onSignIn} onAccount={onAccount} />
    </div>
  );

  const send = async text => {
    if (detectCrisis(text) && onCrisis) onCrisis();
    const id = conv.current, k = key, before = msgs;
    const history = [...msgs, { role: "user", text, ts: now() }];
    setMsgsFor(k, history); setBusy(true); setError(null);
    try {
      const { reply } = await askChart(chart, history, onPair ? pairing : null);
      if (id !== conv.current) return;
      setMsgsFor(k, h => [...h, { role: "assistant", text: reply, ts: now() }]);
    } catch (err) {
      if (id !== conv.current) return;
      setMsgsFor(k, before); setInput(text); setError(oracleErrorText(err));
    }
    if (id === conv.current) setBusy(false);
  };
  const submit = e => { e.preventDefault(); const t = input.trim(); if (t && !busy) { setInput(""); send(t); } };

  return (
    <section id="chart-chat" aria-label={onPair ? "Chat about " + pairing.title : "Chat about this chart"} style={{ marginTop: 20, padding: 18, borderRadius: 18, border: "1px solid " + T.border, background: T.surface, scrollMarginTop: 12 }}>
      {pairing ? <div role="tablist" aria-label="What to ask about" style={{ display: "flex", gap: 4, padding: 4, border: "1px solid " + T.border, borderRadius: 999, marginBottom: 12 }}>
        {[["chart", "Your chart"], ["partner", pairing.title]].map(([t, label]) => (
          <button key={t} role="tab" aria-selected={topic === t} disabled={busy} onClick={() => onTopic && onTopic(t)}
            style={{ flex: 1, minWidth: 0, padding: "8px 10px", border: "none", borderRadius: 999, cursor: busy ? "default" : "pointer", fontSize: 13, fontWeight: 700,
              whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", background: topic === t ? GRAD : "none", color: topic === t ? "#fff" : T.muted }}>{label}</button>
        ))}
      </div> : <div style={{ fontSize: 9, letterSpacing: 2, color: T.purple, textTransform: "uppercase", fontWeight: 700, marginBottom: 10 }}>ask about this chart</div>}
      {onPair && <p style={{ fontSize: 11.5, color: T.dim, margin: "-4px 0 10px", textAlign: "center" }}>Talking about both sides together. Switch to “Your chart” for just yours.</p>}
      {msgs.length === 0 && !busy && <SuggestedChips questions={onPair ? PAIR_QUESTIONS[pairing.kind] || QUESTIONS : QUESTIONS} label="try asking" onAsk={send} disabled={busy} />}
      <div aria-live="polite">
        {msgs.map((m, i) => { const mine = m.role === "user"; return (
          <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: mine ? "flex-end" : "flex-start", marginBottom: 12 }}>
            <div style={{ maxWidth: "86%", padding: "12px 16px", borderRadius: mine ? "18px 18px 4px 18px" : "18px 18px 18px 4px", background: mine ? GRAD : T.bg, color: mine ? "#fff" : T.muted, fontSize: 14, lineHeight: 1.75, whiteSpace: "pre-wrap", border: mine ? "none" : "1px solid " + T.border, fontFamily: "Georgia,serif" }}>{m.text}</div>
            <div style={{ fontSize: 9, color: T.dim, marginTop: 3, padding: "0 4px" }}>{m.ts}</div>
          </div>
        ); })}
        {busy && <div className="pulse" style={{ color: T.dim, fontSize: 20, margin: "0 0 12px 6px" }} aria-label="thinking">···</div>}
        {error && <p role="alert" style={{ fontSize: 13, color: T.pink, textAlign: "center", margin: "0 0 12px" }}>{error}</p>}
      </div>
      <form onSubmit={submit} style={{ display: "flex", gap: 10, alignItems: "flex-end" }}>
        <textarea value={input} aria-label={onPair ? "Ask about " + pairing.title : "Ask about this chart"} maxLength={2000} rows={1} disabled={busy}
          onChange={e => { setInput(e.target.value); e.target.style.height = "auto"; e.target.style.height = Math.min(e.target.scrollHeight, 120) + "px"; }}
          onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(e); } }}
          placeholder={onPair ? PAIR_PLACEHOLDER[pairing.kind] || "ask about this pairing…" : "ask about this chart…"}
          style={{ flex: 1, resize: "none", border: "1px solid " + T.border, borderRadius: 12, padding: "10px 14px", fontSize: 16, fontFamily: "Georgia,serif", lineHeight: 1.5, outline: "none", overflow: "hidden", color: T.text, background: T.bg }} />
        <button type="submit" disabled={busy || !input.trim()} style={{ background: busy || !input.trim() ? "none" : GRAD, color: busy || !input.trim() ? T.dim : "#fff", border: busy || !input.trim() ? "1px solid " + T.border : "1px solid transparent", borderRadius: 12, padding: "10px 18px", fontSize: 13, cursor: "pointer", fontWeight: 700 }}>send</button>
      </form>
    </section>
  );
}
