import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

/**
 * The teacher view's sign-in: one shared password (TEACHER_PASSWORD, set on
 * the server only). Signing in sets an HttpOnly cookie "<expiry>.<signature>".
 * The password is part of the signing key, so changing it signs everyone out.
 */
export const TEACHER_COOKIE = "bh_teacher";
/** A school day. */
export const TEACHER_HOURS = 10;
const MIN_PASSWORD = 8;

type Env = Record<string, string | undefined>;

/** Null when the teacher view is off: no password (or a very short one), or no SESSION_SECRET. */
function signingKey(env: Env): string | null {
  const password = env.TEACHER_PASSWORD ?? "";
  const secret = env.SESSION_SECRET ?? "";
  return password.length >= MIN_PASSWORD && secret.length >= 32 ? `teacher\n${secret}\n${password}` : null;
}

const sign = (text: string, key: string) => createHmac("sha256", key).update(text).digest("base64url");
const same = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export const teacherViewOn = (env: Env = process.env) => signingKey(env) !== null;

/** A cookie value if the password is right, otherwise null. */
export function signIn(password: unknown, now = Date.now(), env: Env = process.env): string | null {
  const key = signingKey(env);
  // Compare signatures, so both sides are the same length whatever was typed.
  if (!key || typeof password !== "string" || !same(sign(password, key), sign(env.TEACHER_PASSWORD!, key))) return null;
  const until = String(now + TEACHER_HOURS * 3_600_000);
  return `${until}.${sign(until, key)}`;
}

export function validCookie(value: string | undefined, now = Date.now(), env: Env = process.env): boolean {
  const key = signingKey(env);
  const [until, sig] = (value ?? "").split(".");
  return !!key && !!until && !!sig && same(sig, sign(until, key)) && Number(until) > now;
}

export async function isTeacher(): Promise<boolean> {
  return validCookie((await cookies()).get(TEACHER_COOKIE)?.value);
}
