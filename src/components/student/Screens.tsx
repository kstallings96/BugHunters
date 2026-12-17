"use client";

import type { ReactNode } from "react";
import { BigButton } from "@/components/ui";
import type { SurveyQuestion } from "@/config/survey";
import { shownText } from "@/lib/clean";
import { logEvent } from "@/lib/logger";
import type { BustedBug } from "@/lib/types";
import { bugLabel, evaluate, MACHINES, type MachineId } from "@/machines";

// ------------------------------------------------------------- intake

/** One intake item; the answer is logged as 1 (lowest) to 5 (highest). Every choice has an example. */
export function SurveyScreen({ q, onAnswer }: { q: SurveyQuestion; onAnswer: () => void }) {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center gap-6 px-6 py-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-4xl leading-snug font-bold">{q.question}</h1>
        <p className="text-xl text-ink-soft">{q.examples}</p>
      </div>
      <div className="grid grid-cols-5 gap-3" role="group" aria-label={q.question}>
        {q.choices.map((c, i) => (
          <button
            key={c.label}
            type="button"
            onClick={() => {
              logEvent("survey_response", { question: q.id, choice: i + 1, text: c.label, scale: q.choices.length });
              onAnswer();
            }}
            className="flex min-h-40 flex-col items-center justify-start gap-1 rounded-2xl border-4 border-line bg-white px-2 py-3 text-center hover:border-teal"
          >
            <span className="text-3xl font-bold text-teal" aria-hidden="true">
              {i + 1}
            </span>
            <span className="text-xl leading-tight font-bold">{c.label}</span>
            <span className="text-base leading-snug text-ink-soft">{c.example}</span>
          </button>
        ))}
      </div>
    </main>
  );
}

// ---------------------------------------------------------------- end

export function kindsFound(busted: BustedBug[]): string[] {
  return [...new Set(busted.filter((b) => b.kind !== "decided").map((b) => bugLabel(b.machine, b.kind)))];
}

export function EndScreen({
  busted,
  score,
  codePoints,
  codeMax,
  onFinish,
  leaderboard,
}: {
  busted: BustedBug[];
  /** The leaderboard score. */
  score: number;
  /** Points from the line questions, out of codeMax. */
  codePoints: number;
  codeMax: number;
  onFinish: () => void;
  /** The class leaderboard, beside the results. */
  leaderboard?: ReactNode;
}) {
  const kinds = kindsFound(busted);
  const bugs = busted.filter((b) => b.kind !== "decided").length;
  const decided = busted.length - bugs;
  return (
    <main className="mx-auto grid w-full max-w-6xl flex-1 grid-cols-[1fr_auto] items-center gap-6 px-6 py-6">
      <div className="flex flex-col items-center justify-center gap-5 text-center">
      <h1 className="text-4xl font-bold">
        You busted {bugs} {bugs === 1 ? "bug" : "bugs"}!
      </h1>
      {decided > 0 && (
        <p className="text-2xl">
          And you spotted {decided} {decided === 1 ? "choice" : "choices"} the AI made when the request didn&apos;t say.
        </p>
      )}
      {bugs > 0 && <p className="text-2xl">The AI said its tools worked perfectly. You proved it wrong.</p>}
      {kinds.length > 0 && (
        <div className="flex flex-wrap justify-center gap-2">
          {kinds.map((k) => (
            <span key={k} className="rounded-full bg-amber-soft px-4 py-1 text-xl font-bold">
              {k}
            </span>
          ))}
        </div>
      )}
      <p className="text-2xl">
        Code: <b>{codePoints}</b> of {codeMax} points. Your score: <b>{score}</b>
      </p>
      <p className="text-xl text-ink-soft">Obvious bugs 1 point, sneaky bugs 2, and 1 more for each right “What's wrong?”.</p>
      <p className="text-2xl">Thank you for testing the AI&apos;s tools!</p>
      <div className="mt-2 flex flex-wrap justify-center gap-4">
        <BigButton onClick={onFinish}>I&apos;m finished</BigButton>
      </div>
      </div>
      {leaderboard && <div className="w-[24rem] self-center">{leaderboard}</div>}
    </main>
  );
}

// --------------------------------------------------------------- code

/** The names the code uses for things (left of "="), longest first so "saved per week" beats "week". */
export function codeNames(code: string[]): string[] {
  const names = code.map((l) => /^(.+?) = /.exec(l)?.[1]).filter((n): n is string => !!n);
  return [...new Set(names)].sort((a, b) => b.length - a.length);
}

/**
 * A line of code cut into plain text and names. Quoted text ("Sale price: $")
 * and box names ("the Price box") stay plain: they aren't the code's names.
 */
export function codeParts(text: string, names: string[]): { text: string; name: boolean }[] {
  if (!names.length) return [{ text, name: false }];
  const escape = (n: string) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`("[^"]*"|\\bthe [A-Z%][\\w% ]*? box|${names.map((n) => `(?<![\\w%])${escape(n)}(?!\\w)`).join("|")})`);
  return text
    .split(pattern)
    .filter(Boolean)
    .map((t) => ({ text: t, name: names.includes(t) }));
}

/** A line of code with its names on an amber tag so they stand out. */
export function Code({ text, names }: { text: string; names: string[] }) {
  return (
    <>
      {codeParts(text, names).map((p, i) =>
        p.name ? (
          <span key={i} className="rounded-md bg-amber-soft px-1 font-bold text-ink">
            {p.text}
          </span>
        ) : (
          p.text
        ),
      )}
    </>
  );
}

/**
 * What the app said for this bug's input, and what the fixed code would say:
 * the message in the fix, or the code's own "no" message, so the example
 * always matches the code on screen.
 */
export function exampleOf(machine: MachineId, inputs: Record<string, string>, fixLine: string): { said: string; should: string } {
  const e = evaluate(MACHINES[machine], inputs, { today: new Date() });
  const say = (line: string) => /say (".*")$/.exec(line)?.[1];
  const ownNo = MACHINES[machine].pseudocode.map(say).find(Boolean);
  const should = say(fixLine) ?? (e.reference.type === "not_allowed" && ownNo ? ownNo : shownText(e.reference.text));
  return { said: shownText(e.buggy.text), should };
}
