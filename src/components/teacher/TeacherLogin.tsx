"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { BigButton } from "@/components/ui";

const PROBLEM: Record<number, string> = { 401: "That's not the password.", 429: "Too many tries. Wait a minute, then try again." };

export function TeacherLogin({ on }: { on: boolean }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await fetch("/api/teacher/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    }).catch(() => null);
    setBusy(false);
    if (res?.ok) router.refresh();
    else setProblem(PROBLEM[res?.status ?? 0] ?? "Couldn't sign in. Check the connection and try again.");
  }

  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center gap-5 px-6">
      <h1 className="text-4xl font-bold">Teacher view</h1>
      {on ? (
        <form onSubmit={submit} className="flex flex-col gap-4">
          <label className="flex flex-col gap-2 text-xl font-bold">
            Password
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="min-h-14 rounded-2xl border-4 border-line bg-white px-4 text-xl outline-none focus:border-teal"
            />
          </label>
          {problem && (
            <p role="alert" className="text-xl font-bold text-danger">
              {problem}
            </p>
          )}
          <BigButton type="submit" disabled={!password || busy}>
            Open
          </BigButton>
        </form>
      ) : (
        <p className="text-xl">The teacher view is off. Set TEACHER_PASSWORD (8 characters or more) on the server to turn it on.</p>
      )}
    </main>
  );
}
