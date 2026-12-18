"use client";

import { Logo } from "@/components/Logo";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { INTAKE } from "@/config/survey";
import { endSession, logEvent, setStep } from "@/lib/logger";
import type { ClientSession } from "@/lib/types";
import { classify, MACHINES, PRACTICE_APP, type Category, type MachineId } from "@/machines";
import { BigButton, Modal } from "@/components/ui";
import { clean, shownText } from "@/lib/clean";
import { nicknameFor } from "@/lib/nickname";
import { postScore, scorePost } from "@/lib/score";
import { Briefing, Intro, Ready } from "./Intro";
import { Leaderboard } from "./Leaderboard";
import { AfterApp } from "./Reveal";
import { MachineStep, type BustedResult } from "./MachineStep";
import { EndScreen, SurveyScreen } from "./Screens";
import {
  categoryCounts,
  clearGame,
  gameFromProgress,
  isEdge,
  isNewBug,
  loadGame,
  codePoints,
  MAX_CODE_POINTS,
  newGame,
  PRACTICE_BUGS,
  practiceKind,
  practiceStage,
  progressStage,
  saveGame,
  scoreFor,
  STEP_OF,
  untriedKinds,
  type GameState,
  type Screen,
  type Try,
} from "./state";

/**
 * One student's session: two intake questions → intro and guided demo →
 * three apps (each: tap the request's rules, test, then what was hiding →
 * which line → fix prompt) → end with the class leaderboard. Every screen change logs
 * step_exit and step_enter; progress is kept in sessionStorage so a reload
 * lands on the same screen.
 */
export function Game({ session, onFinish }: { session: ClientSession; onFinish: () => void }) {
  const [game, setGame] = useState<GameState>(
    () => loadGame(session.id) ?? (session.progress ? gameFromProgress(session.progress) : newGame()),
  );
  const started = useRef(false);
  const machineFor = (g: GameState): MachineId | "raffle" | null =>
    g.screen === "tutorial"
      ? PRACTICE_APP
      : g.screen === "briefing" || g.screen === "machine" || g.screen === "between"
        ? session.machineOrder[g.machineIndex]
        : null;

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    setStep(STEP_OF[game.screen], machineFor(game));
    // New or server-resumed games announce where they are; a plain reload doesn't need to.
    if (!loadGame(session.id)) logEvent("step_enter", { screen: game.screen, machine_index: game.machineIndex, resumed: !!session.progress });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    saveGame(session.id, game);
  }, [session.id, game]);

  // The teacher view follows along: the score is saved with each new find,
  // each app finished and each line question (about 12 writes a student; not
  // every try or screen, because storage writes are paid).
  const appsDone = game.machineIndex + (game.screen === "between" ? 1 : 0);
  const reportKey = `${game.busted.length}|${appsDone}|${Object.keys(game.codePicks ?? {}).length}`;
  const reported = useRef("");
  useEffect(() => {
    if (reported.current === reportKey || game.screen === "end") return;
    const inApps = game.screen === "briefing" || game.screen === "machine" || game.screen === "between";
    if (!inApps) return;
    reported.current = reportKey;
    void postScore(session.token, scorePost(game, session.machineOrder, false));
    // Only the key decides when to report.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reportKey]);

  function go(screen: Screen, patch: Partial<GameState> = {}) {
    const now = Date.now();
    logEvent("step_exit", { screen: game.screen, ms: now - game.screenEnteredAt });
    const next: GameState = { ...game, ...patch, screen, screenEnteredAt: now };
    if (screen === "machine" && (game.screen !== "machine" || patch.machineIndex !== undefined)) next.machineStartedAt = now;
    setStep(STEP_OF[screen], machineFor(next));
    logEvent("step_enter", { screen, machine_index: next.machineIndex });
    setGame(next);
  }

  function addTry(machine: MachineId, t: Try) {
    setGame((g) => ({ ...g, tries: { ...g.tries, [machine]: [...(g.tries[machine] ?? []), t] } }));
  }

  function busted(machine: MachineId, r: BustedResult, counts: boolean) {
    if (!counts || !r.counted || !r.kind) return;
    const find = { machine, kind: r.kind, inputs: r.inputs, ...(r.decision ? { decision: r.decision } : {}), cls: r.cls, clsRight: r.clsRight === true };
    setGame((g) => ({ ...g, busted: [...g.busted, find] }));
  }

  function accept(machine: MachineId, via: "button" | "nudge", then: () => void) {
    const tries = game.tries[machine] ?? [];
    logEvent("accept_machine", {
      via,
      inputs_total: tries.length,
      edge_inputs: tries.filter(isEdge).length,
      category_counts: categoryCounts(tries),
      ms_on_machine: Date.now() - game.machineStartedAt,
    });
    then();
  }

  function finish() {
    logEvent("step_exit", { screen: game.screen, ms: Date.now() - game.screenEnteredAt });
    endSession({ busted: game.busted.length, score: scoreFor(game) });
    clearGame(session.id);
    onFinish();
  }

  const isNewKind = (machine: MachineId) => (kind: Category, decision?: string) => isNewBug(game.busted, machine, kind, decision);
  const counter = game.screen === "machine";
  // Students can stop any time before the end.
  const canStop = game.screen !== "end";
  const [stopping, setStopping] = useState(false);

  function stopEarly() {
    logEvent("quit_early", { screen: game.screen, machine_index: game.machineIndex, busted: game.busted.length });
    setStopping(false);
    go("end");
  }
  const board = <Leaderboard token={session.token} score={scorePost(game, session.machineOrder, true)} />;
  const end = <EndScreen busted={game.busted} score={scoreFor(game)} codePoints={codePoints(game)} codeMax={MAX_CODE_POINTS} onFinish={finish} leaderboard={board} />;

  let body: React.ReactNode;
  switch (game.screen) {
    case "intake_coding":
      body = <SurveyScreen key="coding" q={INTAKE[0]} onAnswer={() => go("intake_ai")} />;
      break;
    case "intake_ai":
      body = <SurveyScreen key="ai" q={INTAKE[1]} onAnswer={() => go("intro")} />;
      break;
    case "intro":
      body = <Intro onDone={() => go("tutorial")} />;
      break;
    case "tutorial":
      body = (
        <Tutorial
          game={game}
          onTry={(t) => addTry(PRACTICE_APP, t)}
          onBug={(kind) => setGame((g) => ({ ...g, practiceFound: [...(g.practiceFound ?? []), kind] }))}
          onDone={() => go("ready")}
        />
      );
      break;
    case "ready":
      body = <Ready count={session.machineOrder.length} nickname={nicknameFor(session.id)} onStart={() => go("briefing", { machineIndex: 0 })} />;
      break;
    case "briefing": {
      const id = session.machineOrder[game.machineIndex];
      body = <Briefing key={id} machine={MACHINES[id]} onStart={(tagged) => go("machine", { rulesTagged: { ...game.rulesTagged, [id]: tagged } })} />;
      break;
    }
    case "machine": {
      const id = session.machineOrder[game.machineIndex];
      const lastMachine = game.machineIndex >= session.machineOrder.length - 1;
      // Every app is followed by what was hiding, the line question and the fix prompt.
      const advance = () => go("between", { betweenStage: "reveal" });
      body = (
        <MachineStep
          key={id}
          machine={MACHINES[id]}
          tries={game.tries[id] ?? []}
          onTry={(t) => addTry(id, t)}
          isNewKind={isNewKind(id)}
          onBusted={(r) => busted(id, r, true)}
          acceptLabel={lastMachine ? "Looks good, I'm done →" : "Looks good, next app →"}
          countTries
          tagged={game.rulesTagged?.[id] ?? []}
          onAccept={(via) => accept(id, via, advance)}
          nudgeAt={game.machineStartedAt + session.nudgeSeconds * 1000}
          onNudge={() => {
            if (game.nudged[id]) return;
            logEvent("nudge_shown", { after_s: session.nudgeSeconds });
            setGame((g) => ({ ...g, nudged: { ...g.nudged, [id]: true } }));
          }}
        />
      );
      break;
    }
    case "between": {
      const id = session.machineOrder[game.machineIndex];
      const lastMachine = game.machineIndex >= session.machineOrder.length - 1;
      const stage = game.betweenStage ?? "reveal";
      const next = () => (lastMachine ? go("end") : go("briefing", { machineIndex: game.machineIndex + 1, betweenStage: "reveal" }));
      body = (
        <AfterApp
          key={`${id}-${stage}`}
          machine={id}
          busted={game.busted}
          last={lastMachine}
          stage={stage}
          onStage={(s) => setGame((g) => ({ ...g, betweenStage: s }))}
          onLine={(points, firstTap) =>
            setGame((g) => ({
              ...g,
              codePicks: { ...g.codePicks, [id]: points },
              firstTaps: firstTap ? [...new Set([...(g.firstTaps ?? []), id])] : (g.firstTaps ?? []),
            }))
          }
          onNext={next}
        />
      );
      break;
    }
    default:
      // "code" too: older saved games that were on the old code questions go to the end.
      body = end;
  }

  return (
    <div className={`flex flex-col ${counter || game.screen === "tutorial" || game.screen === "between" ? "h-dvh" : "min-h-dvh flex-1"}`}>
      <header className="flex h-14 shrink-0 items-center gap-5 border-b-2 border-line bg-card px-5">
        <Logo />
        <ProgressBar stage={progressStage(game.screen, game.machineIndex)} />
        {counter && <span className="shrink-0 rounded-full bg-amber-soft px-4 py-1 text-xl font-bold">{game.busted.length} busted</span>}
        {canStop && (
          <button
            type="button"
            onClick={() => {
              logEvent("quit_open", { screen: game.screen });
              setStopping(true);
            }}
            className="min-h-10 shrink-0 rounded-full border-2 border-line px-4 text-base font-bold text-ink-soft hover:bg-paper"
          >
            Stop
          </button>
        )}
        {/* The bug-hunter nickname, the same one the leaderboard shows; the real name stays small, for the teacher. */}
        <span className="flex shrink-0 flex-col items-end leading-tight">
          <span className="text-base font-bold text-teal">{nicknameFor(session.id)}</span>
          <span className="text-xs text-ink-soft">{session.firstName ? `${session.firstName} ${session.lastInitial}.` : session.studentCode}</span>
        </span>
      </header>
      {body}
      {stopping && (
        <Modal label="Stop playing?">
          <div className="flex flex-col gap-5 py-2 text-center">
            <h2 className="text-3xl font-bold">Stop playing?</h2>
            <p className="text-xl">That&apos;s OK! Everything you did so far is saved.</p>
            <div className="flex justify-center gap-4">
              <BigButton
                variant="secondary"
                onClick={() => {
                  logEvent("quit_cancel", { screen: game.screen });
                  setStopping(false);
                }}
              >
                Keep playing
              </BigButton>
              <BigButton onClick={stopEarly}>Stop</BigButton>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ----------------------------------------------------------- tutorial

/**
 * Intro screen 3: a guided demo on the Coin Doubler. Speech bubbles
 * walk through it: type 10 (it works), try different kinds of input until
 * it breaks, Busted!, then find a second, different kind of bug, so
 * students learn that apps usually have more than one. Hints show inside
 * Busted! too. Each stage is worked out from what the student has done.
 */
function Tutorial({
  game,
  onTry,
  onBug,
  onDone,
}: {
  game: GameState;
  onTry: (t: Try) => void;
  /** A new kind of practice bug busted (not the last one). */
  onBug: (kind: Category) => void;
  onDone: () => void;
}) {
  const tries = game.tries[PRACTICE_APP] ?? [];
  const found = game.practiceFound ?? [];
  const stage = practiceStage(tries, found);
  const isNew = (k: Category) => !found.some((f) => practiceKind(f) === practiceKind(k));
  const tag = (text: string) => <b className="rounded-md bg-white px-1.5">{text}</b>;
  const kinds = (list: string[]) => list.map((k, i) => <span key={k}>{i ? (i === list.length - 1 ? " or " : ", ") : ""}{tag(k)}</span>);
  const untried = untriedKinds(tries);
  const logged = useRef(0);

  useEffect(() => {
    if (logged.current === stage) return;
    logged.current = stage;
    logEvent("tutorial_step", { stage });
  }, [stage]);

  const inputTip: Record<number, ReactNode> = {
    1: (
      <>
        First, let&apos;s check if it works! Type <b className="rounded-md bg-white px-1.5">10</b> in the box, then tap Try it.
      </>
    ),
    2: (
      <>
        It works! Now try to {tag("break")} it. Try a different kind of input each time: {kinds(["a word", "blank", "zero", "a negative number"])}.
      </>
    ),
    4: (
      <>
        Nice! Apps usually have more than one bug. Try a different kind of input{untried.length ? <>: {kinds(untried)}</> : null}.
      </>
    ),
  };

  return (
    <MachineStep
      machine={MACHINES[PRACTICE_APP]}
      tries={tries}
      onTry={onTry}
      isNewKind={isNew}
      onBusted={(r) => {
        if (r.verdict !== "real" || !r.kind || !isNew(r.kind)) return;
        if (found.length + 1 >= PRACTICE_BUGS) onDone();
        else onBug(r.kind);
      }}
      highlightField={stage === 3 || stage === 5 ? undefined : "coins"}
      pulseBusted={stage === 3 || stage === 5}
      guide={{
        inputTip: inputTip[stage],
        bustedTip:
          stage === 3 || stage === 5
            ? bugCoach(
                tries.findLast((t) => t.revealsBug && (t.bugKinds ?? [t.bugKind]).some((k) => k && isNew(k))),
                stage === 5,
              )
            : undefined,
        answerTip: (t) => (t.revealsBug ? `${whyBug(t)}. What should the app say instead?` : "This one worked. Pick the try that broke it."),
        classTip: (t) => classTip(t),
        finishing: found.length + 1 >= PRACTICE_BUGS,
      }}
    />
  );
}

// ------------------------------------------------------------ progress

const PARTS = ["Questions", "Practice", "App 1", "App 2", "App 3", "Done"];

/** How far through the session the student is: finished parts filled, the current one outlined. */
function ProgressBar({ stage }: { stage: number }) {
  return (
    <ol className="flex flex-1 items-center gap-1.5" aria-label={`Progress: ${PARTS[stage]}`}>
      {PARTS.map((label, i) => (
        <li
          key={label}
          aria-current={i === stage ? "step" : undefined}
          className={`flex h-8 flex-1 items-center justify-center rounded-full text-sm font-bold ${
            i < stage || stage === PARTS.length - 1
              ? "bg-teal text-white"
              : i === stage
                ? "border-4 border-teal bg-teal/10 text-teal"
                : "bg-paper text-ink-soft"
          }`}
        >
          {i < stage || (stage === PARTS.length - 1 && i === stage) ? `✓ ${label}` : label}
        </li>
      ))}
    </ol>
  );
}

/** Says what just went wrong, in the student's own try. */
export function bugCoach(t: Try | undefined, again = false): string {
  const broke = again ? "You broke it again!" : "You broke it!";
  if (!t) return `${broke} Tap Busted! to report it.`;
  return `${broke} ${whyBug(t)}. Tap Busted! to report it.`;
}

/** Practice, in Busted!: which answer to "What's wrong?" fits this try, and why. */
export function classTip(t: Try): string {
  const c = t.revealsBug ? classify(MACHINES[PRACTICE_APP], t) : null;
  if (!c) return "This one worked. Pick the try that broke it.";
  if (c.classes[0] === "loud") return `“${shownText(t.output.text)}” isn't a number of coins. Tap “It looks broken”.`;
  if (c.classes[0] === "unspecified") return "The request doesn't say what to do with a number below zero. Tap “The request didn't say, so the AI decided”.";
  return `That isn't ${shownText(t.inputs.coins ?? "")} doubled. Tap “It doesn't follow the request”, then the rule.`;
}

/** Why a practice try is a bug, in a few words ("cat" isn't a number). */
export function whyBug(t: Try): string {
  if (t.bugKind === "empty" || t.bugKind === "spaces_only") return "You left it blank";
  if (t.bugKind === "negative") return "You can't have fewer than 0 coins";
  if (t.bugKind === "decimal") return `${clean(t.inputs.coins ?? "").trim()} doubled is ${Number(t.inputs.coins) * 2}`;
  return `"${clean(t.inputs.coins ?? "")}" isn't a number`;
}
