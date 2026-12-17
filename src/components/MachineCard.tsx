"use client";

import type { FormEvent, ReactNode } from "react";
import { Bubble } from "@/components/Bubble";
import { clean } from "@/lib/clean";
import { ruleSpans, type Inputs, type Machine, type Output } from "@/machines";

/**
 * One AI-built machine: name, purpose, client note, the AI's confident
 * badge, inputs, Try it, and the output. Inputs are plain text fields (not
 * type="number", which would block letters and empty values).
 */
export function MachineCard({
  machine,
  values,
  onChange,
  onTry,
  output,
  disabled = false,
  highlightField,
  inputTip,
  tagged = [],
}: {
  machine: Machine;
  values: Inputs;
  onChange: (values: Inputs) => void;
  onTry: () => void;
  output: Output | null;
  disabled?: boolean;
  /** Draws attention to one input (tutorial). */
  highlightField?: string;
  /** A speech bubble beside the input row saying what to type (practice). */
  inputTip?: ReactNode;
  /** Rule ids the student tapped before testing: underlined in the request. */
  tagged?: string[];
}) {
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!disabled) onTry();
  }

  return (
    <section className="flex min-h-0 flex-col gap-3 overflow-hidden rounded-3xl border-4 border-ink bg-white p-5 shadow-[6px_6px_0_var(--ink)]">
      <div className="flex items-center gap-3">
        <span className="text-5xl leading-none" aria-hidden="true">
          {machine.icon}
        </span>
        <div className="flex flex-1 flex-wrap items-baseline gap-x-4">
          <h2 className="text-3xl font-bold">{machine.name}</h2>
          <p className="text-xl text-ink-soft">{machine.purpose}</p>
        </div>
      </div>

      {machine.request && (
        <p className="rounded-2xl bg-amber-soft px-4 py-2 text-lg leading-snug">
          <span className="font-bold">Request:</span> &ldquo;
          <Underlined text={machine.request} rules={(machine.rules ?? []).filter((r) => tagged.includes(r.id))} />
          &rdquo;
        </p>
      )}
      {machine.clientNote && (
        <p className="rounded-2xl bg-amber-soft px-4 py-2 text-lg leading-snug">
          {machine.clientNote}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <p className="rounded-full border-2 border-teal/40 bg-teal/5 px-4 py-1 text-base font-bold text-teal">✅ Built and tested by AI.</p>
        <p className="rounded-full border-2 border-amber bg-amber-soft px-4 py-1 text-base font-bold">Your job: try lots of different inputs to break it.</p>
      </div>

      <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
        {machine.fields.map((f) => (
          <label key={f.id} className="flex flex-col gap-1">
            <span className="text-lg font-bold text-ink-soft">{f.label}</span>
            {f.kind === "select" ? (
              <select
                value={values[f.id] ?? ""}
                onChange={(e) =>
                  onChange({ ...values, [f.id]: e.target.value })
                }
                className="h-14 min-w-36 rounded-2xl border-4 border-line bg-white px-3 text-xl font-bold outline-none focus:border-teal"
              >
                {f.options!.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                inputMode={f.kind === "number" ? "decimal" : "text"}
                autoComplete="off"
                spellCheck={false}
                value={values[f.id] ?? ""}
                onChange={(e) =>
                  onChange({ ...values, [f.id]: e.target.value })
                }
                className={`h-14 rounded-2xl border-4 bg-white px-4 text-2xl font-bold outline-none focus:border-teal ${
                  f.kind === "number" ? "w-40" : "w-80"
                } ${highlightField === f.id ? "border-amber ring-4 ring-amber/40" : "border-line"}`}
              />
            )}
          </label>
        ))}
        <button
          type="submit"
          disabled={disabled}
          className="h-14 rounded-2xl border-b-4 border-teal-dark bg-teal px-8 text-xl font-bold text-white shadow-sm active:translate-y-0.5 active:border-b-2 disabled:opacity-50"
        >
          Try it ▶
        </button>
        {inputTip && (
          <Bubble point="left" className="ml-2 min-w-0 flex-1 basis-60">
            {inputTip}
          </Bubble>
        )}
      </form>

      {machine.display === "monster" && output?.type === "result" ? (
        <Monster name={output.text} />
      ) : (
        <div
          className="flex min-h-20 max-w-[36rem] items-center rounded-2xl border-4 border-dashed border-line bg-paper px-5"
          aria-live="polite"
        >
          {output ? (
            // whitespace-pre keeps every space the machine printed, and a very
            // long greeting is allowed to run off the edge: both are bugs
            // students should be able to see.
            <p
              className={`text-3xl font-bold whitespace-pre ${output.type !== "result" ? "text-danger" : ""}`}
            >
              {clean(output.text)}
            </p>
          ) : null}
        </div>
      )}
    </section>
  );
}

/** The request with the rules the student tapped underlined. Same words, nothing added. */
function Underlined({ text, rules }: { text: string; rules: NonNullable<Machine["rules"]> }) {
  const parts: ReactNode[] = [];
  let at = 0;
  for (const s of ruleSpans(text, rules)) {
    if (s.start < at) continue;
    parts.push(text.slice(at, s.start));
    parts.push(
      <u key={s.start} className="decoration-teal decoration-4 underline-offset-4">
        {text.slice(s.start, s.end)}
      </u>,
    );
    at = s.end;
  }
  parts.push(text.slice(at));
  return <>{parts}</>;
}

/** Starting values for a machine's fields (selects start on their first option). */
export function blankInputs(machine: Machine): Inputs {
  return Object.fromEntries(
    machine.fields.map((f) => [
      f.id,
      f.kind === "select" ? f.options![0].value : "",
    ]),
  );
}

/**
 * The Monster Namer's output: a friendly monster with its name on a tag
 * beside it. The tag keeps every space the app printed (whitespace-pre),
 * so stray spaces and a blank name are visible bugs.
 */
export function Monster({ name }: { name: string }) {
  const shown = clean(name);
  return (
    <div className="flex items-center gap-4" aria-live="polite" aria-label={name.trim() ? `The monster is named ${shown}` : "A monster with no name"}>
      <svg viewBox="0 0 160 120" className="h-28 w-36 shrink-0" aria-hidden="true">
        <path d="M44 30 L36 6 L58 24 Z M116 30 L124 6 L102 24 Z" fill="#f59e0b" />
        <path d="M24 112 Q14 40 80 22 Q146 40 136 112 Z" fill="#7c3aed" stroke="#5b21b6" strokeWidth="4" />
        <circle cx="80" cy="58" r="20" fill="#fff" stroke="#5b21b6" strokeWidth="3" />
        <circle cx="84" cy="61" r="9" fill="#1e1b4b" />
        <circle cx="87" cy="57" r="3" fill="#fff" />
        <path d="M50 88 Q80 108 110 88" fill="#1e1b4b" />
        <path d="M60 92 L64 100 L68 94 Z M92 94 L96 100 L100 92 Z" fill="#fff" />
      </svg>
      <p className="min-h-14 min-w-40 rounded-2xl border-4 border-[#5b21b6] bg-[#ede9fe] px-4 py-1 text-center font-mono text-4xl leading-tight font-bold whitespace-pre text-[#3b0764]">
        {shown}
      </p>
    </div>
  );
}
