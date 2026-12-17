import type { BugClass, Category, MachineId } from "@/machines/types";

/** Where a student is. Logged as each event's `step`; `machine` is logged alongside. */
export type Step =
  | "setup"
  | "intake"
  | "intro"
  | "tutorial"
  /** The scene before each app: what was asked of the AI. */
  | "briefing"
  | "machine"
  | "reveal"
  | "post_survey"
  | "end"
  | "code"
  /** Older sessions only: the bonus Raffle Picker and its code questions. */
  | "bonus_machine"
  | "bonus_guilty";

/** A real bug the student busted: one per kind per machine. */
export interface BustedBug {
  /** A measured machine, or the bonus raffle. */
  machine: MachineId | "raffle";
  kind: Category;
  /** The input that showed it, for the bonus "find the guilty line". */
  inputs: Record<string, string>;
  /** kind "decided": which of the app's Decisions (a "$" sign, cents...). */
  decision?: string;
  /** What's really wrong with the try busted (absent before Dec 2026). */
  cls?: BugClass;
  /** Did "What's wrong?" get it right? (absent before Dec 2026) */
  clsRight?: boolean;
}

/** Enough to put a returning student back where they were. */
export interface Progress {
  step: Step;
  machineIndex: number;
  busted: BustedBug[];
}

/** What the browser keeps about the current session (sessionStorage). */
export interface ClientSession {
  id: string;
  token: string;
  machineOrder: MachineId[];
  revealCondition: "reveal" | "end_only";
  nudgeSeconds: number;
  firstName: string;
  lastInitial: string;
  studentCode: string;
  /** The class period picked at login (absent on sessions saved before Dec 2026). */
  classPeriod?: string;
  /** Present when the student chose "Keep going" on a session from earlier today. */
  progress: Progress | null;
}
