// Writes one person's year with Claude, from the calculated facts only
// (personal-forecast.js). As on the shared pages, each system is written by a call
// that never sees the others, a last call writes the combined parts, and
// everything goes through shared/forecast/check.js. Claude is never given a name, or the
// birth date, time or place: only what was calculated, and which month the birthday is in.
import crypto from "node:crypto";
import { AREAS, MONTH_SYSTEMS, THEME_LABELS, VOICES, areaMonths } from "../shared/forecast/systems.js";
import { checkPersonalSummary, checkPersonalSystem } from "../shared/forecast/check.js";
import { STYLE, themeLine, untilClean } from "./forecast-text.js";
import { personalFacts } from "./personal-forecast.js";

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const CARE = " Never mention divorce, pregnancy, illness, death, accidents or legal trouble, even to say they won't happen. Describe hard stretches honestly but without alarm, and always with something useful to do.";
const YOUNG = " The reader is under 18, or a parent reading for them: write about friends, family, school, play and growing up. Leave out romance, careers and money.";
const voice = f => STYLE + CARE + (f.age < 18 ? YOUNG : "") + " Write to the reader as \"you\". Don't state their age.";
// Text a little over or under length is kept on the last try; anything else isn't.
const minor = b => /has \d+ words/.test(b);

// A system with next to nothing to go on isn't sent to be padded out.
const ENOUGH = 2;
export const thinText = (s, f) => f.timed ? `${s.label} has little to say about this year for you: no big cycle changes. That's a quiet result, not a bad one.`
  : `${s.label} depends on your birth time more than the others, so without one there's very little it can say for certain about this year. If you find your time, this section fills in.`;

const writeSystem = (s, f, onUsage) => untilClean(
  `You write the ${s.label} section of one person's yearly forecast. Use only ${s.label}, and name only what is in the facts you're given. ` + voice(f),
  `Year: ${f.year}\nSystem: ${s.label}\nFacts, all about this person:\n${f.systems[s.id].facts.map(x => "- " + x).join("\n")}\nThemes this points to: ${f.systems[s.id].themes.length ? themeLine(f.systems[s.id]) : "none: a quiet year in this system"}\n` +
  "text: 5 to 7 sentences, 70 to 100 words, on what this year asks of them in this system. Pick the two or three facts that matter most rather than covering them all, and say in plain words what each could look like in ordinary life.",
  ["text"], out => checkPersonalSystem(s.id, f, out.text), { minor, onUsage }).then(out => out.text);

const PACE = {
  quiet: "This is a quieter year than most people's: fewer big contacts and changes. Say so plainly in the first paragraph, as good news, and don't inflate it.",
  steady: "This is a year of ordinary fullness beside other people's: some real movement, nothing extreme.",
  full: "This is a fuller year than most people's: more big contacts and changes than usual. Say so plainly, without alarm.",
};
const names = list => list.map(t => THEME_LABELS[t]).join(", ") || "none";
const inMonth = (e, i) => new Date(e.at || e.day).getUTCMonth() === i;

const shape = (f, out) => ({
  lead: f.lead, title: out.title, summary: out.summary, try: out.try,
  chapters: f.chapters.map((_, i) => ({ title: out["chapter" + (i + 1) + "_title"], text: out["chapter" + (i + 1)] })),
  turning: f.turning.map((_, i) => out["turning" + (i + 1)]),
  areas: Object.fromEntries(AREAS.map(a => [a.id, out[a.id]])),
  differs: out.differs,
});

function writeSummary(f, systems, onUsage) {
  const strongest = i => Object.entries(f.strip).filter(([, n]) => n[i]).sort((a, b) => b[1][i] - a[1][i]).slice(0, 3).map(([t, n]) => THEME_LABELS[t] + " (" + n[i] + ")").join(", ") || "nothing strong";
  return untilClean(
    "You write the combined parts of one person's yearly forecast, drawn from several systems. " + voice(f) + " Use no jargon and name no planet, sign, gate, key, animal, element or number. Don't say how many systems agree: the page shows that.",
    `Year: ${f.year}\nMain theme, which the summary leads with: ${THEME_LABELS[f.lead]}\n` +
    `Themes with the most support, strongest first (out of ${VOICES.length}):\n${f.shared.map(t => "- " + THEME_LABELS[t.theme] + ": " + t.voices).join("\n") || "- none has more than one: say plainly that the year is mixed"}\n` +
    (f.pull ? `Main tension: ${THEME_LABELS[f.pull[0].theme]} against ${THEME_LABELS[f.pull[1].theme]}\n` : "There is no strong tension this year.\n") +
    (f.pace ? PACE[f.pace] + "\n" : "Their birth time isn't known, so some of the detail is missing. Don't dwell on it.\n") +
    `Beside the year everyone shares:\n- strong for them but not for most people: ${names(f.differs.yours)}\n- strong for both: ${names(f.differs.both)}\n- strong for most people but not for them: ${names(f.differs.others)}\n` +
    "Sections already written:\n" + MONTH_SYSTEMS.map(s => "- " + systems[s.id]).join("\n") + "\n" +
    "Chapters and their months, with each month's strongest themes and how many voices they have:\n" + f.chapters.map((c, i) => `Chapter ${i + 1}. Themes: ${c.themes.map(t => THEME_LABELS[t]).join(", ")}\n` +
      MONTH_NAMES.slice(c.from - 1, c.to).map((m, k) => "  - " + m + ": " + strongest(c.from - 1 + k) + f.turning.filter(e => inMonth(e, c.from - 1 + k)).map(e => "; " + e.title).join("")).join("\n")).join("\n") + "\n" +
    "Turning points:\n" + f.turning.map((t, i) => `${i + 1}. ${t.title} (${MONTH_NAMES[new Date(t.at || t.day).getUTCMonth()]}${t.theme ? "; about " + THEME_LABELS[t.theme].toLowerCase() : ""})`).join("\n") + "\n" +
    "Strongest months per area of life:\n" + AREAS.map(a => "- " + a.id + " (" + a.label + "): " + (areaMonths(f.strip, a).map(m => MONTH_NAMES[m - 1]).join(", ") || "none stands out")).join("\n") + "\n\n" +
    "title: 2 to 7 words.\nsummary: 160 to 200 words in four short paragraphs separated by a blank line: the main theme, the tension, how the year unfolds, and how to approach it.\n" +
    "try: one small, concrete thing to do, 6 to 20 words.\n" +
    "chapterN_title: 2 to 5 words. chapterN: 45 to 65 words, naming only that chapter's own months.\n" +
    "turningN: one line of 8 to 18 words, in plain words, on what that turning point could bring. The birthday is a natural moment to look back and choose again.\n" +
    AREAS.map(a => a.id).join(", ") + ": 45 to 60 words each, mentioning the strongest months.\n" +
    "differs: 45 to 65 words on where their year differs from most people's, in plain words.",
    ["title", "summary", "try", ...f.chapters.flatMap((_, i) => ["chapter" + (i + 1) + "_title", "chapter" + (i + 1)]), ...f.turning.map((_, i) => "turning" + (i + 1)), ...AREAS.map(a => a.id), "differs"],
    out => checkPersonalSummary(f, shape(f, out)), { minor, onUsage }).then(out => shape(f, out));
}

// ─── Writing in the background ───────────────────────────────────────────────
// A year takes up to a minute or two to write, longer than a request should stay
// open, so it's a job the page asks after. Jobs live in memory for a day; parts
// already written are kept, so trying again only redoes what failed.
const jobs = new Map(), KEEP_MS = 864e5, MAX_JOBS = 300;
const keyOf = person => crypto.createHash("sha256").update(JSON.stringify(person)).digest("hex");

export function startWriting(person) {
  const key = keyOf(person), now = Date.now();
  for (const [k, j] of jobs) if (now - j.at > KEEP_MS || (jobs.size >= MAX_JOBS && j.status !== "writing")) jobs.delete(k);
  let job = jobs.get(key);
  if (!job) jobs.set(key, job = { id: crypto.randomUUID(), facts: personalFacts(person), systems: {}, used: { calls: 0, input: 0, output: 0 }, status: "new" });
  job.at = now;
  if (job.status === "writing" || job.status === "ready") return job;
  job.status = "writing"; job.error = null;
  job.over = run(job).then(() => { job.status = "ready"; }, err => { job.status = "failed"; job.error = err; })
    // Token counts only: what one of these costs to write.
    .then(() => console.log(`Personal forecast ${job.status}: ${job.used.calls} calls, ${job.used.input} tokens in, ${job.used.output} out, ${Math.round((Date.now() - now) / 1000)}s`));
  return job;
}

async function run(job) {
  const f = job.facts, onUsage = u => { job.used.calls++; job.used.input += u.input_tokens || 0; job.used.output += u.output_tokens || 0; };
  const parts = await Promise.allSettled(MONTH_SYSTEMS.filter(s => !job.systems[s.id]).map(async s => {
    job.systems[s.id] = f.systems[s.id].facts.length < ENOUGH ? thinText(s, f) : await writeSystem(s, f, onUsage);
  }));
  const failed = parts.find(p => p.status === "rejected");
  if (failed) throw failed.reason;
  job.text = { ...await writeSummary(f, job.systems, onUsage), systems: job.systems };
}

// The job for these details, if this server has one. Starts nothing.
export const writingFor = person => jobs.get(keyOf(person)) || null;
export const writingById = id => [...jobs.values()].find(j => j.id === id) || null;
export const progress = job => ({ id: job.id, status: job.status, done: Object.keys(job.systems).length + (job.text ? 1 : 0), of: MONTH_SYSTEMS.length + 1 });
// What the finished page needs.
export function finished(job) {
  const { months, weight, age, ...facts } = job.facts;
  return { ...progress(job), facts, text: job.text };
}
