// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AfterApp } from "@/components/student/Reveal";
import type { BustedBug } from "@/lib/types";

const logged: { type: string; payload: Record<string, unknown> }[] = [];
vi.mock("@/lib/logger", () => ({
  logEvent: (type: string, payload: Record<string, unknown> = {}) => logged.push({ type, payload }),
}));

const busted: BustedBug[] = [
  { machine: "gems", kind: "zero", inputs: { cost: "20", gems: "0" } },
  { machine: "monster", kind: "empty", inputs: { name: "" } },
];

describe("missed-bug reveal", () => {
  afterEach(() => {
    cleanup();
    logged.length = 0;
  });

  it("one app: found kinds checked, hiding kinds with an example, and the AI's own tests", () => {
    render(<AfterApp machine="gems" busted={busted} last={false} stage="reveal" onStage={() => {}} onLine={() => {}} onNext={() => {}} />);
    expect(screen.getByText(/Zero: you found it!/)).toBeTruthy();
    expect(screen.getByText(/Try an item for 10 gems, with 3 gems a level/)).toBeTruthy();
    expect(screen.queryByText(/Leave the name empty/)).toBeNull(); // other apps' bugs aren't shown
    expect(screen.getByText(/what the AI tested/)).toBeTruthy();
    expect(screen.getByText(/Item cost: 100, Gems per level: 10 → 10 levels/)).toBeTruthy();
    expect(screen.queryByText("The AI only tried ordinary inputs.")).toBeNull();
    expect(logged[0]).toMatchObject({ type: "reveal_view", payload: { scope: "machine", reveal_machine: "gems", found: ["zero"] } });
    // 6 bugs still hiding.
    expect((logged[0].payload.missed as string[]).length).toBe(6);
  });

  it("celebrates finding every bug in an app, only at the reveal", () => {
    const all: BustedBug[] = ["zero", "negative", "empty", "spaces_only", "wrong_type", "rounding", "special"].map((kind) => ({ machine: "gems", kind: kind as BustedBug["kind"], inputs: {} }));
    render(<AfterApp machine="gems" busted={all} last={false} stage="reveal" onStage={() => {}} onLine={() => {}} onNext={() => {}} />);
    expect(screen.getByText("You found every bug the AI left in Gem Shop!")).toBeTruthy();
    expect(logged[0].payload).toMatchObject({ all_found: true });
    cleanup();
    render(<AfterApp machine="gems" busted={busted} last={false} stage="reveal" onStage={() => {}} onLine={() => {}} onNext={() => {}} />);
    expect(screen.queryByText(/You found every bug/)).toBeNull();
  });
});
