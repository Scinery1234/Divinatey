import { PREVIEW, previewToken, setPreviewToken } from "./preview.js";

export class ApiError extends Error {
  constructor(status, code) { super(code || "HTTP " + status); this.status = status; this.code = code; }
}

// Set by auth.js: resolves to the signed-in session's access token, or null.
let tokenSource = async () => null;
export function setTokenSource(fn) { tokenSource = fn; }

async function call(method, path, body, withAuth) {
  const headers = {};
  if (PREVIEW) { headers["X-Paid-Preview"] = "1"; const t = previewToken(); if (t) headers["X-Preview-Token"] = t; }
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (withAuth) { const t = await tokenSource(); if (t) headers.Authorization = "Bearer " + t; }
  let res;
  try { res = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }); }
  catch (e) { throw new ApiError(0, "network"); }
  const isJson = (res.headers.get("content-type") || "").includes("application/json");
  const data = isJson ? await res.json().catch(() => ({})) : {};
  // Non-JSON errors come from the host, not Divinaity: a gateway timeout (502/503/504)
  // or no API server at all (404).
  // The preview password expired or was changed: back to the password screen.
  if (res.status === 401 && data.error === "preview_locked" && PREVIEW) { setPreviewToken(""); window.location.reload(); }
  if (!res.ok) {
    const e = new ApiError(res.status, data.error || (isJson ? undefined : res.status >= 502 ? "timeout" : "no_server"));
    if (data.reason) { e.reason = data.reason; e.upstreamStatus = data.status; }
    if (data.signedIn !== undefined) e.signedIn = data.signedIn;
    for (const k of ["what", "credits", "subscriber", "max"]) if (data[k] !== undefined) e[k] = data[k];
    throw e;
  }
  // A web page instead of JSON means the site is being served without its API server.
  if (!isJson) throw new ApiError(res.status, "no_server");
  return data;
}
const post = (path, body) => call("POST", path, body || {}, false);

export const drawReading = () => post("/api/draw");
// Paid preview: swap the password for a token; usage counts per day and feature.
export const unlockPreview = password => post("/api/preview/unlock", { password });
export const previewUsage = () => call("GET", "/api/preview/usage");
// Signed in, the server keeps the reading with the account.
export const interpret = seed => call("POST", "/api/interpret", { seed }, true);
// `interp` is what the page shows about the reading; the server prefers its own copy.
export const askOracle = (seed, synthesis, history, charts, interp) =>
  call("POST", "/api/chat", {
    seed, synthesis, history: history.map(m => ({ role: m.role, text: m.text })),
    ...(charts && charts.length ? { charts } : {}),
    ...(interp ? { interpretation: { iching: interp.iching, tarot: (interp.tarot || []).map(t => ({ pos: t.pos, insight: t.insight })) } } : {}),
  }, true);

const get = path => call("GET", path, undefined, false);

export const getSystems = () => get("/api/systems");
export const findPlaces = q => get("/api/places?q=" + encodeURIComponent(q));
export const makeChart = body => call("POST", "/api/chart", body, true);
// With `pairing` ({partner, role}), the chat is about the partner reading.
export const askChart = (chart, history, pairing) =>
  call("POST", "/api/chart-chat", { chart, ...(pairing ? { partner: pairing.partner, role: pairing.role } : {}),
    history: history.map(m => ({ role: m.role, text: m.text })) }, true);
// Chart and partner-reading chats kept with a paid account.
export const listChartChats = () => call("GET", "/api/me/chats", undefined, true);
export const getChartChat = key => call("GET", "/api/me/chats/" + encodeURIComponent(key), undefined, true);
export const keepChartChat = body => call("POST", "/api/me/chats", body, true);
export const deleteChartChat = key => call("DELETE", "/api/me/chats/" + encodeURIComponent(key), undefined, true);
export const partnerChart = (chart, partner, role) => call("POST", "/api/partner", { chart, partner, role }, true);
export const partnerText = (chart, partner, role) => call("POST", "/api/partner-reading", { chart, partner, role }, true);
export const explainChart = (chart, tab, item) => call("POST", "/api/chart-explain", { chart, tab, item }, true);
export const chartReading = (chart, section, technical) => call("POST", "/api/chart-reading", { chart, section, technical }, true);
// One person's year (preview): the calculated part, then the written year, which
// is asked for once and checked on until it's ready.
export const personalYear = person => call("POST", "/api/personal-forecast", person, true);
export const writeYear = person => call("POST", "/api/personal-forecast/write", person, true);
// Bought years: order one (returns Stripe's page, or paid: true if it's already owned),
// see one, try writing it again, and list them all.
export const orderYear = person => call("POST", "/api/personal-years", person, true);
// Bought without an account, a year is opened by its private link's code ("id.signature")
// or, straight back from paying, by Stripe's checkout id.
export const isGuestKey = k => /^cs_|\./.test(k || "");
const yearPath = k => (isGuestKey(k) ? "/api/guest-years/" : "/api/personal-years/") + encodeURIComponent(k);
export const orderGuestYear = person => post("/api/guest-years", person);
export const emailGuestYear = (code, email) => post(yearPath(code) + "/email", { email });
export const deleteGuestYear = code => call("DELETE", yearPath(code), undefined, false);
export const countYearStep = (step, from) => post("/api/year-step", { step, from });
export const boughtYear = (key, sessionId) => call("GET", yearPath(key) + (sessionId ? "?session_id=" + encodeURIComponent(sessionId) : ""), undefined, true);
export const rewriteYear = key => call("POST", yearPath(key) + "/write", {}, true);
export const boughtYears = () => call("GET", "/api/personal-years", undefined, true);
export const yearProgress = id => call("GET", "/api/personal-forecast/write/" + encodeURIComponent(id), undefined, true);
// Both return a Stripe page to send the person to.
export const startCheckout = (kind, returnPath) => call("POST", "/api/billing/checkout", { kind, returnPath }, true);
export const openPortal = returnPath => call("POST", "/api/billing/portal", { returnPath }, true);
export function billingErrorText(err) {
  if (err instanceof ApiError) {
    if (err.code === "already_subscribed") return "You're already on Premium. Use Manage billing to switch between monthly and yearly, or buy a bundle for more.";
    if (err.code === "billing_off") return "Payments aren't switched on yet.";
    if (err.code === "signed_out") return "Sign in first, then choose a bundle or Premium.";
  }
  return "Couldn't open the payment page. Try again in a moment.";
}
export const getConfig = () => get("/api/config");
export const getMe = () => call("GET", "/api/me", undefined, true);
export const saveChartSlot = (slot, body) => call("PUT", "/api/charts/" + slot, body, true);
export const deleteChartSlot = slot => call("DELETE", "/api/charts/" + slot, undefined, true);
export const listPastReadings = () => call("GET", "/api/me/readings", undefined, true);
export const getPastReading = seed => call("GET", "/api/me/readings/" + encodeURIComponent(seed), undefined, true);
export const deletePastReading = seed => call("DELETE", "/api/me/readings/" + encodeURIComponent(seed), undefined, true);
export const exportMyData = () => call("GET", "/api/me/export", undefined, true);
export const deleteMyAccount = () => call("DELETE", "/api/me", { confirm: "DELETE" }, true);

export function chartErrorText(err) {
  if (err instanceof ApiError) {
    if (err.code === "free_limit") return "You've used today's free charts for two people. Come back tomorrow for someone new; the people you've already entered today still open in every system.";
    if (err.status === 429) return "Too many charts at once. Wait a few minutes, then try again.";
    if (err.code === "invalid location") return "Choose your birth place from the list so we know its coordinates.";
    if (err.code === "invalid timezone") return "Choose your birth place from the list so we know its timezone.";
    if (err.code === "invalid date" || err.code === "invalid time") return "Check the birth date and time.";
    if (err.code === "network") return "Couldn't reach Divinaity. Check your connection, then try again.";
    if (err.code === "no_server") return "The chart service isn't running on this site right now: the pages are being served without Divinaity's server. (Error: no_server)";
    if (err.status >= 500) return "Something went wrong on our side while calculating this chart. Try again in a moment. (Error " + err.status + (err.code ? ": " + err.code : "") + ")";
    return "The chart couldn't be calculated. (Error " + err.status + (err.code ? ": " + err.code : "") + ")";
  }
  return "The chart couldn't be calculated just now. Try again in a moment.";
}

const UPSTREAM = {
  key: "The oracle's AI service didn't accept this site's API key. (Site owner: check ANTHROPIC_API_KEY.)",
  credit: "The oracle's AI service is out of credit. (Site owner: add credit in the Claude Console.)",
  model: "The oracle's AI model isn't available to this site's API key. (Site owner: check ANTHROPIC_MODEL.)",
  overloaded: "The oracle's AI service is very busy right now. Try again in a minute.",
  outage: "The oracle's AI service had a problem just now. Try again in a moment.",
};
function upstreamText(err) {
  const r = err.reason || "request";
  return (UPSTREAM[r] || "The oracle's AI service turned this request down.") + " (Error 502: " + r + (err.upstreamStatus ? " " + err.upstreamStatus : "") + ")";
}

export function oracleErrorText(err) {
  if (err instanceof ApiError) {
    if (err.code === "network") return "Couldn't reach Divinaity. Check your connection, then try again.";
    if (err.code === "timeout") return "The oracle took too long to answer and the connection was closed. Try again; with charts linked, answers can take up to half a minute. (Error " + err.status + ")";
    if (err.code === "no_server") return "The oracle isn't reachable: this site is running without Divinaity's server. (Error: no_server)";
    if (err.code === "upstream") return upstreamText(err);
    if (err.code === "internal") return "Something went wrong on our side. Try again in a moment. (Error 500)";
    if (err.code === "signed_out") return "Sign in first.";
    if (err.code === "paid_required") return "That comes with a bundle or Premium.";
    if (err.code === "payment_required") return err.what === "reading"
      ? "That's a reading: it uses 4 credits, or one of Premium's monthly readings." + (err.signedIn ? " You don't have enough left." : "")
      : (err.credits || err.subscriber ? "You're out of questions. " : "") + "A bundle (US$5 for 5 readings or 20 questions) or Premium keeps the conversation going.";
    if (err.code === "setup_needed") return "The oracle can't answer while the site's database setup is unfinished. (Site owner: run the Supabase migrations; /api/health lists which.)";
    if (err.code === "draw_limit") return "That's today's " + (err.max || 2) + " free readings. They come back tomorrow, or a bundle or Premium gives you more, written by our deepest AI model.";
    if (err.status === 429) return "The oracle needs a moment to rest. Try again in a few minutes.";
    if (err.code === "refused") return "The oracle can't speak to that one. Try asking another way.";
    if (err.code === "busy") return "Many seekers are asking right now. Try again shortly.";
  }
  return "The oracle didn't respond in time — this can happen on slower connections.";
}
