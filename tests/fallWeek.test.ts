import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { bugPointsFor, classPointsFor, codePoints, isNewBug, newGame, scoreFor, sessionStats, type Try } from "@/components/student/state";
import { readStudySettings, periodAllowed } from "@/config/study";
import { readLogin } from "@/lib/login";
import { cleanStats, MAX_FINDS } from "@/lib/score";
import type { BustedBug } from "@/lib/types";
import { AI_SOURCE } from "@/machines/ai/source";
import { classify, classOfBug, decisionFor, evaluate, MACHINES, requestPhrases, ruleSpans, type MachineId } from "@/machines";

const APPS: MachineId[] = ["savings", "sale", "monster"];
const today = { today: new Date() };
const tryOf = (id: MachineId, inputs: Record<string, string>) => {
  const e = evaluate(MACHINES[id], inputs, today);
  return { inputs, output: e.buggy, revealsBug: e.revealsBug, bugKind: e.bugKind, bugKinds: e.bugKinds, debatable: e.debatable, unclearMessage: e.unclearMessage };
};

describe("rules in the request", () => {
  it("every rule is words from the prompt the AI got, and the briefing can tap it", () => {
    for (const id of [...APPS, "allowance" as const]) {
      const m = MACHINES[id];
      expect(m.rules?.length, id).toBeGreaterThan(0);
      const phrases = requestPhrases(m.prompt, m.rules!);
      expect(phrases.map((p) => p.text).join(" ").replace(/\s+/g, " "), id).toBe(m.prompt.replace(/\s+/g, " ").trim());
      for (const r of m.rules!) expect(phrases.some((p) => p.rule === r.id), `${id} ${r.id}`).toBe(true);
      // Tapping only the rules has to be a choice: there are other phrases too.
      expect(phrases.some((p) => p.rule === null), id).toBe(true);
    }
  });
  it("2 or 3 rules per app", () => {
    for (const id of APPS) expect(MACHINES[id].rules!.length).toBeGreaterThanOrEqual(2);
    for (const id of APPS) expect(MACHINES[id].rules!.length).toBeLessThanOrEqual(3);
  });
  it("finds rules in the request bar whatever the case", () => {
    expect(ruleSpans("Round UP to whole weeks.", [{ id: "round", phrase: "round up to whole weeks" }])).toEqual([{ start: 0, end: 23, rule: "round" }]);
  });
  it("every bug's rule is one of its app's rules", () => {
    for (const m of Object.values(MACHINES)) for (const b of m.bugs) if (b.rule) expect(m.rules?.map((r) => r.id), `${m.id} ${b.kind}`).toContain(b.rule);
  });
});

describe("what's wrong: loud, silent, the request didn't say", () => {
  it("each app has all three", () => {
    for (const id of APPS) {
      const m = MACHINES[id];
      const classes = new Set(m.bugs.map((b) => classOfBug(m, b)));
      expect(classes.has("loud"), id).toBe(true);
      expect(classes.has("silent"), id).toBe(true);
      expect((m.decisions ?? []).length, id).toBeGreaterThan(0);
    }
  });
  it("each AI choice's example really is that choice, and isn't a bug", () => {
    for (const id of APPS)
      for (const d of MACHINES[id].decisions ?? []) {
        const t = tryOf(id, d.example);
        expect(t.revealsBug, `${id} ${d.id}`).toBe(false);
        expect(decisionFor(MACHINES[id], t.inputs, t.output)?.id, `${id} ${d.id}`).toBe(d.id);
        expect(classify(MACHINES[id], t)).toEqual({ classes: ["unspecified"], rules: [], decision: d.id });
      }
  });
  it("Infinity weeks looks broken; 3 weeks for $10 at $3 breaks “round up”", () => {
    expect(classify(MACHINES.savings, tryOf("savings", { price: "20", saved: "0" }))?.classes[0]).toBe("loud");
    expect(classify(MACHINES.savings, tryOf("savings", { price: "10", saved: "3" }))).toEqual({ classes: ["silent"], rules: ["round"], decision: null });
  });
  it("a name with numbers: the request didn't say, but too long breaks a rule", () => {
    const c = classify(MACHINES.monster, tryOf("monster", { name: "Grizzlemonster22" }));
    expect(c?.classes.sort()).toEqual(["silent", "unspecified"]);
    expect(c?.rules).toEqual(["length"]);
  });
  it("a working answer has nothing to classify", () => {
    expect(classify(MACHINES.savings, tryOf("savings", { price: "20", saved: "5" }))).toBeNull();
  });
});

describe("points come only from different bugs, right classifications and code", () => {
  const zero: BustedBug = { machine: "savings", kind: "zero", inputs: { price: "20", saved: "0" }, cls: "loud", clsRight: true };
  const rounding: BustedBug = { machine: "savings", kind: "rounding", inputs: { price: "10", saved: "3" }, cls: "silent", clsRight: false };
  const cents: BustedBug = { machine: "sale", kind: "decided", decision: "cents", inputs: MACHINES.sale.decisions![0].example, cls: "unspecified", clsRight: true };

  it("1 loud, 2 silent, 0 for an AI choice; +1 per right “What's wrong?”", () => {
    expect(bugPointsFor([zero])).toBe(1);
    expect(bugPointsFor([rounding])).toBe(2);
    expect(bugPointsFor([cents])).toBe(0);
    expect(classPointsFor([zero, rounding, cents])).toBe(2);
  });
  it("adds up bugs, classifications and line questions", () => {
    const g = { ...newGame(0), busted: [zero, rounding, cents], codePicks: { savings: 2, sale: 1 } };
    expect(codePoints(g)).toBe(3);
    expect(scoreFor(g)).toBe(1 + 2 + 0 + 2 + 3);
  });
  it("trying more doesn't score: each bug kind and each AI choice counts once", () => {
    expect(isNewBug([zero], "savings", "zero")).toBe(false);
    expect(isNewBug([zero], "sale", "zero")).toBe(true);
    expect(isNewBug([cents], "sale", "decided", "cents")).toBe(false);
    expect(isNewBug([cents], "monster", "decided", "marks")).toBe(true);
  });
  it("older games still count their code questions", () => {
    expect(codePoints({ codeScores: [1, 2, 0] })).toBe(3);
  });
});

describe("stats for the teacher view", () => {
  it("counts what each app showed and what was busted", () => {
    const t = (id: MachineId, inputs: Record<string, string>, n: number): Try => {
      const x = tryOf(id, inputs);
      return { n, inputs, output: x.output, categories: [], revealsBug: x.revealsBug, bugKind: x.bugKind, bugKinds: x.bugKinds, correct: !x.revealsBug, debatable: x.debatable } as unknown as Try;
    };
    const g = {
      ...newGame(0),
      tries: { savings: [t("savings", { price: "20", saved: "0" }, 1), t("savings", { price: "10", saved: "3" }, 2)], sale: [t("sale", MACHINES.sale.decisions![0].example, 1)] },
      busted: [{ machine: "savings", kind: "zero", inputs: {}, cls: "loud", clsRight: true } as BustedBug],
      codePicks: { savings: 2 },
      firstTaps: ["savings"] as MachineId[],
    };
    const s = sessionStats(g, APPS);
    expect(s.seen.savings?.sort()).toEqual(["rounding", "zero"]);
    expect(s.seen.sale).toEqual(["decided:cents"]);
    expect(s.found.savings).toEqual(["zero"]);
    expect(s).toMatchObject({ classes: { loud: 1, silent: 0, unspecified: 0 }, clsRight: 1, clsTotal: 1, firstTaps: 1, lines: 1, tries: 3 });
  });
  it("the server keeps only bug names the apps have, and caps counts", () => {
    const s = cleanStats({ seen: { savings: ["zero", "<script>", "zero"], hacker: ["x"] }, found: {}, classes: { loud: 1e9, silent: -3 }, clsRight: 2.5, tries: 7 });
    expect(s?.seen).toEqual({ savings: ["zero"] });
    expect(s?.classes).toEqual({ loud: MAX_FINDS, silent: 0, unspecified: 0 });
    expect(s?.clsRight).toBe(0);
    expect(s?.tries).toBe(7);
    expect(cleanStats("nope")).toBeNull();
  });
});

describe("login: code only, and the class period", () => {
  const settings = { studentCodes: ["ABC23"], nameLogin: true, periods: ["1", "2", "3"] };
  it("names on: needs a name, a code on the list, and a period", () => {
    expect(readLogin({ firstName: "Sam", lastInitial: "Q", code: "abc23", period: "2" }, settings)).toMatchObject({ ok: true, code: "ABC23", period: "2" });
    expect(readLogin({ code: "abc23", period: "2" }, settings)).toEqual({ ok: false, error: "name" });
    expect(readLogin({ firstName: "Sam", lastInitial: "Q", code: "zzz99", period: "2" }, settings)).toEqual({ ok: false, error: "code" });
    expect(readLogin({ firstName: "Sam", lastInitial: "Q", code: "abc23", period: "9" }, settings)).toEqual({ ok: false, error: "period" });
  });
  it("names off: any name sent is dropped, so none is stored", () => {
    const r = readLogin({ firstName: "Sam", lastInitial: "Q", code: "ABC23", period: "1" }, { ...settings, nameLogin: false });
    expect(r).toMatchObject({ ok: true, name: { firstName: "", lastInitial: "" } });
  });
  it("reads NAME_LOGIN and CLASS_PERIODS", () => {
    const s = readStudySettings({ NAME_LOGIN: "off", CLASS_PERIODS: "1, 2, 7A, <bad>" });
    expect(s.nameLogin).toBe(false);
    expect(s.periods).toEqual(["1", "2", "7A"]);
    expect(periodAllowed("7A", s)).toBe("7A");
    expect(periodAllowed("<bad>", s)).toBeNull();
  });
});

describe("Show real code", () => {
  it("the embedded code matches src/machines/ai (run node scripts/embed-ai-code.mjs after changing it)", async () => {
    const { shownCode } = await import("../scripts/embed-ai-code.mjs");
    for (const id of Object.keys(AI_SOURCE)) {
      const js = readFileSync(path.join(process.cwd(), "src", "machines", "ai", `${id}.js`), "utf8");
      expect(AI_SOURCE[id], id).toBe(shownCode(js));
    }
  });
});
