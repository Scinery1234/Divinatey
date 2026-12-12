// The paid preview lives under /preview: same site, every paid feature
// unlocked for testing until payments are switched on. The server honours it
// only while PAID_PREVIEW isn't "0".
export const PREVIEW = /^\/preview(\/|$)/i.test(window.location.pathname);
export const BASE = PREVIEW ? "/preview" : "";

// The path below BASE, without slashes: "/preview/natal" → "natal".
export const routePath = () => window.location.pathname.slice(BASE.length).replace(/^\/+|\/+$/g, "").toLowerCase();
export const href = p => BASE + "/" + (p || "");

// The preview password is swapped for a token the server signs (good for 30
// days), kept in this browser's local storage and sent with every request.
const TOKEN_KEY = "divinatey.previewToken";
export function previewToken() {
  try { return localStorage.getItem(TOKEN_KEY) || ""; } catch { return ""; }
}
export function setPreviewToken(t) {
  try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch { /* private mode */ }
}
