import { dayKey, periodAllowed, readStudySettings } from "@/config/study";
import { scoresFor } from "@/lib/server/scores";
import { dataStore } from "@/lib/server/storage";
import { isTeacher } from "@/lib/server/teacherAuth";
import { summarize } from "@/lib/teacher";

/**
 * Today's class summary for /teacher. GET ?period=3 for one period, or no
 * period for everyone today; ?test=1 shows test sessions instead.
 */
export async function GET(request: Request) {
  if (!(await isTeacher())) return Response.json({ error: "signed_out" }, { status: 401 });
  const store = dataStore();
  if (store.kind === "none") return Response.json({ error: "not_configured" }, { status: 503 });
  const q = new URL(request.url).searchParams;
  const settings = readStudySettings();
  const raw = q.get("period");
  const period = raw ? periodAllowed(raw, settings) : null;
  if (raw && !period) return Response.json({ error: "period" }, { status: 400 });
  try {
    const rows = await scoresFor(store, dayKey(settings.timeZone));
    return Response.json(summarize(rows, { period, test: q.get("test") === "1" }), { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("teacher view failed", (err as Error).message);
    return Response.json({ error: "store" }, { status: 502 });
  }
}
