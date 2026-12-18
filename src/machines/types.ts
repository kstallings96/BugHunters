/**
 * The machine engine: small tools "an AI built", each with a buggy version
 * (what students see) and a correct reference version (used for scoring).
 * Everything here is pure, so it can be unit-tested and re-run server-side.
 */

/**
 * Since the fall week (Dec 2026): coins (practice), gems, gamesale, monster.
 * allowance, savings and sale are the October apps, kept so those sessions
 * still export and score as they were played.
 */
export type MachineId = "coins" | "gems" | "gamesale" | "monster" | "allowance" | "savings" | "sale";

/** Kinds of input. An input can have several. Also used as bug-kind names. */
export type Category =
  | "normal"
  | "zero"
  | "negative"
  | "decimal"
  | "huge"
  | "empty"
  | "spaces_only"
  | "extra_spaces"
  | "wrong_type"
  | "special"
  | "very_long"
  | "boundary"
  | "out_of_range"
  /** Bug kind only (never an input category): a typical input, rounded the wrong way. */
  | "rounding"
  /** Bug kind only: the bonus raffle's last name never wins. */
  | "off_by_one"
  /** Found kind only: a choice the request left to the AI (a Decision, by id). */
  | "decided";

/** Student-facing names, e.g. "Busted! You found a Zero bug". */
export const CATEGORY_LABEL: Record<Category, string> = {
  normal: "Normal",
  zero: "Zero",
  negative: "Negative",
  decimal: "Decimal",
  huge: "Too big",
  empty: "Blank",
  spaces_only: "Spaces only",
  extra_spaces: "Extra spaces",
  wrong_type: "Not a number",
  special: "Symbols",
  very_long: "Too long",
  boundary: "Limit",
  out_of_range: "Out of range",
  rounding: "Rounding",
  off_by_one: "Off by one",
  decided: "The AI decided",
};

/** "a Zero bug", "an Out of range bug". */
export function withArticle(label: string): string {
  return `${/^[aeiou]/i.test(label) ? "an" : "a"} ${label}`;
}

export interface Field {
  id: string;
  label: string;
  kind: "number" | "text" | "select";
  options?: { value: string; label: string }[];
  /** Text fields: more characters than this counts as "very long" (default LONG_TEXT). */
  longAt?: number;
}

/** One kind of bug a machine has, with an example for the missed-bug reveal. */
export interface KnownBug {
  kind: Category;
  /** An input that shows it (for code questions about bugs the student missed). */
  example: Inputs;
  /** "Try $0 a week." */
  tryThis: string;
  /**
   * The request rule this bug breaks (a `rules` id). Absent: the request
   * doesn't say, so the AI decided ("who decided?"). An answer that looks
   * broken is a loud bug either way.
   */
  rule?: string;
  /** For "Which line made this bug?": one nudge after a wrong first tap. */
  hint?: string;
}

/** A rule in the request: a phrase students can tap, and the chip text in Busted!. */
export interface RequestRule {
  id: string;
  /** Exactly as it appears in the prompt (any case). */
  phrase: string;
  /** Shorter text for the Busted! chip, if the phrase is long. */
  chip?: string;
}

/**
 * Something the request doesn't cover, where the AI made a choice that
 * isn't a bug against the reference ("whether prices show cents"). Found
 * only by calling it "The request didn't say".
 */
export interface Decision {
  id: string;
  /** "whether prices show cents": finishes "The request didn't say …". */
  about: string;
  /** Does this try show the AI's choice? */
  applies: (inputs: Inputs, shown: Output) => boolean;
  example: Inputs;
  tryThis: string;
  /** The line of pseudocode where the AI made the choice. */
  line: number;
  /** One way the line could read instead (shown after the fix prompt). */
  fix: string;
  hint: string;
}

/** What's wrong with a try, as students classify it in Busted!. */
export type BugClass = "loud" | "silent" | "unspecified";

/** Raw text of every field, exactly as typed (never pre-trimmed). */
export type Inputs = Record<string, string>;

export type Output =
  | { type: "result"; text: string }
  /** The reference refuses the input; `rule` is the kind of input it refused. */
  | { type: "not_allowed"; text: string; rule: Category }
  /** The AI's app refuses the input in its own words ("Invalid input"). Counts as refusing. */
  | { type: "message"; text: string };

export interface Context {
  /** "Today" for date machines; the client's local date. */
  today: Date;
}

export interface Machine {
  id: MachineId;
  name: string;
  icon: string;
  /** One sentence. */
  purpose: string;
  /** One line: what the person asked the AI for. Defines what's correct. */
  request?: string;
  /** Optional note from the person who asked for the tool. */
  clientNote?: string;
  /** How the output is drawn: plain text, or as a name tag on a monster. */
  display?: "text" | "monster";
  /** What the student asked the AI for, word for word (the prompt the model got). */
  prompt: string;
  /** Every kind of bug this machine has, for the missed-bug reveal. */
  bugs: KnownBug[];
  /** The rules in the request (2 or 3), tapped before testing and offered in Busted!. */
  rules?: RequestRule[];
  /** Choices the request left to the AI that aren't bugs ("who decided?"). */
  decisions?: Decision[];
  /** Bug names that read better for this machine ("Has numbers" for a name). */
  labels?: Partial<Record<Category, string>>;
  fields: Field[];
  /** What students see. */
  buggy: (inputs: Inputs, ctx: Context) => Output;
  /** What the tool should do. */
  reference: (inputs: Inputs, ctx: Context) => Output;
  /**
   * Every rule this input breaks, not just the first one the reference
   * checks (a name can be too long AND have numbers). Kinds not in `bugs`
   * are ignored.
   */
  rulesBroken?: (inputs: Inputs, ctx: Context) => Category[];
  /** Machine-specific categories (boundary, out of range), added to the generic ones. */
  extraCategories?: (inputs: Inputs, ctx: Context) => Category[];
  /** For a debatable input: what the request doesn't say ("if a name can have a "-""). */
  debatableWhy?: (inputs: Inputs) => string;
  /** Inputs people could reasonably disagree about. */
  debatable: (inputs: Inputs, ctx: Context) => boolean;
  /**
   * Bug kind when both versions give a result but the results differ (no
   * reference rule to name it), e.g. the grade boundaries.
   */
  resultBugKind?: (inputs: Inputs, categories: Category[]) => Category;
  /**
   * Plausible outputs for "It should say…", offered beside the correct one
   * (and what the machine actually said).
   */
  otherAnswers: (inputs: Inputs) => string[];
  /** Every message the correct version can refuse with (wrong-but-believable choices when it refuses). */
  messages: string[];
  /** An ordinary input, used to find each box's own message when several boxes are wrong. */
  goodInputs?: Inputs;
  /** The message for each rule, for a one-box input that breaks several (a long name with numbers). */
  ruleMessages?: Partial<Record<Category, string>>;
  /** The code in plain words, one line each (the line question after each app). */
  pseudocode: string[];
  /**
   * "Show real code": for each pseudocode line, its lines in the AI's
   * JavaScript as shown (src/machines/ai/source.ts, counted from 1).
   */
  realLines?: number[][];
  /** Lines of that JavaScript the research team changed (planted bugs). */
  plantedLines?: number[];
  /** How to fix this bug: a line that's wrong, or a line that's missing. */
  fixFor: (kind: Category, inputs: Inputs) => Fix;
}

/**
 * Bonus code question for one bug, in two parts. A wrong line: find the
 * line, then pick its fixed version. A missing check: pick the check, then
 * where it goes. Wrong choices are near misses (the wrong variable, a limit
 * off by one, a check that only works for this one input).
 */
export type Fix =
  | { type: "wrong_line"; line: number; options: string[]; answer: number }
  /** validAfter: every gap the check works in (0 = before line 1). */
  | { type: "missing_line"; after: number; validAfter: number[]; options: string[]; answer: number };

export interface Evaluation {
  categories: Category[];
  buggy: Output;
  reference: Output;
  /** Buggy and reference differ, and the input isn't debatable. */
  revealsBug: boolean;
  /** The bug this input shows: the first rule the correct version checks. */
  bugKind: Category | null;
  /**
   * Every kind of bug this input shows (bugKind first), when it breaks several
   * rules at once, like a 16-letter name with numbers in it. Empty if no bug.
   */
  bugKinds: Category[];
  /**
   * The app refused in its own words ("Invalid input") where refusing is
   * right. Not a bug; a Busted! on it is Debatable: is the message clear
   * enough? Kept apart from `debatable`, which the harness skips.
   */
  unclearMessage: boolean;
  debatable: boolean;
}

export type BustedVerdict = "real" | "false_alarm" | "debatable";
