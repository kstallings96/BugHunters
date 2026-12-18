// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MachineStep, type BustedResult } from "@/components/student/MachineStep";
import { isNewBug, type Try } from "@/components/student/state";
import type { BustedBug } from "@/lib/types";
import { MACHINES, type MachineId } from "@/machines";

const logged: { type: string; payload: Record<string, unknown> }[] = [];
vi.mock("@/lib/logger", () => ({
  logEvent: (type: string, payload: Record<string, unknown> = {}) => logged.push({ type, payload }),
}));

/** A machine (Savings Planner by default) with a tiny in-test store standing in for Game. */
function setup(opts: { nudgeAt?: number | null; countTries?: boolean; machine?: MachineId } = {}) {
  const id = opts.machine ?? "savings";
  let tries: Try[] = [];
  const busted: BustedBug[] = [];
  const onAccept = vi.fn();
  const onNudge = vi.fn();
  const view = () => (
    <MachineStep
      machine={MACHINES[id]}
      tries={tries}
      onTry={(t) => {
        tries = [...tries, t];
        utils.rerender(view());
      }}
      isNewKind={(k) => isNewBug(busted, id, k)}
      onBusted={(r: BustedResult) => {
        if (r.counted && r.kind) busted.push({ machine: id, kind: r.kind, inputs: r.inputs });
        utils.rerender(view());
      }}
      acceptLabel="Looks good, next app →"
      onAccept={onAccept}
      nudgeAt={opts.nudgeAt ?? null}
      countTries={opts.countTries}
      onNudge={onNudge}
    />
  );
  const utils = render(view());
  return { busted, onAccept, onNudge, tries: () => tries };
}

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

/** Fills the boxes in order and taps Try it. */
function tryIt(...values: string[]) {
  const boxes = screen.getAllByRole("textbox");
  values.forEach((v, i) => fireEvent.change(boxes[i], { target: { value: v } }));
  click(/Try it/);
}

const LOUD = "It looks broken";
const SILENT = "It doesn't follow the request";
const DIDNT_SAY = "The request didn't say, so the AI decided";

/** Busted! on the latest try: What's wrong? (and the rule), then It should say…, then Done. */
function bust(what: string, rule: string | null = null, say: RegExp = /not sure/) {
  click(/^💥 Busted!$/);
  click(what);
  if (rule) click(rule);
  fireEvent.click(screen.getByRole("button", { name: say }));
  click(/Done/);
}

describe("a machine", () => {
  beforeEach(() => {
    logged.length = 0;
    vi.useFakeTimers();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("shows the AI's confident badge and plain text inputs", () => {
    setup();
    expect(screen.getByText("✅ Built and tested by AI.")).toBeTruthy();
    for (const box of screen.getAllByRole("textbox")) {
      expect(box.getAttribute("type")).toBe("text");
      expect(box.getAttribute("inputmode")).toBe("decimal");
    }
  });

  it("Try it shows the buggy output and logs the classified input", () => {
    setup();
    tryIt("20", "0");
    expect(screen.getAllByText("Infinity weeks").length).toBeGreaterThan(0);
    expect(logged.find((e) => e.type === "input_submit")?.payload).toMatchObject({
      inputs: { price: "20", saved: "0" },
      output_shown: "Infinity weeks",
      categories: ["zero", "boundary"],
      reveals_bug: true,
      bug_kind: "zero",
    });
  });

  it("Busted! is only available after an input", () => {
    setup();
    expect((screen.getByRole("button", { name: /^💥 Busted!$/ }) as HTMLButtonElement).disabled).toBe(true);
    tryIt("20", "5");
    expect((screen.getByRole("button", { name: /^💥 Busted!$/ }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("a loud bug, called “looks broken”: right, counted once per kind", () => {
    const t = setup();
    tryIt("20", "0");
    bust(LOUD);
    expect(screen.getByText("Yes! You found a bug: Zero.")).toBeTruthy();
    expect(logged.find((e) => e.type === "busted")?.payload).toMatchObject({
      verdict: "real",
      bug_kind: "zero",
      counted: true,
      expected_unsure: true,
      student_class: "loud",
      class_correct: true,
    });
    expect(logged.find((e) => e.type === "bug_classified")?.payload).toMatchObject({ choice: "loud", correct: true, verdict: "real" });
    click("Keep testing");
    tryIt("50", "0");
    bust(LOUD);
    expect(screen.getByText(/You already found this bug: Zero/)).toBeTruthy();
    expect(t.busted).toHaveLength(1);
  });

  it("a silent bug needs the right rule for the point, but counts either way", () => {
    const t = setup();
    tryIt("10", "3");
    bust(SILENT, "How many weeks to save");
    expect(screen.getByText(/^Busted! You found a bug/)).toBeTruthy();
    expect(screen.getByText("What's wrong: it doesn't follow “Round up to whole weeks”.")).toBeTruthy();
    click("Keep testing");
    expect(logged.find((e) => e.type === "bug_classified")?.payload).toMatchObject({ choice: "silent", rule: "weeks", correct_rules: ["round"], correct: false });
    expect(t.busted).toHaveLength(1);
    cleanup();
    logged.length = 0;
    setup();
    tryIt("10", "3");
    bust(SILENT, "Round up to whole weeks");
    expect(screen.getByText(/^Yes! You found a bug/)).toBeTruthy();
    expect(logged.find((e) => e.type === "busted")?.payload).toMatchObject({ class_correct: true, student_rule: "round" });
  });

  it("a false alarm gets a friendly message", () => {
    setup();
    tryIt("20", "5");
    bust(LOUD, null, /^4 weeks$/);
    expect(screen.getByText("That one works the way the request says. Keep testing!")).toBeTruthy();
    expect(logged.find((e) => e.type === "busted")?.payload).toMatchObject({ verdict: "false_alarm", counted: false, class_correct: false });
  });

  it("an AI choice (a hyphen in a monster name) counts as a find when called “the request didn't say”", () => {
    const t = setup({ machine: "monster" });
    tryIt("Mega-Bob");
    click(/^💥 Busted!$/);
    click(DIDNT_SAY);
    expect(screen.getByText("What would you want it to say?")).toBeTruthy();
    click(/not sure/);
    click(/Done/);
    expect(screen.getByText(/^Yes! The request didn't say/)).toBeTruthy();
    expect(logged.find((e) => e.type === "busted")?.payload).toMatchObject({ verdict: "debatable", bug_kind: "decided", decision: "marks", counted: true, class_correct: true });
    click("Keep testing");
    expect(t.busted.map((b) => b.kind)).toEqual(["decided"]);
  });

  it("an AI choice called a bug isn't counted, and says why", () => {
    const t = setup({ machine: "monster" });
    tryIt("Mega-Bob");
    bust(LOUD);
    expect(screen.getByText("That answer follows the request.")).toBeTruthy();
    expect(screen.getByText(/Next time, pick/)).toBeTruthy();
    click("Keep testing");
    expect(t.busted).toHaveLength(0);
  });

  it("the monster shows its name, and a blank answer reads (blank)", () => {
    setup({ machine: "monster" });
    tryIt("");
    expect(screen.getByLabelText("A monster with no name")).toBeTruthy();
    click(/^💥 Busted!$/);
    click(LOUD);
    expect(screen.getByRole("button", { name: "(blank)" })).toBeTruthy();
  });

  it("an input with two bugs credits the one the answer points at", () => {
    const t = setup({ machine: "monster" });
    tryIt("Grizzlemonster22");
    bust(SILENT, "Up to 12 letters");
    expect(screen.getByText(/^Yes! You found a bug: Too long/)).toBeTruthy();
    expect(logged.find((e) => e.type === "busted")?.payload).toMatchObject({ bug_kind: "very_long", bug_kinds: ["wrong_type", "very_long"], counted: true, class_correct: true });
    // The numbers bug is still there to find, with this same input.
    click("Keep testing");
    bust(DIDNT_SAY);
    expect(screen.getByText(/^Yes! You found a bug: Has numbers/)).toBeTruthy();
    click("Keep testing");
    expect(t.busted.map((b) => b.kind)).toEqual(["very_long", "wrong_type"]);
  });

  it("busting the app's vague 'Invalid input' asks if the message is clear enough", () => {
    setup();
    tryIt("", "5");
    click(/^💥 Busted!$/);
    // Straight to the question: saying no was right, so nothing about what it should say or what broke it.
    expect(screen.getByText("The app was right to say no.")).toBeTruthy();
    expect(screen.queryByText("It should say…")).toBeNull();
    click("No, it should say what's wrong");
    const types = logged.map((e) => e.type);
    expect(types.indexOf("debatable_vote")).toBe(types.indexOf("busted") + 1);
    expect(logged.find((e) => e.type === "debatable_vote")?.payload).toMatchObject({ unclear_message: true, vote: "not_clear" });
    expect(logged.find((e) => e.type === "busted")?.payload).toMatchObject({ verdict: "debatable", unclear_message: true, expected_correct: null, label_agreement: null, counted: false });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("Busted! can point at an earlier try", () => {
    setup();
    tryIt("-20", "5");
    tryIt("20", "5");
    click(/^💥 Busted!$/);
    click(/Pick another try/);
    fireEvent.click(screen.getByRole("button", { name: /"-20"/ }));
    click(SILENT);
    click("How many weeks to save");
    click(/Money can't be below zero/);
    click(/Done/);
    expect(screen.getByText(/^Yes! You found a bug: Negative/)).toBeTruthy();
    expect(logged.find((e) => e.type === "busted")?.payload).toMatchObject({ input_n: 1, expected_correct: true });
  });

  it("Looks good accepts the AI's claim", () => {
    const t = setup();
    click(/Looks good/);
    expect(t.onAccept).toHaveBeenCalledWith("button");
  });

  it("the nudge asks but never moves on by itself", () => {
    const t = setup({ nudgeAt: Date.now() + 180_000 });
    expect(screen.queryByText(/Ready for the next app/)).toBeNull();
    act(() => vi.advanceTimersByTime(180_500));
    expect(screen.getByText(/Ready for the next app/)).toBeTruthy();
    expect(t.onNudge).toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(600_000));
    expect(t.onAccept).not.toHaveBeenCalled();
    click("Keep testing");
    expect(screen.queryByText(/Ready for the next app/)).toBeNull();
  });

  it("typing the same thing again shows its answer but isn't a new try", () => {
    const t = setup({ countTries: true });
    tryIt("20", "0");
    tryIt("10", "5");
    for (let i = 0; i < 5; i++) tryIt("20", "0");
    expect(t.tries()).toHaveLength(2);
    expect(screen.getByText("2")).toBeTruthy();
    expect(screen.getAllByText("Infinity weeks").length).toBeGreaterThan(0);
    // Logged once per run of the same input, not once per click.
    expect(logged.filter((e) => e.type === "input_repeat")).toHaveLength(1);
    expect(logged.filter((e) => e.type === "input_submit")).toHaveLength(2);
    tryIt("10", "5");
    tryIt("20", "0");
    expect(logged.filter((e) => e.type === "input_repeat")).toHaveLength(3);
  });

  it("underlines the rules the student tapped in the request", () => {
    render(
      <MachineStep machine={MACHINES.savings} tries={[]} onTry={() => {}} isNewKind={() => true} onBusted={() => {}} onAccept={() => {}} nudgeAt={null} onNudge={() => {}} tagged={["round"]} />,
    );
    expect([...document.querySelectorAll("u")].map((x) => x.textContent)).toEqual(["Round up to whole weeks"]);
  });

  it("counts tries with no limit", () => {
    setup({ countTries: true });
    tryIt("10", "5");
    expect(screen.getByText("try")).toBeTruthy();
    for (let i = 2; i <= 12; i++) tryIt(String(i * 10), "5");
    expect(screen.getByText("12")).toBeTruthy();
    expect(screen.getByText("tries")).toBeTruthy();
    expect((screen.getByRole("button", { name: /Try it/ }) as HTMLButtonElement).disabled).toBe(false);
  });
});
