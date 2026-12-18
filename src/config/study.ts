import { normalizeCode } from "@/lib/identity";
import type { MachineId } from "@/machines/types";

/**
 * Study settings that may change between classes or schools. Values come
 * from environment variables (see .env.example); defaults are what the
 * study runs with.
 */

export interface StudySettings {
  /** The class's student codes. Empty: any code-shaped code is accepted. */
  studentCodes: string[];
  /** Seconds on one machine before "Ready for the next app?" appears. Never auto-advances. */
  nudgeSeconds: number;
  /** Used to decide what "today" means when resuming a session by name. */
  timeZone: string;
  /**
   * Ask for a first name and last initial? Off (NAME_LOGIN=off): students
   * type only their code, and no name is stored anywhere.
   */
  nameLogin: boolean;
  /** Class periods students pick from at login (leaderboard and teacher view are per period). */
  periods: string[];
}

function number(value: string | undefined, fallback: number, min: number, max: number): number {
  const n = Number(value);
  return value !== undefined && value !== "" && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

export function readStudySettings(env: Record<string, string | undefined> = process.env): StudySettings {
  // Set on the server only: the repo is public and these are live login codes.
  const studentCodes = (env.STUDENT_CODES ?? "")
    .split(",")
    .map(normalizeCode)
    .filter((c): c is string => c !== null);
  return {
    studentCodes,
    nudgeSeconds: number(env.NUDGE_SECONDS, 300, 30, 3600),
    timeZone: env.SCHOOL_TIMEZONE?.trim() || "America/Chicago",
    nameLogin: env.NAME_LOGIN?.trim().toLowerCase() !== "off",
    periods: periodList(env.CLASS_PERIODS),
  };
}

/** "1,2,3" → ["1","2","3"]; short labels only, so a period can never smuggle anything odd into a path. */
function periodList(raw: string | undefined): string[] {
  const list = (raw ?? "1,2,3,4,5,6,7,8")
    .split(",")
    .map((p) => p.trim())
    .filter((p) => /^[A-Za-z0-9 -]{1,12}$/.test(p));
  return list.length ? [...new Set(list)] : ["1"];
}

/** The period as offered at login, or null if it isn't one of them. */
export function periodAllowed(raw: unknown, settings: Pick<StudySettings, "periods">): string | null {
  if (typeof raw !== "string") return null;
  return settings.periods.find((p) => p === raw.trim()) ?? null;
}

/**
 * Machine order: one number machine first, the other second (random unless
 * forced with ?order=gems or ?order=gamesale), and Monster Namer third.
 */
export function machineOrder(param: string | null | undefined, random: () => number = Math.random): { order: MachineId[]; assignment: "random" | "url" } {
  const forced = param?.trim().toLowerCase();
  if (forced === "gems" || forced === "gamesale") {
    const first = forced as MachineId;
    return { order: [first, first === "gems" ? "gamesale" : "gems", "monster"], assignment: "url" };
  }
  return { order: random() < 0.5 ? ["gems", "gamesale", "monster"] : ["gamesale", "gems", "monster"], assignment: "random" };
}

/** May this (normalized) code sign in? */
export function codeAllowed(code: string, settings: Pick<StudySettings, "studentCodes">): boolean {
  return !settings.studentCodes.length || settings.studentCodes.includes(code);
}

export type RevealCondition = "reveal" | "end_only";

/**
 * Missed-bug reveal: everyone sees what they missed after each app. Until
 * Oct 29, 2026 it was 50/50 with "end_only" (one reveal after the last app);
 * those sessions keep their recorded condition.
 */
export function revealCondition(): { condition: RevealCondition; assignment: "all" } {
  return { condition: "reveal", assignment: "all" };
}

/** Start of "today" in the school's time zone, as an ISO instant. */
export function startOfToday(timeZone: string, now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  // Milliseconds already elapsed today in the school's zone.
  const sinceMidnight = ((get("hour") * 60 + get("minute")) * 60 + get("second")) * 1000 + now.getMilliseconds();
  return new Date(now.getTime() - sinceMidnight).toISOString();
}

/** Today's date in the school's time zone, like "2026-10-13" (leaderboards are per class per day). */
export function dayKey(timeZone: string, now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}
