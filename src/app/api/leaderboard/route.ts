import { dayKey, readStudySettings } from "@/config/study";
import { MAX_CODE_POINTS } from "@/components/student/state";
import { nicknameFor } from "@/lib/nickname";
import { cleanStats, MAX_FINDS, type Board, type BoardRow } from "@/lib/score";
import { rememberScore, scoresFor } from "@/lib/server/scores";
import { dataStore, type ScoreRow } from "@/lib/server/storage";
import { verifyToken } from "@/lib/server/token";

/** Who's who, kept so each save doesn't re-read the session (paid storage reads). */
const sessions = new Map<string, { isTest: boolean; period: string | null; code: string | null }>();

const count = (v: unknown, max: number) => (Number.isInteger(v) ? Math.max(0, Math.min(max, v as number)) : 0);

/**
 * The class period's leaderboard for today: nicknames and points, never
 * names, codes or ids. POST { token, bugs, bugPoints, classPoints,
 * codePoints, stats, done } saves this session's score and returns the
 * board; POST { token } only reads it. Test sessions see a board of test
 * sessions, so trying the site never shows up in a real class.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const sessionId = verifyToken(body?.token);
  if (!sessionId) return Response.json({ error: "token" }, { status: 401 });

  const store = dataStore();
  if (store.kind === "none") return Response.json({ error: "not_configured" }, { status: 503 });

  try {
    let who = sessions.get(sessionId);
    if (!who) {
      const found = await store.getSession(sessionId);
      if (!found) return Response.json({ error: "session" }, { status: 404 });
      who = { isTest: found.session.is_test, period: found.student.class_period ?? null, code: found.student.student_code ?? null };
      sessions.set(sessionId, who);
    }
    const day = dayKey(readStudySettings().timeZone);
    const nickname = nicknameFor(sessionId);

    if (Number.isInteger(body?.bugs)) {
      const bugs = count(body.bugs, MAX_FINDS);
      const bugPoints = Number.isInteger(body?.bugPoints) ? count(body.bugPoints, MAX_FINDS * 2) : bugs;
      const classPoints = count(body?.classPoints, MAX_FINDS);
      const code = count(body?.codePoints, MAX_CODE_POINTS);
      const row: ScoreRow = {
        session_id: sessionId,
        nickname,
        bugs,
        code_points: code,
        class_points: classPoints,
        points: bugPoints + classPoints + code,
        ...(who.period ? { class_period: who.period } : {}),
        ...(who.code ? { student_code: who.code } : {}),
        stats: cleanStats(body?.stats) ?? undefined,
        done: body?.done === true,
        day,
        is_test: who.isTest,
        updated_at: new Date().toISOString(),
      };
      await store.putScore(row);
      rememberScore(row);
    }

    const scores = (await scoresFor(store, day))
      // The same class period (sessions from before periods came back have none).
      .filter((s) => s.is_test === who.isTest && (s.class_period ?? null) === who.period)
      // Most points first; ties go to whoever got there first. (Older rows only have bugs.)
      .map((s) => ({ ...s, points: s.points ?? s.bugs }))
      .sort((a, b) => b.points - a.points || a.updated_at.localeCompare(b.updated_at));
    const rows: BoardRow[] = [];
    let rank = 0;
    scores.forEach((s, i) => {
      if (i === 0 || s.points !== scores[i - 1].points) rank = i + 1;
      rows.push({ rank, nickname: s.nickname, points: s.points, you: s.session_id === sessionId });
    });
    // The top 8, plus your own row if you're further down (fits a 768px-tall laptop).
    const top = rows.slice(0, 8);
    const mine = rows.find((r) => r.you);
    if (mine && !top.includes(mine)) top.push(mine);
    const out: Board = { nickname, rows: top, players: rows.length };
    return Response.json(out);
  } catch (err) {
    console.error("leaderboard failed", (err as Error).message);
    return Response.json({ error: "store" }, { status: 502 });
  }
}
