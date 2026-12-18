import { shownText } from "@/lib/clean";
import type { BustedBug } from "@/lib/types";
import { bugLabel, classOfBug, evaluate, MACHINES, type BugClass, type MachineId } from "@/machines";

/** What there is to find in each app, shared by the reveal and the teacher view. */

export const GROUP_TITLE: Record<BugClass, string> = {
  loud: "It looked broken",
  silent: "It didn't follow the request",
  unspecified: "The request didn't say (the AI decided)",
};

/** "Price: 100, Saved per week: 20" (labels without their "($)"); just "Bob" for one box. */
export function describeInputs(machine: MachineId, inputs: Record<string, string>): string {
  const shown = (raw = "") => (raw === "" ? "(empty)" : raw);
  const label = (text: string) => text.replace(/\s*\(.*\)$/, "");
  const fields = MACHINES[machine].fields;
  return fields.map((f) => (fields.length > 1 ? `${label(f.label)}: ${shown(inputs[f.id])}` : shown(inputs[f.id]))).join(", ");
}

/** Every find in one app: its bugs and the AI's choices, with its group and an input that shows it. */
export function allFinds(machine: MachineId) {
  const m = MACHINES[machine];
  return [
    ...m.bugs.map((b) => ({
      key: b.kind as string,
      label: bugLabel(machine, b.kind),
      tryThis: b.tryThis,
      group: classOfBug(m, b),
      example: b.example,
      about: null as string | null,
    })),
    ...(m.decisions ?? []).map((d) => ({
      key: `decided:${d.id}`,
      label: `It didn't say ${d.about}`,
      tryThis: d.tryThis,
      group: "unspecified" as BugClass,
      example: d.example,
      about: d.about as string | null,
    })),
  ];
}

/** allFinds, with whether this student found each. */
export function findsFor(machine: MachineId, busted: BustedBug[]) {
  const mine = busted.filter((b) => b.machine === machine);
  return allFinds(machine).map((f) => ({
    ...f,
    found: mine.some((x) => (x.kind === "decided" ? `decided:${x.decision}` : x.kind) === f.key),
  }));
}

/**
 * What the app said for this bug's input, and what the fixed code would say:
 * the message in the fix, or the code's own "no" message, so the example
 * always matches the code on screen.
 */
export function exampleOf(machine: MachineId, inputs: Record<string, string>, fixLine: string): { said: string; should: string } {
  const e = evaluate(MACHINES[machine], inputs, { today: new Date() });
  const say = (line: string) => /say (".*")$/.exec(line)?.[1];
  // The code's own "no" ("Invalid input"), not an answer it gives instead of one ("0 levels").
  const ownNo = MACHINES[machine].pseudocode.map(say).find((s) => s && !/^"\d/.test(s));
  const should = say(fixLine) ?? (e.reference.type === "not_allowed" && ownNo ? ownNo : shownText(e.reference.text));
  return { said: shownText(e.buggy.text), should };
}
