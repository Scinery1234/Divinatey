// Counting shared by the forecast calculator (scripts/forecast) and personal forecasts
// (server/personal-forecast.js): where the systems overlap, and how a year divides.
import { MONTH_SYSTEMS } from "./systems.js";

// Themes that pull in different directions.
export const OPPOSITES = [["beginnings", "completion"], ["change", "foundations"], ["expression", "reflection"], ["power", "care"], ["growth", "completion"]];

// Counts the voices behind each theme. shared: themes with two or more voices,
// strongest first. pull: the strongest pair of opposing themes held by different voices.
export function compare(systems) {
  const held = {};
  for (const s of MONTH_SYSTEMS) for (const t of systems[s.id].themes) {
    const h = (held[t.theme] ||= { theme: t.theme, voices: new Set(), systems: [], score: 0 });
    h.voices.add(s.voice); h.systems.push(s.id); h.score += t.score;
  }
  const all = Object.values(held);
  const shared = all.filter(h => h.voices.size > 1).sort((a, b) => b.voices.size - a.voices.size || b.score - a.score)
    .map(h => ({ theme: h.theme, voices: h.voices.size, systems: h.systems }));
  const pulls = OPPOSITES.map(([a, b]) => [held[a], held[b]]).filter(([a, b]) => a && b && new Set([...a.voices, ...b.voices]).size > 1)
    .sort((p, q) => (q[0].voices.size + q[1].voices.size) - (p[0].voices.size + p[1].voices.size) || (q[0].score + q[1].score) - (p[0].score + p[1].score));
  const pull = pulls.length ? pulls[0].map(h => ({ theme: h.theme, systems: h.systems })) : null;
  return { shared, pull };
}

// Splits the year where the most weight falls near a month's start. Chapters are
// two to five months long. Ties go to the more even split. events: [{at, w}].
const CHAPTERS = 4;
export function chapters(y, events, strip) {
  const pull = Array(14).fill(0);                              // pull[m]: weight near the start of month m
  for (const e of events) {
    const d = new Date(e.at), len = new Date(Date.UTC(y, d.getUTCMonth() + 1, 0)).getUTCDate();
    pull[d.getUTCMonth() + 1 + (d.getUTCDate() > len / 2 ? 1 : 0)] += e.w;
  }
  let best = null;
  const walk = cuts => {
    const from = cuts[cuts.length - 1];
    if (cuts.length === CHAPTERS) {
      const lens = [...cuts, 13].slice(1).map((c, i) => c - cuts[i]);
      if (lens[CHAPTERS - 1] < 2 || lens[CHAPTERS - 1] > 5) return;
      const score = cuts.slice(1).reduce((n, c) => n + pull[c], 0), spread = Math.max(...lens) - Math.min(...lens);
      if (!best || score > best.score || (score === best.score && spread < best.spread)) best = { cuts, score, spread };
      return;
    }
    for (let c = from + 2; c <= Math.min(from + 5, 11); c++) walk([...cuts, c]);
  };
  walk([1]);
  return best.cuts.map((from, i) => {
    const to = (best.cuts[i + 1] || 13) - 1, sum = Object.entries(strip).map(([theme, n]) => ({ theme, n: n.slice(from - 1, to).reduce((a, b) => a + b, 0) }));
    return { from, to, themes: sum.sort((a, b) => b.n - a.n).slice(0, 2).map(t => t.theme) };
  });
}
