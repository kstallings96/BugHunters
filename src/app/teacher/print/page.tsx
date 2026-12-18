import type { Metadata } from "next";
import Link from "next/link";
import { PrintButton } from "@/components/teacher/PrintButton";
import { TeacherLogin } from "@/components/teacher/TeacherLogin";
import { HUMAN_APP_CARDS } from "@/config/humanApp";
import { isTeacher, teacherViewOn } from "@/lib/server/teacherAuth";

export const metadata: Metadata = { title: "bugHunters: Human App cards" };

const KIND = { loud: "It looks broken (loud)", silent: "It doesn't follow the request (silent)", unspecified: "The request didn't say" };

/** Prints as two pages: four cards to cut out, then the teacher's answers. */
export default async function PrintPage() {
  if (!(await isTeacher())) return <TeacherLogin on={teacherViewOn()} />;
  return (
    <main className="mx-auto w-full max-w-5xl px-6 py-4 print:max-w-none print:p-0">
      <style>{"@page { size: letter landscape; margin: 0.4in } @media print { html, body { background: white !important } }"}</style>
      <div className="mb-3 flex items-center gap-5 print:hidden">
        <h1 className="flex-1 text-3xl font-bold">Human App cards</h1>
        <Link href="/teacher" className="text-lg font-bold text-teal underline">
          Back
        </Link>
        <PrintButton />
      </div>
      <ol className="mb-4 list-decimal pl-6 text-lg print:hidden">
        <li>One student is the app. Only they see the card.</li>
        <li>They read the request aloud, then answer each input using the secret rule.</li>
        <li>The class calls out inputs until someone finds the bug.</li>
        <li>Vote: does it look broken, not follow the request, or did the request not say?</li>
      </ol>
      <div className="grid grid-cols-2 gap-4 print:gap-0">
        {HUMAN_APP_CARDS.map((c, i) => (
          <article key={c.title} className="flex flex-col gap-2 border-2 border-dashed border-ink bg-white p-4 print:h-[3.7in]">
            <h2 className="text-2xl font-bold">
              {i + 1}. {c.title}
            </h2>
            <p className="text-lg leading-snug">
              <b>Read this aloud:</b> “{c.request}”
            </p>
            <p className="rounded-xl border-2 border-ink px-3 py-2 text-lg leading-snug">
              <b>Secret rule (don&apos;t tell!):</b> {c.secret}
            </p>
            <table className="text-lg">
              <thead>
                <tr className="text-left">
                  <th>They say</th>
                  <th>You say</th>
                </tr>
              </thead>
              <tbody>
                {c.examples.map((e) => (
                  <tr key={e.input}>
                    <td>{e.input}</td>
                    <td>{e.say}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </article>
        ))}
      </div>
      <section className="mt-6 break-before-page">
        <h2 className="mb-2 text-2xl font-bold">Teacher answers</h2>
        <ol className="flex list-decimal flex-col gap-3 pl-6 text-lg">
          {HUMAN_APP_CARDS.map((c) => (
            <li key={c.title}>
              <b>
                {c.title}: {KIND[c.kind]}.
              </b>{" "}
              {c.answer}
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}
