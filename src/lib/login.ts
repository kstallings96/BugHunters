import { codeAllowed, periodAllowed, type StudySettings } from "@/config/study";
import { NO_NAME, normalizeCode, normalizeName, type StudentName } from "@/lib/identity";

export type LoginError = "name" | "code" | "period";

/**
 * What a login screen sent, checked the same way by /api/login and
 * /api/session. With NAME_LOGIN=off any name sent is ignored, so none is
 * ever stored.
 */
export function readLogin(
  body: Record<string, unknown> | null,
  settings: Pick<StudySettings, "studentCodes" | "nameLogin" | "periods">,
): { ok: true; name: StudentName; code: string; period: string } | { ok: false; error: LoginError } {
  if (!body) return { ok: false, error: "code" };
  const name = settings.nameLogin ? normalizeName(body.firstName, body.lastInitial) : NO_NAME;
  if (!name) return { ok: false, error: "name" };
  const code = normalizeCode(body.code);
  if (!code || !codeAllowed(code, settings)) return { ok: false, error: "code" };
  const period = periodAllowed(body.period, settings);
  if (!period) return { ok: false, error: "period" };
  return { ok: true, name, code, period };
}
