import { lineAnswer } from "@/components/student/state";
import { shownText } from "@/lib/clean";
import { allFinds, describeInputs, exampleOf } from "@/lib/finds";
import type { ScoreRow } from "@/lib/server/storage";
import { evaluate, MACHINES, NUMBER_MACHINES, type BugClass, type Category, type MachineId } from "@/machines";

export interface TeacherBug {
  key: string;
  label: string;
  group: BugClass;
  /** Students whose app showed it. */
  saw: number;
  /** Students who called it Busted!. */
  busted: number;
}

/**
 * What /teacher shows for one class: counts, plus each student's code and
 * how many finds they have. No names, nicknames or session ids.
 */
export interface TeacherSummary {
  students: { code: string; finds: number; done: boolean }[];
  done: number;
  apps: { id: MachineId; name: string; icon: string; bugs: TeacherBug[] }[];
  talk: { icon: string; label: string; should: string | null; saw: number; busted: number; question: string } | null;
  totals: Record<BugClass, number> & { clsRight: number; clsTotal: number; firstTaps: number; lines: number };
}

const APPS: MachineId[] = [...NUMBER_MACHINES, "monster"];
const finds = (r: ScoreRow) => Object.values(r.stats?.found ?? {}).reduce((n, k) => n + (k?.length ?? 0), 0);

/** One row per student: someone who logged in twice today counts once (their fullest game). */
export function oneEach(rows: ScoreRow[]): ScoreRow[] {
  const best = new Map<string, ScoreRow>();
  for (const r of rows) {
    const key = r.student_code ?? r.session_id;
    const old = best.get(key);
    if (!old || finds(r) > finds(old) || (finds(r) === finds(old) && r.updated_at > old.updated_at)) best.set(key, r);
  }
  return [...best.values()];
}

/** Most missed first (saw it and let it go), then the one fewest busted. */
const missedFirst = (a: TeacherBug, b: TeacherBug) => b.saw - b.busted - (a.saw - a.busted) || a.busted - b.busted;

export function summarize(all: ScoreRow[], opts: { period: string | null; test?: boolean }): TeacherSummary {
  const rows = oneEach(all.filter((r) => r.stats && r.is_test === (opts.test ?? false) && (opts.period === null || r.class_period === opts.period)));
  const has = (r: ScoreRow, which: "seen" | "found", id: MachineId, key: string) => r.stats![which][id]?.includes(key) ?? false;
  const apps = APPS.map((id) => ({
    id,
    name: MACHINES[id].name,
    icon: MACHINES[id].icon,
    bugs: allFinds(id)
      .map(({ key, label, group, about }) => ({
        key,
        // The "didn't say" tag is beside it already: "Whether prices show cents".
        label: about ? about[0].toUpperCase() + about.slice(1) : label,
        group,
        saw: rows.filter((r) => has(r, "seen", id, key) || has(r, "found", id, key)).length,
        busted: rows.filter((r) => has(r, "found", id, key)).length,
      }))
      .sort(missedFirst),
  }));
  const sum = (f: (s: NonNullable<ScoreRow["stats"]>) => number) => rows.reduce((n, r) => n + f(r.stats!), 0);
  return {
    students: rows.map((r) => ({ code: r.student_code ?? "?", finds: finds(r), done: r.done === true })).sort((a, b) => a.code.localeCompare(b.code)),
    done: rows.filter((r) => r.done).length,
    apps,
    talk: talkAbout(apps),
    totals: {
      loud: sum((s) => s.classes.loud),
      silent: sum((s) => s.classes.silent),
      unspecified: sum((s) => s.classes.unspecified),
      clsRight: sum((s) => s.clsRight),
      clsTotal: sum((s) => s.clsTotal),
      firstTaps: sum((s) => s.firstTaps),
      lines: sum((s) => s.lines),
    },
  };
}

/**
 * The most-missed bug, the input that shows it and one question. AI choices
 * come last: nearly everyone sees prices with cents and few call it, so one
 * would win every day.
 */
function talkAbout(apps: TeacherSummary["apps"]): TeacherSummary["talk"] {
  const choice = (b: TeacherBug) => Number(b.key.startsWith("decided:"));
  const top = apps
    .flatMap((app) => app.bugs.map((b) => ({ ...b, app })))
    .filter((b) => b.saw > b.busted)
    .sort((a, b) => choice(a) - choice(b) || missedFirst(a, b))[0];
  if (!top) return null;
  const { id, name, icon } = top.app;
  const find = allFinds(id).find((f) => f.key === top.key)!;
  const typed = describeInputs(id, Object.fromEntries(Object.entries(find.example).map(([k, v]) => [k, v && shownText(v)])));
  const bug = find.about === null ? exampleOf(id, find.example, lineAnswer({ machine: id, kind: find.key as Category, inputs: find.example }).fix) : null;
  const said = bug?.said ?? shownText(evaluate(MACHINES[id], find.example, { today: new Date() }).buggy.text);
  const ask = {
    loud: "What should it say instead?",
    silent: "Who can explain why that's wrong?",
    unspecified: `The request didn't say ${find.about ?? "what to do with that"}. What would you want?`,
  }[find.group];
  return {
    icon,
    label: top.label,
    should: find.group === "unspecified" ? null : (bug?.should ?? null),
    saw: top.saw,
    busted: top.busted,
    question: `${name} said “${said}” for “${typed}”. ${ask}`,
  };
}
