// Which years have a forecast, and the one to open first. Kept apart from the
// forecast pages so the homepage can name the year without loading them.
const FILES = import.meta.glob("../shared/forecast/*.json", { import: "default" });
export const file = (year, kind) => FILES[`../shared/forecast/${year}.${kind}.json`];
const ALL = [...new Set(Object.keys(FILES).map(f => f.match(/(\d{4})\.\w+\.json$/)[1]))].filter(y => file(y, "facts") && file(y, "text")).sort();
// Years that are over aren't offered. The latest always is, so there's one to show even
// before the next has been written.
export const YEARS = ALL.filter((y, i) => +y >= new Date().getFullYear() || i === ALL.length - 1);
// This year, or the coming one from December; failing that, the latest there is.
export const defaultYear = () => { const n = new Date(), want = String(n.getFullYear() + (n.getMonth() === 11 ? 1 : 0)); return YEARS.includes(want) ? want : YEARS[YEARS.length - 1]; };
// What one person's full year costs, paid once. The charge itself is set in server/billing.js.
export const YEAR_PRICE = "US$3";
