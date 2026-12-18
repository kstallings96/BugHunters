"use client";

import { useState } from "react";
import { BigButton } from "@/components/ui";
import { DISCLOSURE, DISCLOSURE_LINE } from "@/config/disclosure";
import { logEvent } from "@/lib/logger";
import { MACHINES, PRACTICE_APP, requestPhrases, type Machine } from "@/machines";

/**
 * Intro screens 1 and 2: an AI built these apps, and your job is to check
 * them. Short sentences only (there is no read-aloud).
 */
export function Intro({ onDone }: { onDone: () => void }) {
  const [page, setPage] = useState<1 | 2>(1);
  const disclosure = DISCLOSURE_LINE[DISCLOSURE];

  function next() {
    logEvent("tutorial_step", { stage: `intro_${page}_done` });
    if (page === 1) setPage(2);
    else onDone();
  }

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-6 px-6 py-6">
      {page === 1 ? (
        <>
          <h1 className="text-4xl font-bold">An AI built these apps.</h1>
          <div className="flex flex-col gap-3 rounded-3xl border-2 border-line bg-card p-5">
            <div className="flex justify-end">
              <p className="max-w-[80%] rounded-2xl rounded-br-sm bg-teal px-5 py-3 text-xl text-white">{MACHINES[PRACTICE_APP].prompt}</p>
            </div>
            <div className="flex items-end gap-2">
              <span className="text-3xl" aria-hidden="true">
                🤖
              </span>
              <p className="max-w-[80%] rounded-2xl rounded-bl-sm bg-[#e2e8f0] px-5 py-3 text-xl">Done! ✅ I tested it. It works perfectly.</p>
            </div>
          </div>
          {disclosure && <p className="text-base text-ink-soft">{disclosure}</p>}
        </>
      ) : (
        <>
          <h1 className="text-4xl font-bold">Your job: try to break the AI&apos;s apps.</h1>
          {/* General on purpose: naming kinds of input (zero, blank...) would give away what the study measures. */}
          <ol className="flex flex-col gap-3 text-2xl leading-snug">
            <li className="flex items-center gap-4 rounded-2xl border-2 border-line bg-card px-5 py-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-teal text-2xl font-bold text-white" aria-hidden="true">
                1
              </span>
              <span>
                Try <b>lots of different inputs</b>, not just one.
              </span>
            </li>
            <li className="flex items-center gap-4 rounded-2xl border-2 border-line bg-card px-5 py-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-teal text-2xl font-bold text-white" aria-hidden="true">
                2
              </span>
              <span>Check each answer. Is it what the app should say?</span>
            </li>
            <li className="flex items-center gap-4 rounded-2xl border-2 border-line bg-card px-5 py-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-teal text-2xl font-bold text-white" aria-hidden="true">
                3
              </span>
              <span>
                Found a wrong answer? Tap <span className="font-bold text-danger">Busted!</span>
              </span>
            </li>
          </ol>
        </>
      )}
      <BigButton onClick={next} className="self-end">
        Next →
      </BigButton>
    </main>
  );
}

/** Intro screen 4, after the guided demo. */
export function Ready({ count, nickname, onStart }: { count: number; nickname: string; onStart: () => void }) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center gap-6 px-6 py-6 text-center">
      <h1 className="text-4xl font-bold">{count} apps to test. Ready?</h1>
      <p className="text-xl">
        Your bug-hunter name is <span className="font-bold text-teal">{nickname}</span>. That&apos;s you on your class&apos;s leaderboard.
      </p>
      <dl className="flex w-full flex-col gap-2 rounded-2xl border-4 border-amber bg-amber-soft px-5 py-3 text-left text-xl">
        <div className="flex items-center gap-4">
          <dt className="w-24 shrink-0 font-bold">Obvious</dt>
          <dd className="flex-1">The answer looks broken, like ???</dd>
          <dd className="shrink-0 font-bold">1 point</dd>
        </div>
        <div className="flex items-center gap-4">
          <dt className="w-24 shrink-0 font-bold">Sneaky</dt>
          <dd className="flex-1">The answer looks fine, but it&apos;s wrong</dd>
          <dd className="shrink-0 font-bold">2 points</dd>
        </div>
        <div className="flex items-center gap-4">
          <dt className="w-24 shrink-0 font-bold">Extra</dt>
          <dd className="flex-1">You say what&apos;s wrong, or find its line of code</dd>
          <dd className="shrink-0 font-bold">1 or 2 more</dd>
        </div>
      </dl>
      <BigButton onClick={onStart}>Start →</BigButton>
    </main>
  );
}

/**
 * Before each app: what was asked of the AI (the exact prompt the model
 * got), and its confident reply, like the intro's chat. Then the student
 * taps the rules in the request: what they'll check. At least one tap to
 * go on; nothing says whether they're right.
 */
export function Briefing({ machine, onStart }: { machine: Machine; onStart: (tagged: string[]) => void }) {
  const phrases = requestPhrases(machine.prompt, machine.rules ?? []);
  const [picked, setPicked] = useState<number[]>([]);
  const toggle = (i: number) => setPicked((p) => (p.includes(i) ? p.filter((x) => x !== i) : [...p, i]));

  function start() {
    const tapped = picked.map((i) => phrases[i]);
    const rules = (machine.rules ?? []).map((r) => r.id);
    const tagged = [...new Set(tapped.map((p) => p.rule).filter((r): r is string => r !== null))];
    logEvent("request_rules_tagged", {
      tapped: tapped.map((p) => p.text),
      tapped_rules: tagged,
      not_rules: tapped.filter((p) => p.rule === null).map((p) => p.text),
      rules,
      missed_rules: rules.filter((r) => !tagged.includes(r)),
      // Every rule and nothing else.
      all_match: tagged.length === rules.length && tapped.every((p) => p.rule !== null),
    });
    onStart(tagged);
  }

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center gap-4 px-6 py-4">
      <h1 className="text-4xl font-bold">
        {machine.icon} {machine.name}
      </h1>
      <div className="flex flex-col gap-3 rounded-3xl border-2 border-line bg-card p-4">
        <p className="text-base font-bold text-ink-soft">Someone asked an AI:</p>
        <div className="flex justify-end">
          <p className="max-w-[80%] rounded-2xl rounded-br-sm bg-teal px-5 py-3 text-xl text-white">{machine.prompt}</p>
        </div>
        <div className="flex items-end gap-2">
          <span className="text-3xl" aria-hidden="true">
            🤖
          </span>
          <p className="max-w-[80%] rounded-2xl rounded-bl-sm bg-[#e2e8f0] px-5 py-3 text-xl">Done! ✅ I built {machine.name} and tested it. It works perfectly.</p>
        </div>
      </div>
      <section className="flex flex-col gap-3 rounded-2xl border-4 border-amber bg-amber-soft px-5 py-3">
        <h2 className="text-2xl font-bold">Tap the rules in the request. These are what you&apos;ll check.</h2>
        <div className="flex flex-wrap gap-2" role="group" aria-label="The request, in parts">
          {phrases.map((ph, i) => (
            <button
              key={i}
              type="button"
              aria-pressed={picked.includes(i)}
              onClick={() => toggle(i)}
              className={`min-h-12 rounded-xl border-4 px-3 text-xl font-bold ${
                picked.includes(i) ? "border-teal bg-teal text-white" : "border-line bg-white text-ink hover:border-teal"
              }`}
            >
              {ph.text}
            </button>
          ))}
        </div>
      </section>
      <BigButton onClick={start} disabled={picked.length === 0} className="self-end">
        Start testing →
      </BigButton>
    </main>
  );
}
