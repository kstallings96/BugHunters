import type { BustedBug, Progress, Step } from "@/lib/types";
import { bugPointValue, decisionFor, evaluate, MACHINES } from "@/machines";
import type { BugClass, Category, Inputs, MachineId, Output } from "@/machines/types";

/** Screens in order. Each maps to a logged `step`. */
export type Screen =
  | "intake_coding"
  | "intake_ai"
  | "intro"
  | "tutorial"
  | "ready"
  | "briefing"
  | "machine"
  | "between"
  | "end"
  /**
   * Code questions after the three apps (until Dec 2026). Now each app's
   * reveal asks one, so no game goes here; kept so older saved games load.
   */
  | "code";

export const STEP_OF: Record<Screen, Step> = {
  intake_coding: "intake",
  intake_ai: "intake",
  intro: "intro",
  tutorial: "tutorial",
  ready: "intro",
  briefing: "briefing",
  machine: "machine",
  between: "reveal",
  end: "end",
  code: "code",
};

/** One "Try it" on a machine. */
export interface Try {
  n: number;
  inputs: Inputs;
  output: Output;
  /** What the machine should have said (reference version). */
  correct: string;
  categories: Category[];
  revealsBug: boolean;
  bugKind: Category | null;
  /** Every bug this input shows (absent on tries saved before it existed). */
  bugKinds?: Category[];
  debatable: boolean;
  /** The app refused in its own words where refusing is right (absent on older tries). */
  unclearMessage?: boolean;
}

export interface GameState {
  screen: Screen;
  screenEnteredAt: number;
  /** 0–2 into the session's machine order. */
  machineIndex: number;
  machineStartedAt: number;
  tries: Partial<Record<MachineId, Try[]>>;
  /** Real bugs busted, one per kind per machine (the counter). */
  busted: BustedBug[];
  nudged: Partial<Record<MachineId, boolean>>;
  /** Points per code question (1 per part right), by question number. */
  codeScores: number[];
  guiltyIndex: number;
  /** Practice bugs busted, by kind (never scored; absent on games saved before it existed). */
  practiceFound?: Category[];
  /** Rules tapped in each app's request before testing (underlined while testing). */
  rulesTagged?: Partial<Record<MachineId, string[]>>;
  /** "Which line made this bug?" after each app: points (2 first tap, 1 after the hint, 0). */
  codePicks?: Partial<Record<MachineId, number>>;
  /** Apps whose line question was right on the first tap (for the teacher view). */
  firstTaps?: MachineId[];
  /** Where the student is on the screen after an app: what was hiding → which line → fix prompt. */
  betweenStage?: BetweenStage;
}

export type BetweenStage = "reveal" | "line" | "fix";

export function newGame(now = Date.now()): GameState {
  return {
    screen: "intake_coding",
    screenEnteredAt: now,
    machineIndex: 0,
    machineStartedAt: now,
    tries: {},
    busted: [],
    nudged: {},
    codeScores: [],
    guiltyIndex: 0,
  };
}

/** Rebuilds a game from the server's record when a student chose "Keep going". */
export function gameFromProgress(p: Progress, now = Date.now()): GameState {
  const screen: Screen =
    p.step === "tutorial" || p.step === "intro"
      ? "intro"
      : p.step === "briefing" || p.step === "machine" || p.step === "reveal"
        ? "briefing"
        : p.step === "post_survey" || p.step === "code" || p.step === "end" || p.step === "bonus_machine" || p.step === "bonus_guilty"
            ? "end"
            : "intake_coding";
  return { ...newGame(now), screen, machineIndex: Math.min(2, Math.max(0, p.machineIndex)), busted: p.busted };
}

// ------------------------------------------------------------ practice

/** Practice bug kinds as students would name them: blank and only spaces are both "blank". */
const PRACTICE_KIND: Partial<Record<Category, string>> = {
  wrong_type: "a word",
  special: "a word",
  empty: "blank",
  spaces_only: "blank",
  zero: "zero",
  negative: "a negative number",
  decimal: "a decimal",
};
export const practiceKind = (k: Category): string => PRACTICE_KIND[k] ?? k;

/** Practice ends after this many different kinds of bug. */
export const PRACTICE_BUGS = 2;

/** Bug kinds this try shows (tries saved before bugKinds existed only have bugKind). */
const kindsOf = (t: Try): Category[] => t.bugKinds ?? (t.bugKind ? [t.bugKind] : []);

/**
 * Where a student is in practice, from what they've done:
 * 1 nothing yet · 2 tried, nothing broke · 3 broke it · 4 busted one, look
 * for a different kind · 5 broke it with a different kind.
 */
export function practiceStage(tries: Try[], found: Category[]): 1 | 2 | 3 | 4 | 5 {
  const done = new Set(found.map(practiceKind));
  const newBug = tries.some((t) => t.revealsBug && kindsOf(t).some((k) => !done.has(practiceKind(k))));
  if (!found.length) return newBug ? 3 : tries.length ? 2 : 1;
  return newBug ? 5 : 4;
}

/** The kinds of input from the practice hint that the student hasn't tried yet. */
export function untriedKinds(tries: Try[]): string[] {
  const tried = new Set(tries.flatMap((t) => t.categories.map(practiceKind)));
  return ["a word", "blank", "zero", "a negative number"].filter((k) => !tried.has(k));
}

/**
 * Does this find add to the counter? Not if the same kind was already busted
 * on this machine (for "the AI decided", the same Decision).
 */
export function isNewBug(busted: BustedBug[], machine: MachineId | "raffle", kind: Category, decision?: string): boolean {
  return !busted.some((b) => b.machine === machine && b.kind === kind && (kind !== "decided" || b.decision === decision));
}

/** A bug to ask "Which line made this bug?" about. */
export interface LineQuestion {
  machine: MachineId;
  kind: Category;
  inputs: Inputs;
  decision?: string;
  /** Did the student find it, or is it one they missed? */
  found: boolean;
}

/**
 * After each app, one line question: the first bug the student found there
 * (a bug before an AI choice), or, if they found none, the first one they
 * missed, with its example input.
 */
export function lineQuestionFor(machine: MachineId, busted: BustedBug[]): LineQuestion {
  const mine = busted.filter((b) => b.machine === machine) as (BustedBug & { machine: MachineId })[];
  const pick = mine.find((b) => b.kind !== "decided") ?? mine[0];
  if (pick) return { machine, kind: pick.kind, inputs: pick.inputs, decision: pick.decision, found: true };
  const first = MACHINES[machine].bugs[0];
  return { machine, kind: first.kind, inputs: first.example, found: false };
}

/** Where the wrong line is, or where the missing check goes, and how a fix could read. */
export function lineAnswer(q: Pick<LineQuestion, "machine" | "kind" | "inputs" | "decision">): {
  /** "wrong": tap the line that made it. "missing": tap the line the check goes after. */
  ask: "wrong" | "missing";
  lines: number[];
  fix: string;
  hint: string;
} {
  const m = MACHINES[q.machine];
  const d = q.kind === "decided" ? m.decisions?.find((x) => x.id === q.decision) : undefined;
  if (d) return { ask: "wrong", lines: [d.line], fix: d.fix, hint: d.hint };
  const fix = m.fixFor(q.kind, q.inputs);
  const hint = m.bugs.find((b) => b.kind === q.kind)?.hint ?? "Read each line and ask: what does it do with what I typed?";
  const right = fix.options[fix.answer];
  if (fix.type === "wrong_line") return { ask: "wrong", lines: [fix.line], fix: right, hint };
  // A check that's missing can go in any gap from after the box is read to before it's used.
  return { ask: "missing", lines: fix.validAfter.filter((g) => g >= 1), fix: right, hint };
}

/** Points for the line question: 2 right on the first tap, 1 right after the hint. */
export const linePoints = (taps: number[], right: number[]): number => (right.includes(taps[0]) ? 2 : taps.length > 1 && right.includes(taps[1]) ? 1 : 0);

/** Bugs busted in the three apps (older sessions also had a bonus app, which doesn't count). */
export const measuredBugs = (busted: BustedBug[]) => busted.filter((b) => b.machine !== "raffle").length;

/**
 * Leaderboard points for the bugs busted: 2 for a silent bug, 1 for a loud
 * one, going by what the app showed for the input they busted. Each kind
 * counts once per app, at the value it had when first busted. Tries earn
 * nothing: only different bugs do.
 */
export function bugPointsFor(busted: BustedBug[]): number {
  return busted.reduce((n, b) => {
    // AI choices aren't bugs: they score only through "What's wrong?".
    if (b.machine === "raffle" || b.kind === "decided") return n;
    if (!Object.keys(b.inputs).length) return n + 1;
    return n + bugPointValue(evaluate(MACHINES[b.machine], b.inputs, { today: new Date() }).buggy.text);
  }, 0);
}

/** One point for each find where "What's wrong?" was right. */
export const classPointsFor = (busted: BustedBug[]): number => busted.filter((b) => b.machine !== "raffle" && b.clsRight).length;

/** Most points the line questions can give: 2 per app. */
export const MAX_CODE_POINTS = 6;

export const codePoints = (g: Pick<GameState, "codeScores" | "codePicks">) =>
  Object.values(g.codePicks ?? {}).reduce((n, p) => n + (p ?? 0), 0) + (g.codeScores ?? []).reduce((n, p) => n + (p ?? 0), 0);

/** The leaderboard score: different bugs, right classifications and line questions. */
export const scoreFor = (g: Pick<GameState, "busted" | "codeScores" | "codePicks">) => bugPointsFor(g.busted) + classPointsFor(g.busted) + codePoints(g);

/** Where the progress bar is: 0 questions, 1 practice, 2–4 the apps, 5 done. */
export function progressStage(screen: Screen, machineIndex: number): number {
  if (screen === "intake_coding" || screen === "intake_ai") return 0;
  if (screen === "intro" || screen === "tutorial" || screen === "ready") return 1;
  if (screen === "briefing" || screen === "machine" || screen === "between") return 2 + machineIndex;
  return 5;
}

/** "zero", or "decided:cents" for an AI choice: how bugs are named in the teacher view. */
export const bugKey = (kind: Category, decision?: string | null) => (kind === "decided" ? `decided:${decision ?? "other"}` : kind);

/** What the teacher view needs from one student, sent with their score. */
export interface SessionStats {
  /** Bugs each app showed this student, by bugKey. */
  seen: Partial<Record<MachineId, string[]>>;
  /** Bugs each app's student busted, by bugKey. */
  found: Partial<Record<MachineId, string[]>>;
  /** Finds by what was really wrong. */
  classes: Record<BugClass, number>;
  /** "What's wrong?" right, out of finds. */
  clsRight: number;
  clsTotal: number;
  /** Line questions right on the first tap, out of those answered. */
  firstTaps: number;
  lines: number;
  /** Different tries, all apps. */
  tries: number;
}

export function sessionStats(g: GameState, order: MachineId[]): SessionStats {
  const seen: SessionStats["seen"] = {};
  const found: SessionStats["found"] = {};
  for (const id of order) {
    const keys = new Set<string>();
    for (const t of g.tries[id] ?? []) {
      if (t.revealsBug) for (const k of t.bugKinds ?? (t.bugKind ? [t.bugKind] : [])) keys.add(k);
      else {
        const d = decisionFor(MACHINES[id], t.inputs, t.output);
        if (d) keys.add(bugKey("decided", d.id));
      }
    }
    seen[id] = [...keys];
    found[id] = g.busted.filter((b) => b.machine === id).map((b) => bugKey(b.kind, b.decision));
  }
  const mine = g.busted.filter((b) => b.machine !== "raffle");
  const classes: Record<BugClass, number> = { loud: 0, silent: 0, unspecified: 0 };
  for (const b of mine) if (b.cls) classes[b.cls]++;
  return {
    seen,
    found,
    classes,
    clsRight: mine.filter((b) => b.clsRight).length,
    clsTotal: mine.length,
    firstTaps: (g.firstTaps ?? []).length,
    lines: Object.keys(g.codePicks ?? {}).length,
    tries: order.reduce((n, id) => n + (g.tries[id]?.length ?? 0), 0),
  };
}

export function categoryCounts(tries: Try[]): Partial<Record<Category, number>> {
  const counts: Partial<Record<Category, number>> = {};
  for (const t of tries) for (const c of t.categories) counts[c] = (counts[c] ?? 0) + 1;
  return counts;
}

export const isEdge = (t: Try) => !(t.categories.length === 1 && t.categories[0] === "normal");

const key = (id: string) => `bh_game_${id}`;

export function loadGame(sessionId: string): GameState | null {
  try {
    const raw = window.sessionStorage.getItem(key(sessionId));
    const g = raw ? (JSON.parse(raw) as GameState) : null;
    return g && Array.isArray(g.busted) ? g : null;
  } catch {
    return null;
  }
}

export function saveGame(sessionId: string, g: GameState): void {
  try {
    window.sessionStorage.setItem(key(sessionId), JSON.stringify(g));
  } catch {}
}

export function clearGame(sessionId: string): void {
  try {
    window.sessionStorage.removeItem(key(sessionId));
  } catch {}
}

