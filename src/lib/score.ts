import { bugPointsFor, classPointsFor, codePoints, measuredBugs, sessionStats, type GameState, type SessionStats } from "@/components/student/state";
import { MACHINES, NUMBER_MACHINES, type BugClass, type MachineId } from "@/machines";

/**
 * A student's score and what the teacher view needs, sent to
 * /api/leaderboard while they play (each new find, each app) and at the end.
 * Points come only from different bugs, right "What's wrong?" answers and
 * the line questions: typing more tries earns nothing.
 */
export interface ScorePost {
  /** Finds in the three apps (bugs, plus AI choices called "the request didn't say"). */
  bugs: number;
  bugPoints: number;
  classPoints: number;
  codePoints: number;
  stats: SessionStats;
  /** On the end screen. */
  done: boolean;
}

export function scorePost(g: GameState, order: MachineId[], done: boolean): ScorePost {
  return { bugs: measuredBugs(g.busted), bugPoints: bugPointsFor(g.busted), classPoints: classPointsFor(g.busted), codePoints: codePoints(g), stats: sessionStats(g, order), done };
}

const APPS: MachineId[] = [...NUMBER_MACHINES, "monster"];

/** The most finds anyone can make in the three apps: every bug kind and every AI choice. */
export const MAX_FINDS = APPS.reduce((n, id) => n + MACHINES[id].bugs.length + (MACHINES[id].decisions?.length ?? 0), 0);

/** Every bug key an app has ("zero", "decided:cents"), for checking what a client sent. */
export function bugKeysOf(id: MachineId): string[] {
  const m = MACHINES[id];
  return [...m.bugs.map((b) => b.kind as string), ...(m.decisions ?? []).map((d) => `decided:${d.id}`), "decided:other"];
}

const count = (v: unknown, max: number) => (Number.isInteger(v) ? Math.max(0, Math.min(max, v as number)) : 0);

/** Stats as sent by a browser, kept only where they make sense (server side). */
export function cleanStats(raw: unknown): SessionStats | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const keys = (v: unknown, id: MachineId) => {
    const ok = bugKeysOf(id);
    return Array.isArray(v) ? [...new Set(v.filter((k): k is string => typeof k === "string" && ok.includes(k)))] : [];
  };
  const byApp = (v: unknown) => {
    const o = (typeof v === "object" && v !== null ? v : {}) as Record<string, unknown>;
    return Object.fromEntries(APPS.filter((id) => id in o).map((id) => [id, keys(o[id], id)])) as SessionStats["seen"];
  };
  const c = (typeof r.classes === "object" && r.classes !== null ? r.classes : {}) as Record<string, unknown>;
  const classes = Object.fromEntries((["loud", "silent", "unspecified"] as BugClass[]).map((k) => [k, count(c[k], MAX_FINDS)])) as Record<BugClass, number>;
  return {
    seen: byApp(r.seen),
    found: byApp(r.found),
    classes,
    clsRight: count(r.clsRight, MAX_FINDS),
    clsTotal: count(r.clsTotal, MAX_FINDS),
    firstTaps: count(r.firstTaps, APPS.length),
    lines: count(r.lines, APPS.length),
    tries: count(r.tries, 100_000),
  };
}

export interface BoardRow {
  rank: number;
  nickname: string;
  points: number;
  you: boolean;
}

export interface Board {
  nickname: string;
  rows: BoardRow[];
  players: number;
}

/** Saves a score (and reads the class board back). Null if the server can't keep scores. */
export async function postScore(token: string, post: ScorePost | null): Promise<Board | null> {
  try {
    const res = await fetch("/api/leaderboard", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(post ? { token, ...post } : { token }),
      keepalive: true,
    });
    return res.ok ? ((await res.json()) as Board) : null;
  } catch {
    return null;
  }
}
