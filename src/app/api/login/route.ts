import { readStudySettings, startOfToday } from "@/config/study";
import { readLogin } from "@/lib/login";
import { dataStore } from "@/lib/server/storage";

/**
 * After the student confirms who they are: is there an unfinished session
 * for this name (if names are on) and student code today? If so the client
 * asks "Keep going where you left off?". Creates nothing.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const settings = readStudySettings();
  const login = readLogin(body, settings);
  if (!login.ok) return Response.json({ error: login.error }, { status: 400 });
  try {
    const found = await dataStore().findResumable(login.name, login.code, startOfToday(settings.timeZone));
    return Response.json({ resume: found });
  } catch (err) {
    console.error("resume lookup failed", (err as Error).message);
    // Can't check: start fresh rather than block the student.
    return Response.json({ resume: null });
  }
}
