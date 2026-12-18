import { cookies } from "next/headers";
import { signIn, TEACHER_COOKIE, TEACHER_HOURS, teacherViewOn } from "@/lib/server/teacherAuth";

/** Wrong passwords in the last minute on this server: slows down guessing. */
let wrong: number[] = [];

/** POST { password } signs in to /teacher. */
export async function POST(request: Request) {
  if (!teacherViewOn()) return Response.json({ error: "off" }, { status: 503 });
  wrong = wrong.filter((t) => Date.now() - t < 60_000);
  if (wrong.length >= 10) return Response.json({ error: "wait" }, { status: 429 });
  const body = await request.json().catch(() => null);
  const value = signIn(body?.password);
  if (!value) {
    wrong.push(Date.now());
    return Response.json({ error: "password" }, { status: 401 });
  }
  (await cookies()).set(TEACHER_COOKIE, value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: TEACHER_HOURS * 3600,
  });
  return Response.json({ ok: true });
}
