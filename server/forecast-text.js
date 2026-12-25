// Shared by the two forecast writers: scripts/forecast/write.mjs (the year everyone
// shares) and personal-forecast.js (one person's year).
import { THEME_LABELS } from "../shared/forecast/systems.js";
import { writeFields } from "./oracle-ai.js";

const TRIES = 3;

export const STYLE = "Write in plain, warm, grounded Australian English, in the second person or neutrally. Offer things to notice or try; never predict events, and never promise outcomes about health, money, love or safety. " +
  "Never state a date: say early, mid or late in the month if timing matters. Use your own words, not phrases from published books or teachers. No headings, lists or emoji.";

export const themeLine = s => s.themes.length ? s.themes.map(t => THEME_LABELS[t.theme] + " (" + t.why.join(", ") + ")").join("; ") : "none: a quiet, open month";

// Asks again, saying what was wrong, until the checks pass. minor: problems that
// are accepted on the last try rather than failing the whole piece.
export async function untilClean(system, content, fields, check, { minor = () => false, onUsage } = {}) {
  let bad = [], out;
  for (let i = 0; i < TRIES; i++) {
    out = await writeFields(system, content + (bad.length ? "\n\nYour last attempt had these problems, so fix them: " + bad.join("; ") + "." : ""), fields, onUsage);
    bad = check(out);
    if (!bad.length) return out;
  }
  if (bad.every(minor)) return out;
  throw new Error("still failing the checks after " + TRIES + " tries: " + bad.join("; "));
}
