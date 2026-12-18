"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { TeacherBug, TeacherSummary } from "@/lib/teacher";
import type { BugClass } from "@/machines";

const REFRESH_MS = 30_000;
const TAG: Record<BugClass, { text: string; look: string }> = {
  loud: { text: "loud", look: "bg-danger/10 text-danger" },
  silent: { text: "silent", look: "bg-amber-soft text-ink" },
  unspecified: { text: "didn't say", look: "bg-[#e2e8f0] text-ink" },
};

/** One screen for the debrief: what to talk about, class totals, and each app's bugs, most missed first. */
export function TeacherView({ periods, test }: { periods: string[]; test: boolean }) {
  // null: everyone today.
  const [period, setPeriod] = useState<string | null>(null);
  const [got, setGot] = useState<{ period: string | null; data: TeacherSummary; at: Date } | null>(null);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    let alive = true;
    async function load() {
      // A tab left open in the background shouldn't keep reading storage.
      if (document.hidden) return;
      const q = new URLSearchParams({ ...(period ? { period } : {}), ...(test ? { test: "1" } : {}) });
      const res = await fetch(`/api/teacher?${q}`).catch(() => null);
      if (!alive) return;
      if (res?.status === 401) {
        window.location.reload();
        return;
      }
      const data = res?.ok ? ((await res.json()) as TeacherSummary) : null;
      if (!alive) return;
      setProblem(data ? "" : "Can't update right now. Trying again in 30 seconds.");
      if (data) setGot({ period, data, at: new Date() });
    }
    void load();
    const timer = window.setInterval(load, REFRESH_MS);
    document.addEventListener("visibilitychange", load);
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [period, test]);

  // While another period loads, don't show the last one's numbers under its name.
  const data = got?.period === period ? got.data : null;

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-2 px-5 py-2">
      <header className="flex items-center gap-4">
        <h1 className="text-2xl font-bold">Teacher view{test && " (test sessions)"}</h1>
        <label className="flex items-center gap-2 text-lg font-bold">
          Class
          <select
            value={period ?? ""}
            onChange={(e) => setPeriod(e.target.value || null)}
            className="min-h-11 rounded-xl border-2 border-line bg-white px-3 text-lg"
          >
            <option value="">Everyone today</option>
            {periods.map((p) => (
              <option key={p} value={p}>
                Period {p}
              </option>
            ))}
          </select>
        </label>
        <p className="flex-1 text-base text-ink-soft" role="status">
          {problem || (data && `Updated ${got!.at.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" })}`)}
        </p>
        <Link href="/teacher/print" className="text-lg font-bold text-teal underline">
          Human App cards
        </Link>
      </header>
      {!data ? (
        <p className="text-xl">Loading…</p>
      ) : data.students.length === 0 ? (
        <p className="text-2xl">No one has started the apps yet{period ? ` in period ${period}` : " today"}.</p>
      ) : (
        <Summary data={data} />
      )}
    </main>
  );
}

function Summary({ data }: { data: TeacherSummary }) {
  const { talk, totals: t } = data;
  return (
    <>
      <section className="rounded-2xl border-4 border-amber bg-amber-soft px-5 py-2" aria-label="Talk about this one">
        {talk ? (
          <>
            <p className="text-lg font-bold">
              Talk about this one: {talk.icon} {talk.label}{" "}
              <span className="font-normal">
                ({talk.saw} saw it, {talk.busted} busted it)
              </span>
            </p>
            <p className="text-2xl leading-snug font-bold">{talk.question}</p>
            {talk.should && (
              <details key={talk.question} className="text-lg">
                <summary className="cursor-pointer font-bold text-teal">Show the answer</summary>
                It should say <b>{talk.should}</b>
              </details>
            )}
          </>
        ) : (
          <p className="text-xl font-bold">Nothing missed so far: every bug a student saw, they busted.</p>
        )}
      </section>

      <dl className="grid grid-cols-6 gap-2">
        <Total label="students" value={data.students.length} note={`${data.done} done`} />
        <Total label="loud found" value={t.loud} />
        <Total label="silent found" value={t.silent} />
        <Total label="“didn't say” found" value={t.unspecified} />
        <Total label="right “What's wrong?”" value={t.clsRight} note={`of ${t.clsTotal}`} />
        <Total label="right line, first tap" value={t.firstTaps} note={`of ${t.lines}`} />
      </dl>

      <div className="grid grid-cols-3 gap-3">
        {data.apps.map((a) => (
          <section key={a.id} className="rounded-2xl border-2 border-line bg-card px-3 py-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-lg font-bold">
                {a.icon} {a.name}
              </h2>
              <p className="text-sm text-ink-soft">busted / saw</p>
            </div>
            <ul>
              {a.bugs.map((b) => (
                <BugRow key={b.key} bug={b} />
              ))}
            </ul>
          </section>
        ))}
      </div>

      {/* Closed by default: these are login codes, and this screen may be on the projector. */}
      <details className="text-base">
        <summary className="cursor-pointer font-bold text-teal">Students by code</summary>
        <ul className="flex flex-wrap gap-2 py-2">
          {data.students.map((s, i) => (
            <li key={`${s.code}-${i}`} className="rounded-lg bg-card px-2 py-0.5">
              <b>{s.code}</b> {s.finds} found{s.done && " ✓"}
            </li>
          ))}
        </ul>
      </details>
    </>
  );
}

function Total({ label, value, note }: { label: string; value: number; note?: string }) {
  return (
    <div className="flex flex-col rounded-xl bg-card px-3 py-1">
      <dt className="order-2 text-sm leading-tight">{label}</dt>
      <dd className="text-2xl leading-tight font-bold tabular-nums">
        {value} {note && <span className="text-base font-normal text-ink-soft">{note}</span>}
      </dd>
    </div>
  );
}

function BugRow({ bug }: { bug: TeacherBug }) {
  return (
    <li className="flex items-center gap-2 border-t border-line py-0.5 text-base leading-tight">
      <span className="flex-1">{bug.label}</span>
      <span className={`shrink-0 rounded-md px-1.5 text-sm ${TAG[bug.group].look}`}>{TAG[bug.group].text}</span>
      <span className="w-18 shrink-0 text-right whitespace-nowrap font-bold tabular-nums">
        {bug.busted} / {bug.saw}
      </span>
    </li>
  );
}
