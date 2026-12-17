"use client";

import { useEffect, useRef, useState } from "react";
import { logEvent } from "@/lib/logger";
import { postScore, type Board, type ScorePost } from "@/lib/score";

/**
 * The class period's leaderboard on the end screen: nicknames only. Saves
 * this student's final score once, then refreshes every minute as
 * classmates finish. Hidden if the server can't keep scores.
 */
export function Leaderboard({ token, score }: { token: string; score: ScorePost }) {
  const [board, setBoard] = useState<Board | "off" | null>(null);
  const saved = useRef(false);
  const latest = useRef(score);
  useEffect(() => {
    latest.current = score;
  }, [score]);

  useEffect(() => {
    let alive = true;
    async function load() {
      const s = latest.current;
      const data = await postScore(token, saved.current ? null : s);
      if (!alive) return;
      if (!data) {
        if (!saved.current) setBoard("off");
        return;
      }
      if (!saved.current)
        logEvent("leaderboard_view", {
          bugs: s.bugs,
          bug_points: s.bugPoints,
          class_points: s.classPoints,
          code_points: s.codePoints,
          rank: data.rows.find((r) => r.you)?.rank ?? null,
          players: data.players,
        });
      saved.current = true;
      setBoard(data);
    }
    void load();
    const timer = window.setInterval(load, 60_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [token]);

  if (board === "off") return null;
  return (
    <section className="flex min-h-0 w-full flex-col gap-2 rounded-3xl border-4 border-amber bg-card p-4 text-left" aria-label="Class leaderboard">
      <h2 className="text-2xl font-bold">Your class&apos;s leaderboard</h2>
      {board === null ? (
        <p className="text-lg text-ink-soft">Loading…</p>
      ) : (
        <ol className="flex flex-col gap-0.5">
          {board.rows.map((r) => (
            <li
              key={`${r.rank}-${r.nickname}`}
              className={`flex items-center gap-3 rounded-xl px-3 py-0.5 text-lg ${r.you ? "bg-teal font-bold text-white" : "bg-paper"}`}
            >
              <span className="w-8 tabular-nums">{r.rank}.</span>
              <span className="flex-1 truncate">
                {r.nickname}
                {r.you && <span className="sr-only"> (you)</span>}
              </span>
              <span className="tabular-nums">
                {r.points} {r.points === 1 ? "point" : "points"}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
