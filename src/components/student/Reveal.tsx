"use client";

import { useEffect, useRef, useState } from "react";
import { BigButton } from "@/components/ui";
import { AI_TESTS, AI_TESTS_SOURCE, shownExpectation } from "@/config/aiTests";
import { shownText } from "@/lib/clean";
import { logEvent } from "@/lib/logger";
import type { BustedBug } from "@/lib/types";
import { AI_SOURCE } from "@/machines/ai/source";
import { bugLabel, categorize, classOfBug, evaluate, MACHINES, type BugClass, type MachineId } from "@/machines";
import { Code, codeNames, exampleOf } from "./Screens";
import { lineAnswer, lineQuestionFor, linePoints, type BetweenStage, type LineQuestion } from "./state";

/**
 * After each app, one screen at a time:
 *   reveal  what was hiding: found ✓ and missed, grouped as students classify
 *           them (looks broken / doesn't follow the request / who decided?),
 *           beside the AI's own tests
 *   line    "Which line made this bug?" for one bug (VibeBuilder's Point first)
 *   fix     "What would you tell the AI to fix this?", then a fix that works
 */

function describeInputs(machine: MachineId, inputs: Record<string, string>): string {
  const shown = (raw: string) => (raw === "" ? "(empty)" : raw);
  // "Price: 100, Saved per week: 20" (labels without their "($)").
  const label = (text: string) => text.replace(/\s*\(.*\)$/, "");
  return MACHINES[machine].fields.map((f) => (MACHINES[machine].fields.length > 1 ? `${label(f.label)}: ${shown(inputs[f.id])}` : shown(inputs[f.id]))).join(", ");
}

/** True when every AI test used only ordinary inputs (so we can say so). */
function onlyOrdinary(machine: MachineId): boolean {
  const tests = AI_TESTS[machine] ?? [];
  return tests.length > 0 && tests.every((t) => categorize(MACHINES[machine], t.inputs, { today: new Date() }).join() === "normal");
}

function useLogOnce(type: "reveal_view", payload: Record<string, unknown>) {
  const logged = useRef(false);
  useEffect(() => {
    if (logged.current) return;
    logged.current = true;
    logEvent(type, payload);
    // Logged once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

export const GROUP_TITLE: Record<BugClass, string> = {
  loud: "It looked broken",
  silent: "It didn't follow the request",
  unspecified: "The request didn't say (the AI decided)",
};

/** Every find in one app: its bugs and the AI's choices, each with its group and whether it was found. */
export function findsFor(machine: MachineId, busted: BustedBug[]) {
  const m = MACHINES[machine];
  const mine = busted.filter((b) => b.machine === machine);
  return [
    ...m.bugs.map((b) => ({ key: b.kind as string, label: bugLabel(machine, b.kind), tryThis: b.tryThis, group: classOfBug(m, b), found: mine.some((x) => x.kind === b.kind) })),
    ...(m.decisions ?? []).map((d) => ({
      key: `decided:${d.id}`,
      label: `It didn't say ${d.about}`,
      tryThis: d.tryThis,
      group: "unspecified" as BugClass,
      found: mine.some((x) => x.kind === "decided" && x.decision === d.id),
    })),
  ];
}

export function AfterApp({
  machine,
  busted,
  last,
  stage,
  onStage,
  onLine,
  onNext,
}: {
  machine: MachineId;
  busted: BustedBug[];
  last: boolean;
  stage: BetweenStage;
  onStage: (s: BetweenStage) => void;
  /** Line question answered: points, and right on the first tap? */
  onLine: (points: number, firstTap: boolean) => void;
  onNext: () => void;
}) {
  const q = lineQuestionFor(machine, busted);
  if (stage === "line") return <LineQuestionScreen key="line" q={q} onScored={onLine} onNext={() => onStage("fix")} />;
  if (stage === "fix") return <FixPrompt key="fix" q={q} last={last} onNext={onNext} />;
  return <MachineReveal machine={machine} busted={busted} onNext={() => onStage("line")} />;
}

/** What was hiding in one app, right after it. */
function MachineReveal({ machine, busted, onNext }: { machine: MachineId; busted: BustedBug[]; onNext: () => void }) {
  const m = MACHINES[machine];
  const finds = findsFor(machine, busted);
  const tests = AI_TESTS[machine] ?? [];
  const bugs = finds.filter((f) => !f.key.startsWith("decided:"));
  const allFound = bugs.length > 0 && bugs.every((f) => f.found);
  useLogOnce("reveal_view", {
    scope: "machine",
    reveal_machine: machine,
    found: finds.filter((f) => f.found).map((f) => f.key),
    missed: finds.filter((f) => !f.found).map((f) => f.key),
    all_found: allFound,
  });

  return (
    <main className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col gap-3 px-6 py-3">
      <h1 className="text-3xl font-bold">
        {m.icon} {m.name}: what was hiding?
      </h1>
      {/* Only here, after the app: saying it while they test would tell them when to stop. */}
      {allFound && (
        <p className="rounded-2xl border-4 border-teal bg-teal/10 px-5 py-2 text-2xl font-bold text-teal" role="status">
          You found every bug the AI left in {m.name}!
        </p>
      )}
      <div className="grid min-h-0 flex-1 grid-cols-[1fr_1.5fr] gap-5">
        <section className="flex min-h-0 flex-col gap-2 rounded-3xl border-2 border-[#475569] bg-[#f1f5f9] p-4">
          <h2 className="text-xl font-bold">{AI_TESTS_SOURCE === "generated" ? "Here's what the AI tested." : "Tests an AI might write (example)"}</h2>
          {/* The model wrote up to 9 tests: the list scrolls so Next always fits. */}
          <ul className="flex min-h-0 flex-col gap-1 overflow-y-auto">
            {tests.map((t) => (
              <li key={JSON.stringify(t.inputs)} className="rounded-xl bg-white px-3 py-1 text-base leading-snug">
                {describeInputs(machine, t.inputs)} → {shownExpectation(t.expects).trim() === "" ? "(blank)" : shownExpectation(t.expects)} ✓
              </li>
            ))}
          </ul>
          {onlyOrdinary(machine) && <p className="mt-auto text-lg font-bold">The AI only tried ordinary inputs.</p>}
        </section>
        <section className="flex min-h-0 flex-col gap-2 overflow-y-auto rounded-3xl border-2 border-line bg-card p-4">
          {(["loud", "silent", "unspecified"] as const).map((g) => {
            const list = finds.filter((f) => f.group === g);
            if (!list.length) return null;
            return (
              <div key={g} className="flex flex-col gap-1">
                <h2 className="text-lg font-bold">{GROUP_TITLE[g]}</h2>
                <ul className="flex flex-col gap-1">
                  {list.map((f) =>
                    f.found ? (
                      <li key={f.key} className="rounded-xl bg-teal/10 px-3 py-0.5 text-lg font-bold">
                        ✓ {f.label}: you found it!
                      </li>
                    ) : (
                      <li key={f.key} className="rounded-xl border-2 border-dashed border-amber bg-amber-soft/50 px-3 py-0.5 text-lg leading-snug">
                        <span className="font-bold">{f.label}</span>: {f.tryThis}
                      </li>
                    ),
                  )}
                </ul>
              </div>
            );
          })}
        </section>
      </div>
      <BigButton onClick={onNext} className="self-end">
        Next →
      </BigButton>
    </main>
  );
}

/** "You type … → it says … → it should say …" for the bug in the line question. */
function BugExample({ q }: { q: LineQuestion }) {
  const m = MACHINES[q.machine];
  const typed = m.fields.map((f) => `${f.label.replace(/\s*\(.*\)$/, "")}: ${q.inputs[f.id] === "" ? "(empty)" : `"${shownText(q.inputs[f.id] ?? "")}"`}`).join(", ");
  const d = q.kind === "decided" ? m.decisions?.find((x) => x.id === q.decision) : undefined;
  if (d) {
    const said = shownText(evaluate(m, q.inputs, { today: new Date() }).buggy.text);
    return (
      <p className="rounded-2xl border-2 border-line bg-card px-4 py-2 text-xl leading-snug">
        You type <b>{typed}</b> → it says <b>{said}</b>. The request didn&apos;t say {d.about}, so the AI decided.
      </p>
    );
  }
  const ex = exampleOf(q.machine, q.inputs, lineAnswer(q).fix);
  return (
    <p className="rounded-2xl border-2 border-line bg-card px-4 py-2 text-xl leading-snug">
      You type <b>{typed}</b> → it says <b className="text-danger">{ex.said}</b> → it should say <b className="text-teal">{ex.should}</b>
    </p>
  );
}

/**
 * "Which line made this bug?" Right on the first tap: 2 points. Wrong: one
 * hint, a second tap (1 point if right), then the answer either way. A
 * missing check is asked as "which line should the check go after?".
 */
function LineQuestionScreen({ q, onScored, onNext }: { q: LineQuestion; onScored: (points: number, firstTap: boolean) => void; onNext: () => void }) {
  const m = MACHINES[q.machine];
  const ans = lineAnswer(q);
  const [taps, setTaps] = useState<number[]>([]);
  const [real, setReal] = useState(false);
  const right = (line: number) => ans.lines.includes(line);
  const done = taps.length > 0 && (right(taps[0]) || taps.length >= 2);
  const names = codeNames(m.pseudocode);
  const label = q.kind === "decided" ? "the AI's choice" : `${bugLabel(q.machine, q.kind)} bug`;

  function tap(line: number) {
    if (done) return;
    const next = [...taps, line];
    setTaps(next);
    const final = right(line) || next.length >= 2;
    logEvent("code_line_pick", {
      bug_machine: q.machine,
      bug_kind: q.kind,
      decision: q.decision ?? null,
      bug_found: q.found,
      ask: ans.ask,
      tap_n: next.length,
      line,
      correct: right(line),
      right_lines: ans.lines,
      ...(final ? { points: linePoints(next, ans.lines) } : {}),
    });
    if (final) onScored(linePoints(next, ans.lines), right(next[0]));
  }

  const look = (line: number) => {
    if (done && right(line)) return "border-teal bg-teal text-white";
    if (taps.includes(line)) return "border-danger bg-danger/10";
    return done ? "border-line bg-white opacity-60" : "border-line bg-white hover:border-teal";
  };
  const shownLines = ans.ask === "missing" ? ans.lines.slice(0, 1) : ans.lines;
  const where = ans.ask === "missing" ? (ans.lines.length > 1 ? `after line ${ans.lines[0]}, ${ans.lines.slice(1, -1).map((l) => `${l}, `).join("")}or ${ans.lines.at(-1)}` : `after line ${ans.lines[0]}`) : `line ${ans.lines[0]}`;

  return (
    <main className="mx-auto flex min-h-0 w-full max-w-5xl flex-1 flex-col gap-2.5 overflow-y-auto px-6 py-3">
      <h1 className="text-3xl leading-snug font-bold">
        {m.icon} {q.found ? "A bug you found" : "A bug you didn't find"} in {m.name}: {label}
      </h1>
      <BugExample q={q} />
      <h2 className="text-2xl font-bold">{ans.ask === "missing" ? "Nothing checks for this. Which line should the check go after?" : "Which line made this bug?"}</h2>
      {real ? (
        <RealCode machine={q.machine} highlight={[...new Set(shownLines.flatMap((l) => m.realLines?.[l - 1] ?? []))]} />
      ) : (
        <ol className="flex flex-col gap-1.5">
          {m.pseudocode.map((code, i) => (
            <li key={code}>
              <button
                type="button"
                disabled={done || taps.includes(i + 1)}
                onClick={() => tap(i + 1)}
                className={`flex min-h-12 w-full items-center gap-3 rounded-2xl border-4 px-3 text-left font-mono text-lg leading-snug ${look(i + 1)}`}
              >
                <span className="w-5 opacity-60">{i + 1}</span>
                <span>
                  <Code text={code} names={names} />
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}
      {taps.length === 1 && !done && <p className="rounded-2xl bg-amber-soft px-4 py-2 text-xl font-bold">Not quite. {ans.hint} Try once more.</p>}
      {done && (
        <div className="flex items-center gap-4">
          <p className="flex-1 text-xl font-bold">
            {right(taps.at(-1)!) ? "Yes!" : "Not quite."} {ans.ask === "missing" ? `The check can go ${where}.` : `It's ${where}.`}{" "}
            {m.realLines && (
              <button
                type="button"
                onClick={() => {
                  logEvent("real_code_toggle", { bug_machine: q.machine, show: !real });
                  setReal((r) => !r);
                }}
                className="text-lg font-bold text-teal underline"
              >
                {real ? "Show it in words" : "Show real code"}
              </button>
            )}
          </p>
          <BigButton onClick={onNext} className="min-h-12! shrink-0">
            Next →
          </BigButton>
        </div>
      )}
    </main>
  );
}

/** The AI's JavaScript as it wrote it, with the same line marked. */
function RealCode({ machine, highlight }: { machine: MachineId; highlight: number[] }) {
  const lines = (AI_SOURCE[machine] ?? "").split("\n");
  const planted = MACHINES[machine].plantedLines ?? [];
  return (
    <ol className="flex flex-col rounded-2xl border-4 border-ink bg-[#0f172a] px-3 py-2 font-mono text-lg leading-relaxed text-[#e2e8f0]">
      {lines.map((l, i) => (
        <li key={i} className={`flex gap-3 rounded-lg px-2 whitespace-pre ${highlight.includes(i + 1) ? "bg-teal text-white" : ""}`}>
          <span className="w-6 shrink-0 text-right opacity-50">{i + 1}</span>
          <span className="flex-1">{l || " "}</span>
          {planted.includes(i + 1) && <span className="shrink-0 font-sans text-sm text-amber">our team changed this line</span>}
        </li>
      ))}
    </ol>
  );
}

/** "What would you tell the AI to fix this?" Any words (a few at least); nothing is sent to an AI. */
function FixPrompt({ q, last, onNext }: { q: LineQuestion; last: boolean; onNext: () => void }) {
  const m = MACHINES[q.machine];
  const ans = lineAnswer(q);
  const [text, setText] = useState("");
  const [sent, setSent] = useState(false);
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const decided = q.kind === "decided";

  function send() {
    if (words < 3 || sent) return;
    logEvent("fix_prompt", { bug_machine: q.machine, bug_kind: q.kind, decision: q.decision ?? null, bug_found: q.found, text: text.trim(), words });
    setSent(true);
  }

  return (
    <main className="mx-auto flex min-h-0 w-full max-w-4xl flex-1 flex-col justify-center gap-4 px-6 py-4">
      <h1 className="text-3xl font-bold">{decided ? "What would you tell the AI to do instead?" : "What would you tell the AI to fix this?"}</h1>
      <BugExample q={q} />
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value.slice(0, 300))}
        disabled={sent}
        rows={3}
        placeholder="Tell the AI what to change…"
        className="w-full rounded-2xl border-4 border-line bg-white px-4 py-3 text-2xl outline-none focus:border-teal disabled:opacity-70"
      />
      {!sent ? (
        <div className="flex items-center justify-end gap-4">
          {text.trim() !== "" && words < 3 && <p className="text-lg text-ink-soft">A few more words, please.</p>}
          <BigButton onClick={send} disabled={words < 3}>
            Next →
          </BigButton>
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-2 rounded-2xl border-4 border-teal bg-teal/10 px-5 py-3">
            <p className="text-xl font-bold">{decided ? "Here's one way it could work:" : "Here's what a fix could look like:"}</p>
            <p className="font-mono text-xl">
              <Code text={ans.fix} names={codeNames(m.pseudocode)} />
            </p>
          </div>
          <BigButton onClick={onNext} className="self-end">
            {last ? "See your score →" : "Next app →"}
          </BigButton>
        </>
      )}
    </main>
  );
}
