import { specFor } from "@/generation/specs";
import { levelsToPlay } from "./ai/gems";
import { aiOutput, missingLine, parseNumber, symbolsNotNumber, wrongLine } from "./classify";
import type { Category, Fix, Inputs, Machine, Output } from "./types";

/**
 * Gem Shop (number machine A or B since the fall week; replaces Savings
 * Planner). How many levels to play to save up for an item?
 * Buggy: the AI's own code (src/machines/ai/gems.js) with two lines planted
 * by the research team (no sample had either bug):
 *   blank or a word as the item cost → "??? levels"          (planted, loud)
 *   rounding  rounds to the NEAREST level, not up            (planted, silent)
 * and the AI's own: 0 gems a level → "0 levels", and the same "0 levels"
 * for a blank, a word or a number below zero; a cost below zero → "-4
 * levels"; "1.2.3" read as 1.2, "20%" as 20.
 * The request didn't say: what happens if a level gives 0 gems. Reference
 * answer: refuse ("You need more than 0 gems a level."). Any reasonable
 * choice is fine, so "It should say" is never marked wrong for it.
 */

const levels = (n: number) => (n === 1 ? "1 level" : `${n} levels`);
const NEED_GEMS = "You need more than 0 gems a level.";

type Num = { ok: true; n: number } | { ok: false; out: Output & { rule: Category } };

function read(raw: string, what: string, below: string): Num {
  const no = (text: string, rule: Category): Num => ({ ok: false, out: { type: "not_allowed", text, rule } });
  if (raw === "") return no(`You left the ${what} blank.`, "empty");
  if (raw.trim() === "") return no(`You left the ${what} blank.`, "spaces_only");
  const n = parseNumber(raw);
  if (n === null && symbolsNotNumber(raw)) return no("Type just the number, no symbols.", "special");
  if (n === null) return no("That's not a number.", "wrong_type");
  if (n < 0) return no(below, "negative");
  return { ok: true, n };
}
const readCost = (raw = "") => read(raw, "item cost", "The item cost can't be below zero.");
const readGems = (raw = ""): Num => {
  const g = read(raw, "gems per level", NEED_GEMS);
  return g.ok && g.n === 0 ? { ok: false, out: { type: "not_allowed", text: NEED_GEMS, rule: "zero" } } : g;
};

// Lines: 1 read cost, 2 read gems, 3 the check, 4 divide and round, 5 show.
// Near misses: the wrong box, a limit one off, rounding the other way.

/** Line 3 answers "0 levels" for gems it can't use. One fixed line covers zero, below zero, blank and words. */
const CHECK = wrongLine(
  3,
  `if gems per level is not a number, or is 0 or below → say "${NEED_GEMS}"`,
  `if item cost is not a number, or is 0 or below → say "${NEED_GEMS}"`,
  `if gems per level is not a number, or is above 0 → say "${NEED_GEMS}"`,
);
const ROUND = wrongLine(
  4,
  "levels = item cost ÷ gems per level, rounded UP to a whole level",
  "levels = item cost ÷ gems per level, rounded DOWN to a whole level",
  "levels = gems per level ÷ item cost, rounded UP to a whole level",
);
const COST: Partial<Record<Category, Fix>> = {
  negative: missingLine(
    [1, 2, 3],
    'if item cost is below 0 → say "The item cost can\'t be below zero."',
    'if gems per level is below 0 → say "The item cost can\'t be below zero."',
    'if item cost is above 0 → say "The item cost can\'t be below zero."',
  ),
  empty: missingLine(
    [1, 2, 3],
    'if item cost is blank → say "You left it blank."',
    'if item cost is 0 → say "You left it blank."',
    'if gems per level is blank → say "You left it blank."',
  ),
  spaces_only: missingLine(
    [1, 2, 3],
    'if item cost is blank or only spaces → say "You left it blank."',
    'if item cost is blank → say "You left it blank."',
    'if item cost has a space in it → say "You left it blank."',
  ),
  wrong_type: missingLine(
    [1, 2, 3],
    'if item cost is not a number → say "That\'s not a number."',
    'if item cost is a number → say "That\'s not a number."',
    'if gems per level is not a number → say "That\'s not a number."',
  ),
};

/** "1.2.3" gets read as 1.2: the line that reads that box should take the number only if it's ALL a number. */
function misread(line: number, name: string, box: string): Fix {
  return wrongLine(
    line,
    `${name} = what's in the ${box} box, only if ALL of it is a number`,
    `${name} = the last number in the ${box} box`,
    `${name} = the first digit in the ${box} box`,
  );
}

export const gems: Machine = {
  id: "gems",
  name: "Gem Shop",
  icon: "💎",
  purpose: "Tells you how many levels to play for an item.",
  request: specFor("gems").kidPrompt,
  prompt: specFor("gems").kidPrompt,
  fields: [
    { id: "cost", label: "Item cost (gems)", kind: "number" },
    { id: "gems", label: "Gems per level", kind: "number" },
  ],
  buggy: ({ cost, gems: g }: Inputs): Output => aiOutput(levelsToPlay(cost, g)),
  reference: ({ cost, gems: g }: Inputs): Output => {
    const c = readCost(cost);
    if (!c.ok) return c.out;
    const per = readGems(g);
    if (!per.ok) return per.out;
    return { type: "result", text: levels(Math.ceil(c.n / per.n)) };
  },
  rulesBroken: ({ cost, gems: g }) => [readCost(cost), readGems(g)].flatMap((r) => (r.ok ? [] : [r.out.rule])),
  extraCategories: ({ cost, gems: g }) => {
    const c = parseNumber(cost);
    const per = parseNumber(g);
    // Boundaries: 0 gems a level, one level is exactly enough, a free item.
    return per === 0 || c === 0 || (c !== null && c === per) ? ["boundary"] : [];
  },
  debatable: () => false,
  // Both versions answer but disagree: the nearest-level rounding.
  resultBugKind: () => "rounding",
  messages: ["You left the item cost blank.", "You left the gems per level blank.", "That's not a number.", "Type just the number, no symbols.", "The item cost can't be below zero.", NEED_GEMS],
  goodInputs: { cost: "20", gems: "5" },
  otherAnswers: ({ cost, gems: g }) => {
    const c = parseNumber(cost);
    const per = parseNumber(g);
    if (c !== null && per !== null && per > 0 && c >= 0) return [levels(Math.floor(c / per)), levels(Math.ceil(c / per) + 1)];
    return [levels(1), levels(2)];
  },
  pseudocode: [
    "item cost = the first number in the Item cost box",
    "gems per level = the first number in the Gems per level box",
    'if gems per level is not a number, or is 0 or below → say "0 levels"',
    "levels = item cost ÷ gems per level, rounded to the nearest whole level",
    'show levels + " levels"',
  ],
  realLines: [[2], [3], [5, 6, 7], [9], [11]],
  plantedLines: [5, 9],
  fixFor: (kind, inputs) => {
    if (kind === "rounding") return ROUND;
    const c = readCost(inputs.cost);
    const inCost = !c.ok && c.out.rule === kind;
    const starts = Number.isFinite(parseFloat(inputs[inCost ? "cost" : "gems"] ?? ""));
    // "1.2.3" and "20%" start like a number, so the line that reads the box is guilty.
    if ((kind === "wrong_type" || kind === "special") && starts) return inCost ? misread(1, "item cost", "Item cost") : misread(2, "gems per level", "Gems per level");
    return inCost ? (COST[kind] ?? COST.wrong_type!) : CHECK;
  },
  rules: [
    { id: "levels", phrase: "How many levels to play" },
    { id: "round", phrase: "Round up to whole levels" },
  ],
  bugs: [
    { kind: "rounding", example: { cost: "10", gems: "3" }, tryThis: "Try an item for 10 gems, with 3 gems a level. That takes 4 levels.", rule: "round", hint: "Look for the line that does the rounding." },
    // 0 gems a level: the request doesn't say, so "0 levels" is the AI's choice.
    { kind: "zero", example: { cost: "20", gems: "0" }, tryThis: "Try 0 gems a level. You'd never get there, but it says 0 levels.", hint: "Look for the line that says “0 levels”." },
    { kind: "empty", example: { cost: "", gems: "5" }, tryThis: "Leave a box empty.", rule: "levels", hint: "Nothing checks for a blank item cost. The check has to come before the app divides." },
    { kind: "spaces_only", example: { cost: "  ", gems: "5" }, tryThis: "Type only spaces in a box.", rule: "levels", hint: "Nothing checks for an item cost that's only spaces." },
    { kind: "wrong_type", example: { cost: "cat", gems: "5" }, tryThis: "Type a word instead of a number.", rule: "levels", hint: "Nothing checks that the item cost is a number." },
    {
      kind: "negative",
      example: { cost: "-20", gems: "5" },
      tryThis: "Try an item cost below zero.",
      rule: "levels",
      hint: "Nothing checks for a cost below zero. The check has to come before the app divides.",
    },
    { kind: "special", example: { cost: "20%", gems: "5" }, tryThis: "Put a symbol after the cost, like 20%. It ignores it.", rule: "levels", hint: "Look for the lines that read the boxes." },
  ],
};
