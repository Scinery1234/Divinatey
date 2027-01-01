// Years bought without an account, and the anonymous step counts for the year page.
import { countYearStep } from "./api.js";
import { PREVIEW } from "./preview.js";
import { loadSession, saveSession } from "./session.js";

const YEARS = "divinaity:years:v1", MINE = "divinaity:me";
const read = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const write = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { /* storage blocked: the link still works */ } };

// The private link keeps its code after the #, so it never reaches a server log or another site.
export const yearLink = (year, code) => window.location.origin + "/forecast/you/" + year + "#year=" + code;
export const codeInAddress = () => (/^#year=([0-9a-f]{40}\.[0-9a-f]{40})$/.exec(window.location.hash) || [])[1] || null;

// This browser's own list of years bought here: the link's code and the year, nothing else.
export function deviceYears() {
  try { return (JSON.parse(read(YEARS)) || []).filter(y => y && y.key && y.year); } catch (e) { return []; }
}
export function keepDeviceYear(key, year) { if (!deviceYears().some(y => y.key === key)) write(YEARS, JSON.stringify([{ key, year }, ...deviceYears()].slice(0, 20))); }
export function dropDeviceYear(key) { write(YEARS, JSON.stringify(deviceYears().filter(y => y.key !== key))); }

// Counts a step once per tab, with the ad that brought the visit (utm_content, e.g. div-1).
// Opening the page once with ?me=on leaves this browser out of the counts; ?me=off undoes it.
export function countStep(step) {
  if (PREVIEW) return;
  const q = new URLSearchParams(window.location.search), me = q.get("me"), s = loadSession();
  if (me === "on") write(MINE, "1"); else if (me === "off") write(MINE, null);
  const from = s.yearFrom != null ? s.yearFrom : (q.get("utm_content") || "").slice(0, 40), seen = s.yearSteps || [];
  if (read(MINE) || seen.includes(step)) return;
  saveSession({ yearFrom: from, yearSteps: [...seen, step] });
  countYearStep(step, from).catch(() => {});
}
