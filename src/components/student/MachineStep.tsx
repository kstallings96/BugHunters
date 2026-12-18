"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { blankInputs, MachineCard } from "@/components/MachineCard";
import { Bubble } from "@/components/Bubble";
import { BigButton, Modal, OptionButton } from "@/components/ui";
import { Spaced, SpaceBox } from "@/components/Spaced";
import { shownText, SPACE_MARK } from "@/lib/clean";
import { logEvent } from "@/lib/logger";
import {
  answerChoices,
  bugLabel,
  bugVisibility,
  classify,
  evaluate,
  labelFor,
  ruleText,
  verdictFor,
  type BugClass,
  type BustedVerdict,
  type Category,
  type Inputs,
  type Machine,
} from "@/machines";
import type { Try } from "./state";

/**
 * One machine: try inputs, then call Busted! on one of them, or accept the
 * AI's claim and move on. Used for the tutorial, the three machines and the
 * bonus.
 */

const MAX_INPUT = 200;

function describeInputs(machine: Machine, inputs: Inputs): string {
  return machine.fields
    .map((f) => {
      const raw = inputs[f.id] ?? "";
      const shown = f.kind === "select" ? (f.options!.find((o) => o.value === raw)?.label ?? raw) : raw === "" ? "(empty)" : `"${shownText(raw)}"`;
      return machine.fields.length > 1 ? `${f.label}: ${shown}` : shown;
    })
    .join(", ");
}

/** Practice only: speech bubbles saying what to do next, and Busted! held back until something breaks. */
export interface PracticeGuide {
  /** Beside the input: what to type next. */
  inputTip?: ReactNode;
  /** Above Busted!: what broke and to tap it. */
  bustedTip?: ReactNode;
  /** In Busted!, over "It should say…". */
  answerTip: (t: Try) => string;
  /** In Busted!, over "What's wrong?". */
  classTip: (t: Try) => string;
  /** The next new bug ends practice. */
  finishing?: boolean;
}

export interface BustedResult {
  verdict: BustedVerdict;
  /** "decided" for an AI choice the request didn't cover. */
  kind: Category | null;
  inputs: Inputs;
  /** A find not yet counted on this machine (a new bug kind, or a new AI choice). */
  counted: boolean;
  /** "What's wrong?" was right (named labelAgrees when it was the input-kind question). */
  labelAgrees: boolean;
  decision?: string;
  /** What's really wrong with the try. */
  cls?: BugClass;
  clsRight?: boolean;
}

const sameInputs = (a: Inputs, b: Inputs) => Object.keys({ ...a, ...b }).every((k) => (a[k] ?? "") === (b[k] ?? ""));

export function MachineStep({
  machine,
  tries,
  onTry,
  isNewKind,
  onBusted,
  acceptLabel,
  onAccept,
  nudgeAt,
  onNudge,
  guide,
  highlightField,
  pulseBusted = false,
  locked = false,
  countTries = false,
  tagged = [],
}: {
  machine: Machine;
  tries: Try[];
  onTry: (t: Try) => void;
  isNewKind: (kind: Category, decision?: string) => boolean;
  onBusted: (r: BustedResult) => void;
  acceptLabel?: string;
  onAccept?: (via: "button" | "nudge") => void;
  /** Epoch ms when "Ready for the next app?" may appear; null for never. */
  nudgeAt?: number | null;
  onNudge?: () => void;
  /** Practice speech bubbles (tutorial). */
  guide?: PracticeGuide;
  highlightField?: string;
  pulseBusted?: boolean;
  /** Tutorial steps that wait for one specific action. */
  locked?: boolean;
  /**
   * Show how many different tries so far (no limit; until Oct 29, 2026 there
   * were 8). Typing the same thing again shows its answer but isn't a new try.
   */
  countTries?: boolean;
  /** Rules the student tapped in the request: underlined in the request bar. */
  tagged?: string[];
}) {
  const [values, setValues] = useState<Inputs>(() => blankInputs(machine));
  const [bustOpen, setBustOpen] = useState(false);
  const [nudge, setNudge] = useState<"hidden" | "shown" | "dismissed">("hidden");
  // The try whose answer is on screen: the newest, or an earlier one typed again.
  const [shownN, setShownN] = useState<number | null>(null);
  const shown = (shownN !== null ? tries.find((t) => t.n === shownN) : null) ?? tries.at(-1) ?? null;
  // Holding Enter sends the same try hundreds of times: log a repeat once per run of them.
  const lastRepeat = useRef<number | null>(null);

  useEffect(() => {
    if (nudgeAt == null) return;
    const t = window.setTimeout(
      () => {
        setNudge((n) => (n === "hidden" ? "shown" : n));
        onNudge?.();
      },
      Math.max(0, nudgeAt - Date.now()),
    );
    return () => window.clearTimeout(t);
    // onNudge only logs; re-arming the timer for a new callback would double-log.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nudgeAt]);

  function tryIt() {
    const inputs = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v.slice(0, MAX_INPUT)]));
    const again = tries.find((t) => sameInputs(t.inputs, inputs));
    if (again) {
      setShownN(again.n);
      if (lastRepeat.current !== again.n) logEvent("input_repeat", { n: again.n, inputs });
      lastRepeat.current = again.n;
      return;
    }
    lastRepeat.current = null;
    setShownN(null);
    const e = evaluate(machine, inputs, { today: new Date() });
    const t: Try = {
      n: tries.length + 1,
      inputs,
      output: e.buggy,
      correct: e.reference.text,
      categories: e.categories,
      revealsBug: e.revealsBug,
      bugKind: e.bugKind,
      bugKinds: e.bugKinds,
      debatable: e.debatable,
      unclearMessage: e.unclearMessage,
    };
    logEvent("input_submit", {
      n: t.n,
      inputs,
      output_shown: e.buggy.text,
      reference_output: e.reference.text,
      categories: e.categories,
      reveals_bug: e.revealsBug,
      bug_kind: e.bugKind,
      bug_kinds: e.bugKinds,
      debatable: e.debatable,
      unclear_message: e.unclearMessage,
    });
    onTry(t);
  }

  return (
    <main className="relative grid min-h-0 flex-1 grid-cols-[1fr_21rem] grid-rows-[minmax(0,1fr)] gap-5 px-5 py-4">
      <div className="flex min-h-0 flex-col gap-3">
        <MachineCard
          machine={machine}
          values={values}
          onChange={setValues}
          onTry={tryIt}
          output={shown?.output ?? null}
          tagged={tagged}
          highlightField={highlightField}
          inputTip={guide?.inputTip}
          disabled={locked}
        />
        {/* Under the app, where students are looking when something breaks. */}
        <div className="flex shrink-0 items-center justify-center gap-5">
          <BigButton
            variant="danger"
            // In practice, Busted! waits until a try actually breaks the app.
            disabled={tries.length === 0 || (guide !== undefined && !tries.some((t) => t.revealsBug))}
            onClick={() => {
              logEvent("busted_open", { tries: tries.length });
              setBustOpen(true);
            }}
            className={`min-h-20! w-[22rem] shrink-0 text-4xl! ${pulseBusted && tries.length ? "animate-pulse ring-4 ring-amber" : ""}`}
          >
            💥 Busted!
          </BigButton>
          {guide?.bustedTip && (
            <Bubble point="left" className="max-w-md">
              {guide.bustedTip}
            </Bubble>
          )}
        </div>
      </div>

      <aside className="flex min-h-0 flex-col gap-3">
        {countTries && <TryCount tries={tries.length} />}
        <div className="flex min-h-0 flex-1 flex-col rounded-3xl border-2 border-line bg-card p-3">
          <p className="mb-1 text-lg font-bold">Your tries</p>
          {tries.length > 0 && (
            <ol className="flex min-h-0 flex-col gap-1 overflow-y-auto">
              {[...tries].reverse().map((t) => (
                <li key={t.n} className="rounded-xl bg-paper px-3 py-1 text-base leading-snug">
                  <span className="font-bold"><Spaced>{describeInputs(machine, t.inputs)}</Spaced></span>
                  <span className="text-ink-soft"> → </span>
                  <span className="break-words whitespace-pre-wrap"><Spaced>{shownText(t.output.text)}</Spaced></span>
                </li>
              ))}
            </ol>
          )}
        </div>
        {nudge === "shown" && (
          <div className="flex flex-col gap-2 rounded-2xl border-4 border-amber bg-amber-soft p-3">
            <p className="text-xl font-bold">Ready for the next app?</p>
            <div className="flex gap-2">
              <BigButton
                className="min-h-12! flex-1 px-3! text-lg!"
                onClick={() => {
                  logEvent("nudge_response", { choice: "next" });
                  onAccept?.("nudge");
                }}
              >
                Next app →
              </BigButton>
              <BigButton
                variant="secondary"
                className="min-h-12! flex-1 px-3! text-lg!"
                onClick={() => {
                  logEvent("nudge_response", { choice: "keep_testing" });
                  setNudge("dismissed");
                }}
              >
                Keep testing
              </BigButton>
            </div>
          </div>
        )}
        {onAccept && acceptLabel && (
          <BigButton variant="secondary" onClick={() => onAccept("button")} className="min-h-14! text-lg!">
            {acceptLabel}
          </BigButton>
        )}
      </aside>

      {bustOpen && (
        <BustedDialog
          machine={machine}
          tries={tries}
          startAt={shown ? tries.indexOf(shown) : tries.length - 1}
          isNewKind={isNewKind}
          guide={guide}
          onCancel={() => {
            logEvent("busted_cancel", {});
            setBustOpen(false);
          }}
          onDone={(r) => {
            setBustOpen(false);
            onBusted(r);
          }}
        />
      )}
    </main>
  );
}

/** How many tries so far, big enough to notice. */
function TryCount({ tries }: { tries: number }) {
  return (
    <div aria-live="polite" className="flex items-center gap-3 rounded-2xl border-4 border-amber bg-amber-soft px-3 py-1.5">
      <p className="text-4xl leading-none font-bold">{tries}</p>
      <p className="text-xl leading-none font-bold">{tries === 1 ? "try" : "tries"}</p>
    </div>
  );
}

// ----------------------------------------------------------- Busted!

/** The three answers to "What's wrong?", in the words students see. */
export const CLASS_TEXT: Record<BugClass, string> = {
  loud: "It looks broken",
  silent: "It doesn't follow the request",
  unspecified: "The request didn't say, so the AI decided",
};

/** "it looks broken" / "it breaks the rule “Round up to whole weeks”" / "the request didn't say, so the AI decided". */
export function classSentence(machine: Machine, cls: BugClass, rule?: string | null): string {
  if (cls === "silent") return rule ? `it doesn't follow “${ruleText(machine, rule)}”` : "it doesn't follow the request";
  return CLASS_TEXT[cls].replace(/^It/, "it").replace(/^The/, "the");
}

/**
 * Busted!, one question per screen, three steps as before:
 *   1. Which try broke it?  2. What's wrong?  3. It should say… (for "the
 *   request didn't say": What would you want it to say?)
 * The kind of input isn't asked: the log already has it.
 */
function BustedDialog({
  machine,
  tries,
  startAt,
  isNewKind,
  guide,
  onCancel,
  onDone,
}: {
  machine: Machine;
  tries: Try[];
  /** The try on screen when Busted! was tapped. */
  startAt: number;
  isNewKind: (kind: Category, decision?: string) => boolean;
  guide?: PracticeGuide;
  onCancel: () => void;
  onDone: (r: BustedResult) => void;
}) {
  // In practice, start on the try that broke it in a new way, not a later one that worked.
  const [pick, setPick] = useState(() => {
    const shows = (tr: Try) => (tr.bugKinds ?? (tr.bugKind ? [tr.bugKind] : [])).some((k) => isNewKind(k));
    const bug = guide ? tries.findLastIndex((tr) => tr.revealsBug && shows(tr)) : -1;
    const any = guide ? tries.findLastIndex((tr) => tr.revealsBug) : -1;
    return bug >= 0 ? bug : any >= 0 ? any : startAt;
  });
  const [choosing, setChoosing] = useState(false);
  // Step 2: what the student says is wrong (and which rule, for "doesn't follow").
  const [cls, setCls] = useState<BugClass | null>(null);
  const [rule, setRule] = useState<string | null>(null);
  const [step, setStep] = useState<"what" | "say">("what");
  // Step 3: index into the choices, or "unsure".
  const [expect, setExpect] = useState<number | "unsure" | null>(null);
  const [result, setResult] = useState<(BustedResult & { message: string; detail: string }) | null>(null);
  const t = tries[pick];
  const choices = answerChoices(machine, t.inputs, t.output.text);
  const rules = machine.rules ?? [];

  function chooseClass(c: BugClass) {
    setCls(c);
    setRule(null);
    // "Doesn't follow the request" waits for a rule chip.
    if (c !== "silent" || rules.length === 0) setStep("say");
  }

  function submit() {
    if (expect === null || cls === null) return;
    const verdict = verdictFor(t);
    const right = classify(machine, t);
    const clsRight = !!right && right.classes.includes(cls) && (cls !== "silent" || rules.length === 0 || (rule !== null && right.rules.includes(rule)));
    const kinds = verdict === "real" ? (t.bugKinds ?? (t.bugKind ? [t.bugKind] : [])) : [];
    // An AI choice the request didn't cover counts once it's called that.
    const decision = verdict !== "real" && right?.decision && cls === "unspecified" ? right.decision : null;
    // One input can show two bugs: credit the one the answer points at, if it's new.
    const loud = bugVisibility(t.output.text) === "loud";
    const fits = (k: Category) => {
      const b = machine.bugs.find((x) => x.kind === k);
      const c: BugClass = loud ? "loud" : b?.rule ? "silent" : "unspecified";
      return c === cls && (c !== "silent" || b?.rule === rule);
    };
    const kind: Category | null =
      kinds.find((k) => fits(k) && isNewKind(k)) ?? kinds.find((k) => isNewKind(k)) ?? kinds[0] ?? (decision ? "decided" : null);
    const counted = kind !== null && isNewKind(kind, decision ?? undefined);
    const trueClass: BugClass | null = right?.classes[0] ?? null;
    const classifierLabel = labelFor(verdict === "real" ? t.bugKind : null, t.categories, machine);
    const unspecifiedAnswer = cls === "unspecified";
    logEvent("busted", {
      input_n: t.n,
      inputs: t.inputs,
      output_shown: t.output.text,
      expected_options: choices.options,
      expected_choice: expect === "unsure" ? null : choices.options[expect],
      expected_unsure: expect === "unsure",
      // "What would you want it to say?" has no wrong answer.
      expected_correct: unspecifiedAnswer && right?.classes.includes("unspecified") ? null : expect !== "unsure" && choices.correct.includes(expect),
      expected_right_options: choices.correct.map((i) => choices.options[i]),
      // The input-kind question was dropped in Dec 2026 ("What's wrong?" took its place).
      student_label: null,
      classifier_label: classifierLabel,
      classifier_labels: [...new Set(kinds.map((k) => labelFor(k, t.categories, machine)))],
      label_agreement: null,
      verdict,
      bug_kind: kind,
      bug_kinds: kinds,
      decision,
      counted,
      unclear_message: false,
      student_class: cls,
      student_rule: rule,
      correct_classes: right?.classes ?? [],
      correct_rules: right?.rules ?? [],
      class_correct: clsRight,
    });
    logEvent("bug_classified", {
      input_n: t.n,
      inputs: t.inputs,
      output_shown: t.output.text,
      choice: cls,
      rule,
      correct_classes: right?.classes ?? [],
      correct_rules: right?.rules ?? [],
      correct: clsRight,
      verdict,
      bug_kind: kind,
      decision: right?.decision ?? null,
    });
    if (verdict === "debatable")
      logEvent("debatable_vote", { input_n: t.n, inputs: t.inputs, unclear_message: false, vote: expect === "unsure" ? "unsure" : choices.options[expect] });

    const about = right?.decision ? (machine.decisions?.find((d) => d.id === right.decision)?.about ?? "what to do here") : null;
    const label = kind && kind !== "decided" ? bugLabel(machine, kind) : "";
    let message: string;
    let detail = "";
    if (verdict === "real") {
      message = !counted ? `You already found this bug: ${label}. Try a different kind of input!` : clsRight ? `Yes! You found a bug: ${label}.` : `Busted! You found a bug: ${label}.`;
      if (counted)
        detail = clsRight ? `And you're right: ${classSentence(machine, cls, rule)}.` : `What's wrong: ${classSentence(machine, trueClass ?? "loud", right?.rules[0])}.`;
    } else if (about) {
      message = decision ? `Yes! The request didn't say ${about}.` : "That answer follows the request.";
      detail = decision ? "So the AI decided. That's a “who decided?” find." : `But the request didn't say ${about}, so the AI decided. Next time, pick “The request didn't say”.`;
    } else {
      message = "That one works the way the request says. Keep testing!";
    }
    setResult({ verdict, kind, inputs: t.inputs, counted, labelAgrees: clsRight, decision: decision ?? undefined, cls: trueClass ?? undefined, clsRight, message, detail });
  }

  /**
   * Busted! on the app's vague refusal ("Invalid input"). Saying no was right,
   * so "What's wrong?" doesn't fit: just ask if the message is clear.
   * Debatable, counted apart, never scored.
   */
  function voteUnclear(vote: string) {
    const verdict = verdictFor(t);
    logEvent("busted", {
      input_n: t.n,
      inputs: t.inputs,
      output_shown: t.output.text,
      expected_options: [],
      expected_choice: null,
      expected_unsure: false,
      expected_correct: null,
      expected_right_options: [],
      student_label: null,
      classifier_label: null,
      classifier_labels: [],
      label_agreement: null,
      verdict,
      bug_kind: null,
      bug_kinds: [],
      counted: false,
      unclear_message: true,
    });
    logEvent("debatable_vote", { input_n: t.n, inputs: t.inputs, unclear_message: true, vote });
    onDone({ verdict, kind: null, inputs: t.inputs, counted: false, labelAgrees: false });
  }

  const cancel = (
    <button type="button" onClick={onCancel} className="min-h-12 shrink-0 rounded-full px-4 text-lg font-bold text-ink-soft hover:bg-paper">
      ✕ Cancel
    </button>
  );

  if (result) {
    return (
      <Modal label="Busted result">
        <div className="flex flex-col items-center gap-4 py-2 text-center">
          <p className="text-3xl leading-snug font-bold">{result.message}</p>
          {result.detail && <p className="text-2xl leading-snug">{result.detail}</p>}
          <BigButton onClick={() => onDone(result)}>{guide?.finishing && result.verdict === "real" && result.counted ? "Done with practice →" : "Keep testing"}</BigButton>
        </div>
      </Modal>
    );
  }

  const tryCard = (
    <div className="flex items-center gap-3 rounded-2xl border-4 border-danger/40 bg-danger/5 px-4 py-2">
      <p className="flex-1 text-xl">
        <span className="font-bold"><Spaced>{describeInputs(machine, t.inputs)}</Spaced></span> →{" "}
        <span className="break-words whitespace-pre-wrap"><Spaced>{shownText(t.output.text)}</Spaced></span>
      </p>
      {step === "what" && tries.length > 1 && (
        <button type="button" onClick={() => setChoosing(true)} className="min-h-11 rounded-full px-3 text-base font-bold text-teal underline">
          Pick another try
        </button>
      )}
    </div>
  );

  if (step === "say") {
    const want = cls === "unspecified";
    return (
      <Modal label="Busted: it should say">
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-2xl font-bold">{want ? "What would you want it to say?" : "It should say…"}</h2>
            {cancel}
          </div>
          {tryCard}
          {guide && <Bubble point="down" className="text-lg!">{guide.answerTip(t)}</Bubble>}
          {[t.output.text, ...choices.options, ...Object.values(t.inputs)].some((x) => shownText(x).includes(SPACE_MARK)) && (
            <p className="-mt-1 text-base text-ink-soft">
              <SpaceBox /> means a space.
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
            {choices.options.map((o, i) => (
              <OptionButton key={o} selected={expect === i} onClick={() => setExpect(i)}>
                <span className="break-words whitespace-pre-wrap"><Spaced>{shownText(o)}</Spaced></span>
              </OptionButton>
            ))}
            <OptionButton selected={expect === "unsure"} onClick={() => setExpect("unsure")}>
              I&apos;m not sure
            </OptionButton>
          </div>
          <BigButton onClick={submit} disabled={expect === null} className="self-end">
            Done →
          </BigButton>
        </div>
      </Modal>
    );
  }

  return (
    <Modal label="Busted">
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-2xl font-bold">Which try broke it?</h2>
          {cancel}
        </div>

        {choosing ? (
          <ol className="flex max-h-56 flex-col gap-2 overflow-y-auto">
            {[...tries].reverse().map((tr) => {
              const i = tries.indexOf(tr);
              return (
                <li key={tr.n}>
                  <OptionButton
                    selected={i === pick}
                    onClick={() => {
                      setPick(i);
                      setCls(null);
                      setRule(null);
                      setExpect(null);
                      setChoosing(false);
                    }}
                  >
                    <Spaced>{describeInputs(machine, tr.inputs)}</Spaced> → <span className="break-words whitespace-pre-wrap"><Spaced>{shownText(tr.output.text)}</Spaced></span>
                  </OptionButton>
                </li>
              );
            })}
          </ol>
        ) : (
          tryCard
        )}

        {t.unclearMessage ? (
          <div className="flex flex-col items-center gap-4 py-2 text-center">
            <p className="text-3xl leading-snug font-bold">The app was right to say no.</p>
            <p className="text-2xl leading-snug">But does &ldquo;{t.output.text}&rdquo; tell you what&apos;s wrong?</p>
            <div className="flex flex-wrap justify-center gap-3">
              <BigButton onClick={() => voteUnclear("clear")}>Yes, it&apos;s clear</BigButton>
              <BigButton onClick={() => voteUnclear("not_clear")}>No, it should say what&apos;s wrong</BigButton>
              <BigButton variant="secondary" onClick={() => voteUnclear("unsure")}>
                Not sure
              </BigButton>
            </div>
          </div>
        ) : (
          !choosing && (
            <>
              <h3 className="text-2xl font-bold">What&apos;s wrong?</h3>
              {guide && cls !== "silent" && <Bubble point="down" className="text-lg!">{guide.classTip(t)}</Bubble>}
              <div className="flex flex-col gap-2">
                {(["loud", "silent", "unspecified"] as const).map((c) => (
                  <OptionButton key={c} selected={cls === c} onClick={() => chooseClass(c)}>
                    {CLASS_TEXT[c]}
                  </OptionButton>
                ))}
              </div>
              {cls === "silent" && rules.length > 0 && (
                <div className="flex flex-col gap-2 rounded-2xl bg-amber-soft px-4 py-3">
                  <p className="text-xl font-bold">Which rule?</p>
                  <div className="flex flex-wrap gap-2">
                    {rules.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => {
                          setRule(r.id);
                          setStep("say");
                        }}
                        className="min-h-12 rounded-full border-4 border-teal bg-white px-4 text-xl font-bold text-teal hover:bg-teal hover:text-white"
                      >
                        {r.chip ?? r.phrase}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )
        )}
      </div>
    </Modal>
  );
}
