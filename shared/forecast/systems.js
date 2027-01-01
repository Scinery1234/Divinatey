// Names and counting shared by the forecast calculator (scripts/forecast) and the
// /forecast pages.
export const MONTH_SYSTEMS = [
  { id: "western", label: "Western astrology", short: "Western", voice: "western" },
  { id: "vedic", label: "Vedic astrology", short: "Vedic", voice: "vedic" },
  { id: "chinese", label: "Chinese astrology", short: "Chinese", voice: "chinese" },
  { id: "human-design", label: "Human Design", short: "Human Design", voice: "gates" },
  { id: "gene-keys", label: "Gene Keys", short: "Gene Keys", voice: "gates" },
  { id: "numerology", label: "Numerology", short: "Numerology", voice: "numerology" },
];
// Human Design and Gene Keys read the same 64 gates from the same planets, so
// when both point to a theme it's one voice, not two. That leaves five voices.
export const VOICES = [...new Set(MONTH_SYSTEMS.map(s => s.voice))];

export const THEME_LABELS = {
  beginnings: "Beginnings",
  completion: "Endings and release",
  relationships: "Relationships",
  expression: "Expression",
  foundations: "Foundations and steady work",
  change: "Change and disruption",
  reflection: "Reflection and rest",
  growth: "Growth and learning",
  power: "Ambition and resources",
  care: "Care and home",
};

// What each theme covers, in a line: shown under a person's main theme.
export const THEME_LINES = {
  beginnings: "New starts: a first step, a fresh project, a clean page.",
  completion: "Finishing things, and letting go of what's run its course.",
  relationships: "The people you're close to, and how you meet them.",
  expression: "Saying, making and showing what you've kept to yourself.",
  foundations: "Slow, steady work that holds everything else up.",
  change: "Plans shifting, and making room for something new.",
  reflection: "Slowing down, looking inward and getting some rest.",
  growth: "Learning, stretching and seeing further.",
  power: "Ambition, money, and what you do with both.",
  care: "Home, looking after people, and being looked after.",
};

// Areas of life on the year page, each read from two or three themes.
export const AREAS = [
  { id: "love", label: "Love and home", themes: ["relationships", "care"] },
  { id: "work", label: "Work and money", themes: ["power", "foundations"] },
  { id: "learning", label: "Learning and creativity", themes: ["growth", "expression"] },
  { id: "rest", label: "Rest and letting go", themes: ["reflection", "completion"] },
];

// How many voices hold each theme, month by month: {theme: [12 counts]}.
export function themeStrip(months) {
  const keys = Object.keys(months).sort(), strip = Object.fromEntries(Object.keys(THEME_LABELS).map(t => [t, keys.map(() => 0)]));
  keys.forEach((k, i) => {
    for (const theme of Object.keys(strip))
      strip[theme][i] = new Set(MONTH_SYSTEMS.filter(s => months[k].systems[s.id].themes.some(t => t.theme === theme)).map(s => s.voice)).size;
  });
  return strip;
}

// An area's strongest months (1–12): the best score and anything one short of it,
// three at most, earliest first.
export function areaMonths(strip, area) {
  const score = strip[area.themes[0]].map((_, i) => area.themes.reduce((n, t) => n + strip[t][i], 0)), best = Math.max(...score);
  return score.map((n, i) => ({ n, m: i + 1 })).filter(x => x.n >= Math.max(2, best - 1)).sort((a, b) => b.n - a.n || a.m - b.m).slice(0, 3).map(x => x.m).sort((a, b) => a - b);
}
