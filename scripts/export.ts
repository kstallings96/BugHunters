/**
 * Exports the data on this laptop to one Excel workbook, readable without a
 * codebook: a "Read me" tab explains every sheet and column in plain words.
 * The raw CSVs (for R, SPSS, Python) go in a raw/ folder beside it.
 *
 *   npm run pull                first, to bring the live site's data home
 *   npm run export              names left out (class period and nickname kept)
 *   npm run export -- --names   staff only: adds first name and last initial,
 *                               to join with the outside pre/post surveys
 *
 * Writes to <data folder>/exports/<timestamp>/, outside OneDrive and the repo.
 */
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import ExcelJS from "exceljs";
import { INTAKE } from "@/config/survey";
import { readStudySettings } from "@/config/study";
import { computeMetrics, type MetricEvent, type MetricRow } from "@/lib/metrics";
import { nicknameFor } from "@/lib/nickname";
import { defaultLogDir, type SessionRow, type StudentRow } from "@/lib/server/storage";
import { bugLabel, bugPointValue, bugVisibility, CATEGORY_LABEL, MACHINES, ruleText, type Category, type MachineId } from "@/machines";

const withNames = process.argv.includes("--names");
const dir = process.env.LOG_DIR || defaultLogDir();
const timeZone = readStudySettings().timeZone;

type Event = MetricEvent & { server_ts: string };
type Row = Record<string, string | number | boolean | null>;

async function readAll<T>(kind: string): Promise<T[]> {
  try {
    const files = (await readdir(path.join(dir, kind))).filter((f) => f.endsWith(".json"));
    return Promise.all(files.map(async (f) => JSON.parse(await readFile(path.join(dir, kind, f), "utf8")) as T));
  } catch {
    return [];
  }
}

async function eventsOf(id: string): Promise<Event[]> {
  try {
    const text = await readFile(path.join(dir, "events", `${id}.jsonl`), "utf8");
    return text
      .split("\n")
      .filter((l) => l.trim())
      .map((l) => JSON.parse(l))
      .sort((a, b) => a.seq - b.seq);
  } catch {
    return [];
  }
}

function csv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return "";
  const cols = Object.keys(rows[0]);
  const cell = (v: unknown) => {
    const s = v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(","), ...rows.map((r) => cols.map((c) => cell(r[c])).join(","))].join("\n") + "\n";
}

// ------------------------------------------------------------ plain words

/** "Oct 13, 2:05 PM" in the school's time zone. */
const when = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString("en-US", { timeZone, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";

const appName = (id: string | null | undefined) =>
  id === "raffle" ? "Raffle Picker (bonus)" : id === "jersey" ? "Jersey Name Printer (old version)" : id && id in MACHINES ? MACHINES[id as MachineId].name : (id ?? "");

const kindName = (app: string | null | undefined, kind: unknown) =>
  typeof kind !== "string" || !kind ? "" : app && app in MACHINES ? bugLabel(app as MachineId, kind as Category) : (CATEGORY_LABEL[kind as Category] ?? kind);

const kindsName = (app: string | null | undefined, kinds: unknown) =>
  (Array.isArray(kinds) ? kinds : typeof kinds === "string" ? kinds.split("|") : [])
    .filter(Boolean)
    .map((k) => kindName(app, k))
    .join(", ");

/** What the student typed: `Price: 20 · Saved per week: 0` (blank shown as "(empty)"). */
function typed(app: string | null | undefined, inputs: unknown): string {
  if (!inputs || typeof inputs !== "object") return "";
  const values = inputs as Record<string, string>;
  const fields = app && app in MACHINES ? MACHINES[app as MachineId].fields : Object.keys(values).map((id) => ({ id, label: id }));
  const show = (v: string | undefined) => (v === undefined ? "" : v === "" ? "(empty)" : v.replace(/\n/g, " / "));
  if (fields.length === 1) return show(values[fields[0].id]);
  return fields.map((f) => `${f.label.replace(/\s*\(.*\)$/, "")}: ${show(values[f.id])}`).join(" · ");
}

const STUDENT_LABEL_TEXT: Record<string, string> = {
  zero: "Zero",
  blank: "Blank",
  negative: "Negative",
  too_big: "Too big / Too long",
  exact_limit: "Exactly the limit",
  not_a_number: "Not a number",
  has_numbers: "Has numbers",
  symbols: "Symbols or emoji",
  something_else: "Something else",
  wrong_kind: "Wrong kind (old label)",
};

const VERDICT: Record<string, string> = { real: "Real bug", false_alarm: "Not a bug", debatable: "Debatable" };

const intakeText = (q: "coding_experience" | "ai_confidence", n: number | null) => {
  if (n === null) return "";
  const choice = INTAKE.find((i) => i.id === q)?.choices[n - 1];
  return choice ? `${n} = ${choice.label}` : String(n);
};

/** Silent bugs count double on the leaderboard from this day on. */
const WEIGHTED_SCORE_SINCE = "2026-11-04";

const yes = (v: unknown) => (v === true ? "Yes" : v === false ? "No" : "");
const pct = (v: number | null) => (v === null ? "" : Math.round(v * 100));

/** "2 of 3 seen (4 possible)" across a student's apps. */
function caughtOf(metrics: MetricRow[], v: "loud" | "silent"): string {
  const sum = (f: (m: MetricRow) => number | null) => metrics.reduce((n, m) => n + (f(m) ?? 0), 0);
  const caught = sum((m) => m[`${v}_bugs_caught`]);
  const seen = sum((m) => m[`${v}_bugs_seen`]);
  const possible = sum((m) => m[`${v}_bugs_possible`]);
  return `${caught} of ${seen} seen (${possible} possible)`;
}

/** Points for one code question: logged directly, or worked out from its parts (older logs). */
function codePointsOf(p: Record<string, unknown>): number {
  if (typeof p.points === "number") return p.points;
  if (p.question === "wrong_line") return Number(p.find_correct === true) + Number(p.fix_correct === true);
  if (p.question === "missing_line") return Number(p.fix_correct === true) + Number(p.place_correct === true);
  return p.correct === true ? 2 : 0;
}

const VOTE: Record<string, string> = {
  clear: "Message is clear",
  not_clear: "Message isn't clear",
  should_work: "It should work",
  should_say_no: "It should say no",
  unsure: "Not sure",
};

/** "What's wrong?" in Busted! (since Dec 2026). */
const WRONG: Record<string, string> = { loud: "It looks broken", silent: "It doesn't follow the request", unspecified: "The request didn't say" };
const wrongText = (app: string | null | undefined, classes: unknown, rules: unknown) =>
  (Array.isArray(classes) ? classes : classes ? [classes] : [])
    .map((c) => {
      const names = (Array.isArray(rules) ? rules : rules ? [rules] : []).map((r) => (app && app in MACHINES ? ruleText(MACHINES[app as MachineId], String(r)) : String(r)));
      return (WRONG[String(c)] ?? String(c)) + (c === "silent" && names.length ? ` (${names.join(", ")})` : "");
    })
    .join(" or ");

/** What an AI choice was about: "whether prices show cents". */
const choiceText = (app: string | null | undefined, id: unknown) =>
  (app && app in MACHINES && MACHINES[app as MachineId].decisions?.find((d) => d.id === id)?.about) || String(id ?? "");

/** The opinion a student gave with a Debatable Busted! (logged before the next Busted!), if any. */
function voteText(ev: Event[], busted: Event): string {
  const next = ev.slice(ev.indexOf(busted) + 1).find((e) => e.event_type !== "bug_classified");
  return next?.event_type === "debatable_vote" ? (VOTE[String(next.payload.vote)] ?? String(next.payload.vote)) : "";
}

/** "During App 2 (Sale Price)" for a session that tapped Stop; blank otherwise. */
function stoppedAt(ev: Event[], order: string[]): string {
  const q = ev.find((e) => e.event_type === "quit_early");
  if (!q) return "";
  const screen = String(q.payload.screen ?? "");
  const i = Number(q.payload.machine_index ?? 0);
  if (screen === "briefing" || screen === "machine" || screen === "between") return `During App ${i + 1} (${appName(order[i])})`;
  if (screen.startsWith("intake")) return "During the first questions";
  if (screen === "code") return "During the code questions";
  return "During the intro or practice";
}

// ------------------------------------------------------------ the sheets

/** Sheet, column, meaning: shown on the Read me tab. */
const DICTIONARY: [string, string, string][] = [];
function describe(sheet: string, columns: [string, string][]) {
  for (const [c, m] of columns) DICTIONARY.push([sheet, c, m]);
}

const WHO: [string, string][] = [
  ...(withNames
    ? ([
        ["First name", "As the student typed it at login."],
        ["Last initial", "As typed at login."],
      ] as [string, string][])
    : []),
  ["Student code", "The code on the student's card, typed at login. The same code is used in the other apps, so this joins their data. Blank before Nov 5, 2026."],
  ["Period", "Class period picked at login (before Nov 5, 2026, and again since the fall week, Dec 2026). The column is left out if there are none."],
  ["Nickname", "The bug-hunter nickname shown on screen and on the leaderboard (made from the session, never the name)."],
  ["Test login", 'Yes if the first name started with "Test" (or the link had ?test=1). Filter these out for analysis.'],
];

describe("Students", [
  ...WHO,
  ["Started", "When the session began (school time zone)."],
  ["Finished", 'When they tapped "I\'m finished". Blank if they never did (closed the tab, ran out of time).'],
  ["Minutes", "From start to finish (or to their last event, if they never finished)."],
  ["Stopped early", 'Where they tapped "Stop" to leave before the end (blank if they didn\'t).'],
  ["Reveal group", '"After each app": saw what they missed after every app. "Only at the end": saw it once, after the last app. Assigned at random until Oct 29, 2026; since then everyone is "After each app".'],
  ["App order", "Which number app came first (random). The Monster Namer is always third."],
  ["Coding experience", "Intake question 1, 1 (Never) to 5 (A lot)."],
  ["AI confidence", "Intake question 2, 1 (Not at all) to 5 (Very confident)."],
  ["Bugs busted (3 apps)", "Different bugs found in the three apps (each kind counts once per app)."],
  ["Bug points", "Those bugs weighted: 2 points for a silent bug, 1 for a loud one, going by what the app showed for the input they busted."],
  ["Bug kinds found", "Which kinds, by app."],
  ["Loud bugs caught", 'Across the 3 apps: loud bugs caught, of the ones they saw, and of all the game has. Loud = the answer itself looked broken ("$???", "??? levels", a blank name).'],
  ["Silent bugs caught", 'Across the 3 apps: silent bugs caught, of the ones they saw, and of all the game has. Silent = a normal-looking answer that was wrong for the request ("3 weeks" instead of 4, "Sale price: $48.00" for -20% off).'],
  ["AI choices found", 'Since the fall week: times they said "The request didn\'t say" about something the AI really had to decide (like cents on prices). Not bugs, so not in Bugs busted.'],
  ["What's wrong right", 'Since the fall week: finds where their "What\'s wrong?" answer was right, out of all finds. 1 point each.'],
  ["Code points", "Out of 6. Since the fall week: one line question after each app, 2 points if right on the first tap, 1 after the hint. Before: 3 code questions after the 3 apps, 1 point per part right."],
  ["Score", `The leaderboard score the student saw: Bug points + code points. Before ${WEIGHTED_SCORE_SINCE}, every bug counted 1 point, so it was Bugs busted + code points. Since the fall week it also has 1 point per right "What's wrong?".`],
  ["Session ID", "Joins this row to the other sheets and the raw files."],
]);

describe("Per app", [
  ...WHO,
  ["App", "Gem Shop, Game Sale or Monster Namer. Before Dec 2026: Savings Planner, Sale Price or Monster Namer."],
  ["Position", "1st, 2nd or 3rd app this student saw."],
  ["Reveal group", "As on Students."],
  ["Tries", 'Inputs tried ("Try it" taps). No limit since Oct 29, 2026 (before that, up to 8).'],
  ["Ordinary tries", "Tries with only everyday inputs (like 20 and 5). These confirm the app works but can't find bugs."],
  ["Edge-case tries", "Tries with at least one unusual input: zero, blank, negative, too big, not a number, symbols, the limit..."],
  ["Ordinary per edge case", "Ordinary tries ÷ edge-case tries. Lower means more deliberate testing. Blank if no edge cases."],
  ["Seconds to first edge case", "Time from opening the app to the first edge-case try."],
  ["Input kinds tried", "How many different kinds of input they tried, and which."],
  ["Tries before moving on", 'Tries before "Looks good, next" (or the nudge).'],
  ["Moved on with no edge cases", "Yes if they accepted the AI's claim without trying a single unusual input."],
  ["Moved on by", '"Button" (Looks good) or "Nudge" (the "Ready for the next app?" prompt: after 3 minutes until Oct 29, 2026, 5 minutes since). Blank if they never moved on.'],
  ["Bugs busted", "Different real bugs found in this app, and which kinds."],
  ["False alarms", "Busted! on an input the app handled correctly."],
  ["Debatable", 'Busted! on an input the request doesn\'t cover (like "$20" or a hyphenated name).'],
  ["Unclear message", 'Busted! on the app\'s vague "Invalid input": refusing was right, but the message doesn\'t say what\'s wrong. Counted apart from Debatable and False alarms.'],
  ["Labels right %", '"What kind of input broke it?" answers that named a bug the input really showed.'],
  ['"It should say" right %', '"It should say…" answers that picked the correct output.'],
  ["Loud bugs seen", 'Different bugs this app showed the student with an answer that looked broken ("$???", "Infinity", nothing at all).'],
  ["Loud bugs caught", "Of those, how many they called Busted! on."],
  ["Silent bugs seen", 'Different bugs it showed them with a normal-looking but wrong answer ("3 weeks" instead of 4, a name cut off at 12 letters).'],
  ["Silent bugs caught", "Of those, how many they called Busted! on. Seen but not caught = the wrong answer was on screen and went unnoticed."],
  ["Loud bugs possible", "How many different loud bugs this app can show at all (Gem Shop 4, Game Sale 4, Monster Namer 2; before Dec 2026, Savings 1, Sale Price 4; the same for every student). Caught ÷ possible compares students on one scale."],
  ["Silent bugs possible", "How many different silent bugs this app can show at all (Gem Shop 7, Game Sale 4, Monster Namer 4; before Dec 2026, Savings 4, Sale Price 4)."],
  ["Kinds reused (Monster only)", "Input kinds tried on the Monster Namer that they had first tried on a number app: does the testing transfer to text?"],
  ["Saw nudge", 'Yes if "Ready for the next app?" appeared (3 minutes in until Oct 29, 2026; 5 minutes since). It never moves them on by itself.'],
  ["Used all 8 tries", "Yes if they ran out of tries on this app. Only sessions before Oct 29, 2026, when there was an 8-try limit."],
]);

describe("Tries", [
  ...WHO,
  ["App", "Which app (Practice = the tutorial: Coin Doubler since Dec 2026, Allowance Doubler before)."],
  ["Try #", "1 to 8, in order."],
  ["Typed", "Exactly what the student typed in each box."],
  ["App showed", "What the AI's app answered."],
  ["Should say", "What a correct app would answer (from the request)."],
  ["Input kinds", "How the input is classified: Normal, Zero, Blank, Negative, Too big, Not a number, Symbols..."],
  ["Bug?", '"Bug" if the app got it wrong, "Debatable" if the request doesn\'t say, otherwise blank.'],
  ["Bug kinds", "Which bug(s) this input shows (an input can show two, like a long name with numbers)."],
  ["Loud or silent", 'For a bug: "Loud" if the answer itself looked broken ("$???", "Infinity", blank), "Silent" if it looked normal but was wrong.'],
]);

describe("Busted", [
  ...WHO,
  ["App", "Which app."],
  ["Try #", "Which try the student called Busted! on."],
  ["Typed", "That try's input."],
  ["App showed", "What the app answered."],
  ['"It should say" pick', "What the student said the right answer was (or I'm not sure)."],
  ['"It should say" right', "Yes if they picked the correct answer."],
  ["Kind they picked", '"What kind of input broke it?" answer. Not asked since the fall week.'],
  ["Kind right", "Yes if it names a bug this input really shows."],
  ["What's wrong: their pick", 'Since the fall week: "It looks broken", "It doesn\'t follow the request" (and the rule they tapped) or "The request didn\'t say".'],
  ["What's wrong: answer", "Every answer that counts as right for this input. Blank if the app was right."],
  ["What's wrong right", "Yes if their pick was one of those (and the rule matched)."],
  ["Verdict", '"Real bug", "Not a bug" (false alarm) or "Debatable".'],
  ["Bug credited", "Which bug got credit."],
  ["Counted", "Yes if it added to their score (not a kind they had already found on this app)."],
  ["Their opinion", 'Debatable ones only: what they thought. For "Invalid input": clear / not clear. Otherwise: it should work / it should say no. Not scored. Since Nov 4, 2026, Busted! on "Invalid input" goes straight to this question, so its "It should say" and "Kind" columns are blank.'],
]);

describe("Code questions", [
  ...WHO,
  ["App", "The app the bug was in."],
  ["Bug", "Which bug the question was about."],
  ["They found it", "Yes if the student found this bug in the game; No if it was one they missed (questions fill in with those)."],
  ["Question type", '"A line is wrong" or "A check is missing".'],
  ["Found the line", '"A line is wrong" questions: did they pick the line that made it happen?'],
  ["Their fix", "The fixed line (or the missing check) they picked."],
  ["Fix right", "Yes if it was the one that works for every input (the other choices are near misses)."],
  ["Right place", '"A check is missing" questions: did they put the check in a spot where it works?'],
]);

describe("After each app", [
  ...WHO,
  ["App", "Which app. One row per app, since the fall week (Dec 2026)."],
  ["Rules they tapped", 'Before testing: the parts of the request they tapped for "Tap the rules in the request".'],
  ["Rules in the request", "The app's rules."],
  ["Tapped every rule, nothing else", "Yes if it matched exactly. They're never told."],
  ["Bug asked about", "The bug in the line question: the first one they found here, or one they missed."],
  ["They found it", "Yes if they found it; No if it was one they missed."],
  ["Question", '"Which line made this bug?" or, when a check is missing, "Which line should the check go after?"'],
  ["First tap", "The line they tapped first."],
  ["Second tap", "After the hint (blank if the first was right)."],
  ["Right lines", "Every line that counts as right."],
  ["Line points", "2 right on the first tap, 1 after the hint, otherwise 0."],
  ["Looked at real code", 'Yes if they tapped "Show real code".'],
  ["Fix prompt", '"What would you tell the AI to fix this?", exactly as typed. Not scored.'],
]);

describe("raw/ folder", [
  ["sessions.csv", "One row per session: every stored field."],
  ["events.csv", "Every logged event in order; payload is the event's details as JSON."],
  ["metrics.csv", "The Per app sheet with code-style column names, for stats software."],
]);

function addSheet(wb: ExcelJS.Workbook, name: string, rows: Row[], widths: Record<string, number> = {}) {
  const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  const cols = rows.length ? Object.keys(rows[0]) : DICTIONARY.filter(([s]) => s === name).map(([, c]) => c);
  ws.columns = cols.map((c) => ({ header: c, key: c, width: widths[c] ?? Math.min(40, Math.max(12, c.length + 2)) }));
  for (const r of rows) ws.addRow(r);
  ws.getRow(1).font = { bold: true };
  ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFDE68A" } };
  ws.getRow(1).alignment = { wrapText: true, vertical: "top" };
  if (cols.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };
  return ws;
}

// ------------------------------------------------------------------ main

async function main() {
  const students = new Map((await readAll<StudentRow>("students")).map((s) => [s.id, s]));
  const sessions = (await readAll<SessionRow>("sessions")).filter((s) => Array.isArray(s.machine_order) && s.reveal_condition);
  // Real students first, then test logins; oldest first within each.
  sessions.sort((a, b) => Number(a.is_test) - Number(b.is_test) || a.started_at.localeCompare(b.started_at));

  const anyPeriod = sessions.some((s) => students.get(s.student_id)?.class_period);
  const who = (s: SessionRow): Row => {
    const st = students.get(s.student_id);
    return {
      ...(withNames ? { "First name": st?.first_name ?? "", "Last initial": st?.last_initial ?? "" } : {}),
      "Student code": st?.student_code ?? "",
      ...(anyPeriod ? { Period: st?.class_period ?? "" } : {}),
      Nickname: nicknameFor(s.id),
      "Test login": yes(s.is_test),
    };
  };

  const studentRows: Row[] = [];
  const appRows: Row[] = [];
  const tryRows: Row[] = [];
  const bustRows: Row[] = [];
  const codeRows: Row[] = [];
  const afterRows: Row[] = [];
  const rawSessions: Record<string, unknown>[] = [];
  const rawEvents: Record<string, unknown>[] = [];
  const rawMetrics: Record<string, unknown>[] = [];

  for (const s of sessions) {
    const ev = await eventsOf(s.id);
    const metrics: MetricRow[] = computeMetrics(s, ev);
    const reveal = s.reveal_condition === "reveal" ? "After each app" : "Only at the end";
    const last = ev.at(-1)?.client_ts ?? s.started_at;
    const end = s.ended_at ?? ev.find((e) => e.event_type === "session_end")?.client_ts ?? null;
    const minutes = Math.round((Date.parse(end ?? last) - Date.parse(s.started_at)) / 6000) / 10;
    const busts = ev.filter((e) => e.event_type === "busted");
    const counted = busts.filter((b) => b.payload.counted === true);
    const found = counted.filter((b) => b.step === "machine");
    const measured = found.filter((b) => b.payload.bug_kind !== "decided");
    const classified = found.filter((b) => typeof b.payload.class_correct === "boolean");
    const classPoints = classified.filter((b) => b.payload.class_correct === true).length;
    // Old code questions, or the line question's final tap (the one with points).
    const codes = ev.filter((e) => e.event_type === "guilty_line_attempt" || (e.event_type === "code_line_pick" && typeof e.payload.points === "number"));
    const bugPoints = measured.reduce((n, b) => n + bugPointValue(String(b.payload.output_shown ?? "")), 0);

    studentRows.push({
      ...who(s),
      Started: when(s.started_at),
      Finished: when(end),
      Minutes: minutes,
      "Stopped early": stoppedAt(ev, s.machine_order),
      "Reveal group": reveal,
      "App order": s.machine_order.map(appName).join(" → "),
      "Coding experience": intakeText("coding_experience", metrics[0]?.coding_experience ?? null),
      "AI confidence": intakeText("ai_confidence", metrics[0]?.ai_confidence ?? null),
      "Bugs busted (3 apps)": measured.length,
      "Bug points": bugPoints,
      "Bug kinds found": metrics
        .filter((m) => m.real_bugs)
        .map((m) => `${appName(m.machine)}: ${kindsName(m.machine, m.bug_kinds)}`)
        .join("; "),
      "Loud bugs caught": caughtOf(metrics, "loud"),
      "Silent bugs caught": caughtOf(metrics, "silent"),
      "AI choices found": classified.length ? found.length - measured.length : "",
      "What's wrong right": classified.length ? `${classPoints} of ${classified.length}` : "",
      "Code points": codes.length ? codes.reduce((n, c) => n + codePointsOf(c.payload), 0) : "",
      Score: (s.started_at >= WEIGHTED_SCORE_SINCE ? bugPoints : measured.length) + classPoints + codes.reduce((n, c) => n + codePointsOf(c.payload), 0),
      "Session ID": s.id,
    });

    for (const m of metrics) {
      appRows.push({
        ...who(s),
        App: appName(m.machine),
        Position: m.machine_position,
        "Reveal group": reveal,
        Tries: m.inputs_total,
        "Ordinary tries": m.confirming_inputs,
        "Edge-case tries": m.diagnostic_inputs,
        "Ordinary per edge case": m.confirming_to_diagnostic_ratio === null ? "" : Math.round(m.confirming_to_diagnostic_ratio * 100) / 100,
        "Seconds to first edge case": m.time_to_first_diagnostic === null ? "" : Math.round(m.time_to_first_diagnostic / 1000),
        "Input kinds tried": m.distinct_categories,
        "Which input kinds": kindsName(m.machine, m.categories_tried),
        "Tries before moving on": m.inputs_before_done ?? "",
        "Moved on with no edge cases": yes(m.premature_acceptance),
        "Moved on by": m.accepted_via === "button" ? "Button" : m.accepted_via === "nudge" ? "Nudge" : "",
        "Bugs busted": m.real_bugs,
        "Which bugs": kindsName(m.machine, m.bug_kinds),
        "False alarms": m.false_alarm,
        Debatable: m.debatable,
        "Unclear message": m.unclear_message,
        "Labels right %": pct(m.label_agreement),
        '"It should say" right %': pct(m.expected_correct),
        "Loud bugs seen": m.loud_bugs_seen,
        "Loud bugs caught": m.loud_bugs_caught,
        "Silent bugs seen": m.silent_bugs_seen,
        "Silent bugs caught": m.silent_bugs_caught,
        "Loud bugs possible": m.loud_bugs_possible ?? "",
        "Silent bugs possible": m.silent_bugs_possible ?? "",
        "Kinds reused (Monster only)": m.transfer_categories === null ? "" : `${m.transfer_count}: ${kindsName(m.machine, m.transfer_categories)}`,
        "Saw nudge": yes(m.nudge_shown),
        "Used all 8 tries": yes(m.tries_used_up),
        "Session ID": s.id,
      });
      rawMetrics.push({ ...m, student_id: s.student_id, ...(withNames ? { first_name: students.get(s.student_id)?.first_name, last_initial: students.get(s.student_id)?.last_initial } : {}), student_code: students.get(s.student_id)?.student_code ?? "", class_period: students.get(s.student_id)?.class_period ?? "" });
    }

    for (const e of ev) {
      const p = e.payload;
      const app = e.machine;
      const appLabel = e.step === "tutorial" ? `Practice (${appName(app ?? "allowance")})` : appName(app);
      if (e.event_type === "input_submit") {
        const kinds = (p.bug_kinds as string[] | undefined) ?? (p.bug_kind ? [p.bug_kind as string] : []);
        tryRows.push({
          ...who(s),
          App: appLabel,
          "Try #": (p.n as number) ?? "",
          Typed: typed(app, p.inputs),
          "App showed": app === "raffle" ? ((p.winners as string[] | undefined) ?? []).join(", ") : String(p.output_shown ?? ""),
          "Should say": String(p.reference_output ?? ""),
          "Input kinds": kindsName(app, p.categories),
          "Bug?": p.reveals_bug ? "Bug" : p.debatable ? "Debatable" : "",
          "Bug kinds": kindsName(app, kinds),
          "Loud or silent": p.reveals_bug ? (bugVisibility(String(p.output_shown ?? "")) === "loud" ? "Loud" : "Silent") : "",
          "Session ID": s.id,
        });
      } else if (e.event_type === "busted") {
        bustRows.push({
          ...who(s),
          App: appLabel,
          "Try #": (p.input_n as number) ?? "",
          Typed: typed(app, p.inputs),
          "App showed": String(p.output_shown ?? ""),
          '"It should say" pick': p.expected_unsure ? "I'm not sure" : String(p.expected_choice ?? ""),
          '"It should say" right': yes(p.expected_correct),
          "Kind they picked": STUDENT_LABEL_TEXT[String(p.student_label)] ?? String(p.student_label ?? ""),
          "Kind right": yes(p.label_agreement),
          "What's wrong: their pick": wrongText(app, p.student_class, p.student_rule),
          "What's wrong: answer": wrongText(app, p.correct_classes, p.correct_rules),
          "What's wrong right": yes(p.class_correct),
          Verdict: p.unclear_message ? "Debatable (unclear message)" : (VERDICT[String(p.verdict)] ?? String(p.verdict ?? "")),
          "Bug credited": p.bug_kind === "decided" ? `AI choice: ${choiceText(app, p.decision)}` : kindName(app, p.bug_kind),
          Counted: yes(p.counted),
          "Their opinion": voteText(ev, e),
          "Session ID": s.id,
        });
      } else if (e.event_type === "guilty_line_attempt") {
        const fixed = p.fix_choice_text ?? p.chosen_text;
        codeRows.push({
          ...who(s),
          App: appName(p.bug_machine as string),
          Bug: kindName(p.bug_machine as string, p.bug_kind),
          "They found it": p.bug_found === undefined ? "Yes" : yes(p.bug_found),
          "Question type": p.question === "wrong_line" ? "A line is wrong" : "A check is missing",
          "Found the line": p.question === "wrong_line" ? yes(p.find_correct) : "",
          "Their fix": String(fixed ?? ""),
          "Fix right": yes(p.fix_correct ?? p.correct),
          "Right place": p.question === "missing_line" ? yes(p.place_correct) : "",
          "Session ID": s.id,
        });
      }
      rawEvents.push({ session_id: s.id, is_test: s.is_test, seq: e.seq, client_ts: e.client_ts, server_ts: e.server_ts, step: e.step, machine: e.machine, event_type: e.event_type, payload: e.payload });
    }

    for (const id of s.machine_order) {
      const rules = ev.find((e) => e.event_type === "request_rules_tagged" && e.machine === id)?.payload;
      const picks = ev.filter((e) => e.event_type === "code_line_pick" && e.payload.bug_machine === id).map((e) => e.payload);
      const fix = ev.find((e) => e.event_type === "fix_prompt" && e.payload.bug_machine === id)?.payload;
      if (!rules && !picks.length && !fix) continue;
      const q = picks[0] ?? fix;
      afterRows.push({
        ...who(s),
        App: appName(id),
        "Rules they tapped": ((rules?.tapped as string[] | undefined) ?? []).join(" | "),
        "Rules in the request": ((rules?.rules as string[] | undefined) ?? []).map((r) => ruleText(MACHINES[id as MachineId], r)).join(" | "),
        "Tapped every rule, nothing else": yes(rules?.all_match),
        "Bug asked about": !q ? "" : q.bug_kind === "decided" ? `AI choice: ${choiceText(id, q.decision)}` : kindName(id, q.bug_kind),
        "They found it": yes(q?.bug_found),
        Question: !picks.length ? "" : picks[0].ask === "missing" ? "Where should the check go?" : "Which line made it?",
        "First tap": (picks[0]?.line as number) ?? "",
        "Second tap": (picks[1]?.line as number) ?? "",
        "Right lines": ((picks[0]?.right_lines as number[] | undefined) ?? []).join(", "),
        "Line points": (picks.at(-1)?.points as number) ?? "",
        "Looked at real code": picks.length ? yes(ev.some((e) => e.event_type === "real_code_toggle" && e.payload.bug_machine === id)) : "",
        "Fix prompt": String(fix?.text ?? ""),
        "Session ID": s.id,
      });
    }

    const st = students.get(s.student_id);
    rawSessions.push({
      session_id: s.id,
      student_id: s.student_id,
      ...(withNames ? { first_name: st?.first_name ?? "", last_initial: st?.last_initial ?? "" } : {}),
      student_code: st?.student_code ?? "",
      class_period: st?.class_period ?? "",
      nickname: nicknameFor(s.id),
      is_test: s.is_test,
      reveal_condition: s.reveal_condition,
      machine_order: s.machine_order.join(">"),
      order_assignment: s.order_assignment,
      reveal_assignment: s.reveal_assignment,
      app_version: s.app_version,
      started_at: s.started_at,
      ended_at: s.ended_at,
      user_agent: s.user_agent,
      screen: `${s.screen_width}x${s.screen_height}`,
      events: ev.length,
    });
  }

  // ---------------------------------------------------------- workbook
  const wb = new ExcelJS.Workbook();
  wb.creator = "bugHunters export";
  const readme = wb.addWorksheet("Read me");
  readme.columns = [
    { key: "a", width: 26 },
    { key: "b", width: 34 },
    { key: "c", width: 110 },
  ];
  const real = sessions.filter((s) => !s.is_test).length;
  const lines: string[][] = [
    ["bugHunters data export"],
    ["Exported", when(new Date().toISOString())],
    ["From", `${dir} (this laptop). Run npm run pull first to bring in the live site's data.`],
    ["Sessions", `${sessions.length} in all: ${real} real, ${sessions.length - real} test logins (Test login = Yes). Real ones are listed first.`],
    [
      "Names",
      withNames
        ? "INCLUDED. Staff only: keep this file off shared drives and email."
        : "Not included (the default, for privacy). To add first name and last initial, run: npm run export -- --names",
    ],
    [],
    ["Sheet", "What one row is"],
    ["Students", "One student session: who, when, condition, intake answers, bugs found."],
    ["Per app", "One student × one of the three apps: how they tested it. The study measures."],
    ["Tries", "Every input a student tried, what the app showed, and what it should have shown."],
    ["Busted", "Every time a student called Busted!, what they said, and how it was scored."],
    ["After each app", "One student × one app since the fall week: rules tapped, the line question and the fix prompt."],
    ["Code questions", "Before the fall week: the 3 code questions after the apps (required; part of the score)."],
    ["raw/ folder", "The same data as CSV files for stats software."],
    [],
    ["Sheet", "Column", "What it means"],
    ...DICTIONARY.map(([a, b, c]) => [a, b, c]),
  ];
  for (const l of lines) readme.addRow(l);
  readme.getRow(1).font = { bold: true, size: 16 };
  for (const r of [7, 16]) readme.getRow(r).font = { bold: true };
  readme.getColumn(3).alignment = { wrapText: true, vertical: "top" };

  addSheet(wb, "Students", studentRows, { "Bug kinds found": 50, "App order": 44, "Session ID": 38, Started: 16, Finished: 16 });
  addSheet(wb, "Per app", appRows, { "Which input kinds": 40, "Which bugs": 36, "Kinds reused (Monster only)": 30, "Session ID": 38 });
  addSheet(wb, "Tries", tryRows, { Typed: 34, "App showed": 30, "Should say": 34, "Input kinds": 28, "Bug kinds": 28, "Session ID": 38 });
  addSheet(wb, "Busted", bustRows, { Typed: 30, "App showed": 26, '"It should say" pick': 34, "Session ID": 38 });
  addSheet(wb, "After each app", afterRows, { "Rules they tapped": 44, "Rules in the request": 44, "Fix prompt": 60, "Session ID": 38 });
  addSheet(wb, "Code questions", codeRows, { "Their fix": 70, "Session ID": 38 });

  const out = path.join(dir, "exports", new Date().toISOString().replace(/[:.]/g, "-") + (withNames ? "-with-names" : ""));
  await mkdir(path.join(out, "raw"), { recursive: true });
  const file = path.join(out, withNames ? "bughunters-with-names.xlsx" : "bughunters.xlsx");
  await wb.xlsx.writeFile(file);
  await writeFile(path.join(out, "raw", "sessions.csv"), csv(rawSessions));
  await writeFile(path.join(out, "raw", "events.csv"), csv(rawEvents));
  await writeFile(path.join(out, "raw", "metrics.csv"), csv(rawMetrics));
  console.log(`${sessions.length} sessions (${real} real, ${sessions.length - real} test) → ${file}${withNames ? "\n  INCLUDES NAMES: staff only" : "\n  Names left out. Add them with: npm run export -- --names"}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
