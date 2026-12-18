import { describe, expect, it } from "vitest";
import { HUMAN_APP_CARDS } from "@/config/humanApp";
import type { SessionStats } from "@/components/student/state";
import type { ScoreRow } from "@/lib/server/storage";
import { signIn, teacherViewOn, TEACHER_HOURS, validCookie } from "@/lib/server/teacherAuth";
import { summarize } from "@/lib/teacher";

const stats = (s: Partial<SessionStats>): SessionStats => ({
  seen: {},
  found: {},
  classes: { loud: 0, silent: 0, unspecified: 0 },
  clsRight: 0,
  clsTotal: 0,
  firstTaps: 0,
  lines: 0,
  tries: 0,
  ...s,
});
let n = 0;
const row = (r: Partial<ScoreRow>): ScoreRow => ({
  session_id: `s${++n}`,
  nickname: "Sneaky Beetle 42",
  bugs: 0,
  points: 0,
  day: "2026-12-18",
  is_test: false,
  updated_at: `2026-12-18T15:00:${String(n).padStart(2, "0")}Z`,
  class_period: "1",
  student_code: `AAA${10 + n}`,
  stats: stats({}),
  ...r,
});

describe("teacher summary", () => {
  it("counts saw and busted per bug, most missed first", () => {
    const s = summarize(
      [
        row({ stats: stats({ seen: { savings: ["zero", "rounding"] }, found: { savings: ["zero"] } }) }),
        row({ stats: stats({ seen: { savings: ["zero", "rounding"] }, found: { savings: ["zero"] } }) }),
        row({ stats: stats({ seen: { savings: ["negative"] }, found: {} }) }),
      ],
      { period: "1" },
    );
    const savings = s.apps.find((a) => a.id === "savings")!;
    expect(savings.bugs.slice(0, 2).map((b) => [b.key, b.saw, b.busted])).toEqual([
      ["rounding", 2, 0],
      ["negative", 1, 0],
    ]);
    expect(savings.bugs.find((b) => b.key === "zero")).toMatchObject({ saw: 2, busted: 2 });
    expect(s.talk?.question).toBe("Savings Planner said “3 weeks” for “Price: 10, Saved per week: 3”. Who can explain why that's wrong?");
    expect(s.talk).toMatchObject({ saw: 2, busted: 0, should: "4 weeks" });
  });

  it("talks about a real bug before an AI choice nearly everyone sees", () => {
    const cents = stats({ seen: { sale: ["decided:cents"] } });
    const some = [row({ stats: cents }), row({ stats: cents }), row({ stats: stats({ seen: { savings: ["zero"] } }) })];
    expect(summarize(some, { period: null }).talk?.question).toMatch(/Infinity weeks.*What should it say instead\?/);
    expect(summarize(some.slice(0, 2), { period: null }).talk?.question).toMatch(/didn't say whether prices show cents/);
  });

  it("nothing to talk about when everything seen was busted, or no one has played", () => {
    expect(summarize([], { period: null })).toMatchObject({ students: [], talk: null });
    expect(summarize([row({ stats: stats({ seen: { savings: ["zero"] }, found: { savings: ["zero"] } }) })], { period: null }).talk).toBeNull();
  });

  it("only the period asked for, and test sessions apart", () => {
    const rows = [row({}), row({ class_period: "2" }), row({ is_test: true })];
    expect(summarize(rows, { period: "1" }).students).toHaveLength(1);
    expect(summarize(rows, { period: null }).students).toHaveLength(2);
    expect(summarize(rows, { period: null, test: true }).students).toHaveLength(1);
  });

  it("a student who logged in twice counts once, with their fullest game", () => {
    const s = summarize(
      [
        row({ student_code: "ABC23", stats: stats({ found: { savings: ["zero"] }, classes: { loud: 1, silent: 0, unspecified: 0 } }) }),
        row({ student_code: "ABC23", stats: stats({}) }),
      ],
      { period: null },
    );
    expect(s.students).toEqual([{ code: "ABC23", finds: 1, done: false }]);
    expect(s.totals.loud).toBe(1);
  });

  it("sends codes, never nicknames or session ids", () => {
    const r = row({});
    const sent = JSON.stringify(summarize([r], { period: null }));
    expect(sent).toContain(r.student_code);
    expect(sent).not.toContain(r.nickname);
    expect(sent).not.toContain(`"${r.session_id}"`);
  });

  it("every bug makes a complete debrief question", () => {
    const base = summarize([row({})], { period: null });
    for (const a of base.apps)
      for (const b of a.bugs) {
        const t = summarize([row({ stats: stats({ seen: { [a.id]: [b.key] } }) })], { period: null }).talk;
        expect(t?.question, `${a.id} ${b.key}`).toMatch(/said “.+” for “.+”\. .+\?$/);
        expect(t?.question, `${a.id} ${b.key}`).not.toMatch(/undefined|null/);
      }
  });
});

describe("teacher sign-in", () => {
  const env = { TEACHER_PASSWORD: "test-password", SESSION_SECRET: "x".repeat(32) };
  it("is off without a password, or with a very short one", () => {
    expect(teacherViewOn({ SESSION_SECRET: env.SESSION_SECRET })).toBe(false);
    expect(teacherViewOn({ ...env, TEACHER_PASSWORD: "short" })).toBe(false);
    expect(signIn("", 0, { SESSION_SECRET: env.SESSION_SECRET })).toBeNull();
    expect(validCookie("1.x", 0, {})).toBe(false);
  });
  it("the right password makes a cookie that lasts the school day", () => {
    expect(signIn("wrong-password", 0, env)).toBeNull();
    expect(signIn(undefined, 0, env)).toBeNull();
    const cookie = signIn("test-password", 0, env)!;
    expect(validCookie(cookie, 1000, env)).toBe(true);
    expect(validCookie(cookie, TEACHER_HOURS * 3_600_000 + 1, env)).toBe(false);
  });
  it("a changed expiry or password makes it worthless", () => {
    const [until, sig] = signIn("test-password", 0, env)!.split(".");
    expect(validCookie(`${Number(until) + 1}.${sig}`, 1000, env)).toBe(false);
    expect(validCookie(`${until}.${sig}`, 1000, { ...env, TEACHER_PASSWORD: "another-password" })).toBe(false);
    expect(validCookie(undefined, 1000, env)).toBe(false);
  });
});

describe("Human App cards", () => {
  it("one loud, two silent, one the request didn't say", () => {
    expect(HUMAN_APP_CARDS.map((c) => c.kind).sort()).toEqual(["loud", "silent", "silent", "unspecified"]);
  });
});
