import "server-only";
import type { DataStore, ScoreRow } from "./storage";

/**
 * Every student's browser saves its score while they play, the end screen
 * asks for the board once a minute, and the teacher view every 30 seconds.
 * A fresh read lists and opens every score file (paid storage reads), so
 * this server keeps one copy per day, re-read at most every 30 seconds, and
 * adds a new score to it straight away.
 */
const TTL_MS = 30_000;
let cache: { day: string; at: number; scores: Map<string, ScoreRow> } | null = null;

export async function scoresFor(store: DataStore, day: string): Promise<ScoreRow[]> {
  if (!cache || cache.day !== day || Date.now() - cache.at > TTL_MS) {
    const rows = await store.listScores(day);
    cache = { day, at: Date.now(), scores: new Map(rows.map((r) => [r.session_id, r])) };
  }
  return [...cache.scores.values()];
}

/** A score just saved: in the copy now, without waiting for the next read. */
export function rememberScore(row: ScoreRow): void {
  if (cache?.day === row.day) cache.scores.set(row.session_id, row);
}
