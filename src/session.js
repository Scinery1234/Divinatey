// Per-tab memory of what's on screen (the current person, their chat, any
// explanations, the last draw), so leaving a page or refreshing doesn't lose
// it. sessionStorage is cleared when the tab closes and never leaves the browser.
const KEY = "divinatey:session:v1";

export function loadSession() {
  try { return JSON.parse(sessionStorage.getItem(KEY)) || {}; } catch (e) { return {}; }
}
export function saveSession(patch) {
  try { sessionStorage.setItem(KEY, JSON.stringify({ ...loadSession(), ...patch })); } catch (e) { /* storage full or blocked: keep going */ }
}

// Chart chats kept in this tab: [{chart, partner, role, messages}] for finished
// conversations (ending on a reply), so they can be saved to a paid account.
export function deviceChats() {
  const chats = loadSession().chats || {};
  return Object.entries(chats).map(([key, msgs]) => {
    let id;
    try { id = JSON.parse(key); } catch (e) { return null; }
    if (!id || !Array.isArray(msgs) || msgs.length < 2) return null;
    const done = msgs.length % 2 ? msgs.slice(0, -1) : msgs;
    const messages = done.map(m => ({ role: m.role, text: m.text, ...(m.ts ? { ts: m.ts } : {}) }));
    return id.chart ? { chart: id.chart, partner: id.partner, role: id.role || "", messages } : { chart: id, messages };
  }).filter(Boolean);
}
