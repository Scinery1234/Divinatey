// Names shared by the month calculator (scripts/months) and the /monthly page.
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
