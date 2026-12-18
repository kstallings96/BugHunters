import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { codeNames, codeParts } from "@/components/student/Screens";
import { bugPointsFor, lineAnswer, lineQuestionFor, linePoints, measuredBugs, progressStage } from "@/components/student/state";
import { AI_SOURCE } from "@/machines/ai/source";
import { dayKey } from "@/config/study";
import { INTAKE } from "@/config/survey";
import { hasBadWords } from "@/lib/clean";
import { normalizeName } from "@/lib/identity";
import { nicknameFor } from "@/lib/nickname";
import { fileStore, type ScoreRow } from "@/lib/server/storage";
import type { BustedBug } from "@/lib/types";
import { evaluate, MACHINES, type MachineId } from "@/machines";

const bug = (machine: BustedBug["machine"], kind: BustedBug["kind"]): BustedBug => ({ machine, kind, inputs: {} });

describe("line question after each app", () => {
  it("asks about a bug the student found there (a bug before an AI choice)", () => {
    const busted: BustedBug[] = [{ ...bug("sale", "decided"), decision: "cents" }, bug("sale", "empty"), bug("savings", "zero")];
    expect(lineQuestionFor("sale", busted)).toMatchObject({ machine: "sale", kind: "empty", found: true });
    expect(lineQuestionFor("savings", busted)).toMatchObject({ kind: "zero", found: true });
  });
  it("asks about a missed bug, with its example input, when none were found", () => {
    const q = lineQuestionFor("monster", []);
    expect(q.found).toBe(false);
    expect(q.inputs).toEqual(MACHINES.monster.bugs[0].example);
  });
  it("an AI choice points at its own line", () => {
    const q = lineQuestionFor("sale", [{ ...bug("sale", "decided"), decision: "cents" }]);
    expect(lineAnswer(q)).toMatchObject({ ask: "wrong", lines: [MACHINES.sale.decisions!.find((d) => d.id === "cents")!.line] });
  });
  it("a missing check accepts any line it can go after", () => {
    const a = lineAnswer({ machine: "monster", kind: "empty", inputs: { name: "" } });
    expect(a.ask).toBe("missing");
    expect(a.lines.length).toBeGreaterThan(0);
    expect(a.lines.every((l) => l >= 1 && l <= MACHINES.monster.pseudocode.length)).toBe(true);
  });
  it("every bug and AI choice has a hint and a line on screen", () => {
    for (const id of ["gems", "gamesale", "savings", "sale", "monster"] as const) {
      const m = MACHINES[id];
      for (const b of m.bugs) {
        expect(b.hint, `${id} ${b.kind}`).toBeTruthy();
        const a = lineAnswer({ machine: id, kind: b.kind, inputs: b.example });
        for (const l of a.lines) expect(l >= 1 && l <= m.pseudocode.length, `${id} ${b.kind}`).toBe(true);
      }
      for (const d of m.decisions ?? []) expect(d.line >= 1 && d.line <= m.pseudocode.length).toBe(true);
    }
  });
  it("2 points right on the first tap, 1 after the hint, 0 after two misses", () => {
    expect(linePoints([2], [2])).toBe(2);
    expect(linePoints([1, 2], [2])).toBe(1);
    expect(linePoints([1, 3], [2])).toBe(0);
    expect(linePoints([1], [2])).toBe(0);
    // A missing check: any of the lines it can go after.
    expect(linePoints([3], [1, 2, 3])).toBe(2);
  });
  it("real code lines exist for every plain-language line", () => {
    for (const m of Object.values(MACHINES)) {
      if (!m.realLines) continue;
      expect(m.realLines).toHaveLength(m.pseudocode.length);
      const n = (AI_SOURCE[m.id] ?? "").split("\n").length;
      for (const l of [...m.realLines.flat(), ...(m.plantedLines ?? [])]) expect(l >= 1 && l <= n, `${m.id} ${l}`).toBe(true);
    }
  });
  it("every known bug's example really shows that bug", () => {
    for (const m of Object.values(MACHINES))
      for (const b of m.bugs) expect(evaluate(m, b.example, { today: new Date() }).bugKinds).toContain(b.kind);
  });
  it("every missing check has spots inside the code where it works", () => {
    for (const m of Object.values(MACHINES))
      for (const b of m.bugs) {
        const fix = m.fixFor(b.kind, b.example);
        if (fix.type !== "missing_line") continue;
        expect(fix.validAfter.length).toBeGreaterThan(0);
        for (const g of fix.validAfter) expect(g >= 0 && g <= m.pseudocode.length).toBe(true);
      }
  });
  it("the code calls every box by its label on screen", () => {
    for (const id of ["gems", "gamesale", "savings", "sale", "monster"] as const) {
      const m = MACHINES[id];
      const labels = m.fields.map((f) => f.label.replace(/\s*\(.*\)$/, ""));
      const lines = [...m.pseudocode, ...m.bugs.flatMap((b) => m.fixFor(b.kind, b.example).options)];
      for (const line of lines) {
        expect(line, `${id}: ${line}`).not.toMatch(/what you typed/);
        for (const [, box] of line.matchAll(/\bthe ([A-Z%][\w% ]*?) box/g)) expect(labels, `${id}: ${line}`).toContain(box);
        // Names in the code are the labels in lowercase ("% off", not "off").
        for (const f of m.fields) {
          const name = f.label.replace(/\s*\(.*\)$/, "").toLowerCase();
          if (name !== f.id) expect(line.replace(new RegExp(name.replace(/[%$]/g, "\\$&"), "gi"), ""), `${id}: ${line}`).not.toMatch(new RegExp(`\\b${f.id}\\b(?![^"]*"$)`));
        }
      }
    }
  });
  it("highlights the code's names, not quoted text or box names", () => {
    const named = (id: MachineId, line: string) => {
      const parts = codeParts(line, codeNames(MACHINES[id].pseudocode));
      expect(parts.map((p) => p.text).join("")).toBe(line);
      return parts.filter((p) => p.name).map((p) => p.text);
    };
    expect(codeNames(MACHINES.sale.pseudocode).sort()).toEqual(["% off", "price", "sale"]);
    expect(named("sale", "% off = the first number in the % off box")).toEqual(["% off"]);
    expect(named("sale", "sale = price − price × % off ÷ 100")).toEqual(["sale", "price", "price", "% off"]);
    expect(named("sale", 'show "Sale price: $" + sale, with 2 decimals')).toEqual(["sale"]);
    expect(named("savings", 'if a box has no number, or saved per week is below 0 → say "Invalid input"')).toEqual(["saved per week"]);
    expect(named("savings", 'show weeks + " weeks"')).toEqual(["weeks"]);
    expect(named("monster", "name = what's in the Name box")).toEqual(["name"]);
    expect(named("monster", 'if name is blank → say "You left the name blank."')).toEqual(["name"]);
  });
  it("silent bugs count double on the leaderboard", () => {
    const of = (machine: MachineId, kind: BustedBug["kind"], inputs: Record<string, string>) => bugPointsFor([{ machine, kind, inputs }]);
    expect(of("savings", "zero", { price: "20", saved: "0" })).toBe(1); // Infinity weeks
    expect(of("savings", "rounding", { price: "10", saved: "3" })).toBe(2); // 3 weeks
    expect(of("monster", "empty", { name: "" })).toBe(1);
    expect(of("monster", "very_long", { name: "Fluffernutterbob" })).toBe(2);
    // The same kind can be either, depending on what the app showed.
    expect(of("sale", "wrong_type", { price: "40", off: "half" })).toBe(1);
    expect(of("sale", "wrong_type", { price: "1.2.3", off: "10" })).toBe(2);
    // Practice-style or raffle entries never add up here.
    expect(bugPointsFor([{ machine: "raffle", kind: "off_by_one", inputs: { names: "a" } }])).toBe(0);
  });
  it("the leaderboard counts only the three apps", () => {
    expect(measuredBugs([bug("savings", "zero"), bug("raffle", "off_by_one")])).toBe(1);
  });
});

describe("progress bar", () => {
  it("moves through questions, practice, the three apps, done (no separate Code stage)", () => {
    expect(progressStage("intake_ai", 0)).toBe(0);
    expect(progressStage("tutorial", 0)).toBe(1);
    expect(progressStage("briefing", 0)).toBe(2);
    expect(progressStage("between", 2)).toBe(4);
    expect(progressStage("end", 2)).toBe(5);
  });
});

describe("intake", () => {
  it("is two 5-point items with a label and an example on every choice", () => {
    for (const q of INTAKE) {
      expect(q.choices).toHaveLength(5);
      for (const c of q.choices) expect(c.label && c.example).toBeTruthy();
    }
    expect(INTAKE[0].choices[0].label).toBe("Never");
  });
});

describe("nicknames and names", () => {
  it("gives a session the same clean nickname every time", () => {
    const id = "6f1c2c1e-0000-4000-8000-000000000001";
    expect(nicknameFor(id)).toBe(nicknameFor(id));
    expect(nicknameFor(id)).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+ \d{2}$/);
    const many = Array.from({ length: 300 }, (_, i) => nicknameFor(`session-${i}`));
    expect(many.some(hasBadWords)).toBe(false);
    expect(new Set(many).size).toBeGreaterThan(290);
  });
  it("refuses a login name with a bad word", () => {
    expect(normalizeName("Jayden", "R")).not.toBeNull();
    expect(normalizeName("Fuck", "R")).toBeNull();
  });
});

describe("leaderboard scores (file store)", () => {
  it("keeps one score per session, all periods together, per day", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "bh-scores-"));
    try {
      const store = fileStore(dir);
      const day = dayKey("America/Chicago", new Date("2026-10-14T15:00:00Z"));
      expect(day).toBe("2026-10-14");
      const row = (id: string, bugs: number, period = "3"): ScoreRow => ({
        session_id: id,
        nickname: nicknameFor(id),
        bugs,
        class_period: period,
        day,
        is_test: false,
        updated_at: "2026-10-14T15:00:00.000Z",
      });
      const a = "6f1c2c1e-0000-4000-8000-000000000001";
      const b = "6f1c2c1e-0000-4000-8000-000000000002";
      await store.putScore(row(a, 3));
      await store.putScore(row(a, 5));
      await store.putScore(row(b, 2, "4"));
      const today = await store.listScores(day);
      expect(today).toHaveLength(2);
      expect(today.find((s) => s.session_id === a)?.bugs).toBe(5);
      expect(today.map((s) => s.class_period).sort()).toEqual(["3", "4"]);
      expect(await store.listScores("2026-10-15")).toEqual([]);
      await expect(store.listScores("../x")).rejects.toThrow();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
