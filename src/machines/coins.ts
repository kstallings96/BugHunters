import { specFor } from "@/generation/specs";
import { doubleCoins } from "./ai/coins";
import { aiOutput, missingLine, parseNumber, symbolsNotNumber, wrongLine } from "./classify";
import type { Inputs, Machine, Output } from "./types";

/**
 * Practice app since the fall week: Coin Doubler. The buggy version is the
 * AI's own code (src/machines/ai/coins.js), nothing planted. parseInt with
 * no checks, so a word or blank → "??? coins", "2.5" → 4 (the .5 is lost),
 * and "-5" → "-10 coins".
 * Reference: a number, nothing below zero, doubled.
 */
const coinsText = (n: number) => (n === 1 ? "1 coin" : `${n} coins`);

export const coins: Machine = {
  id: "coins",
  name: "Coin Doubler",
  icon: "💰",
  purpose: "A power-up that doubles your coins.",
  request: specFor("coins").kidPrompt,
  prompt: specFor("coins").kidPrompt,
  fields: [{ id: "coins", label: "Coins", kind: "number" }],
  buggy: ({ coins: c }: Inputs): Output => aiOutput(doubleCoins(c)),
  reference: ({ coins: c }: Inputs): Output => {
    if (c === "") return { type: "not_allowed", text: "You left it blank.", rule: "empty" };
    if (c.trim() === "") return { type: "not_allowed", text: "You left it blank.", rule: "spaces_only" };
    const n = parseNumber(c);
    if (n === null && symbolsNotNumber(c)) return { type: "not_allowed", text: "Type just the number, no symbols.", rule: "special" };
    if (n === null) return { type: "not_allowed", text: "That's not a number.", rule: "wrong_type" };
    if (n < 0) return { type: "not_allowed", text: "You can't have fewer than 0 coins.", rule: "negative" };
    return { type: "result", text: coinsText(n * 2) };
  },
  debatable: () => false,
  // Both versions answer but disagree: a decimal, with its end cut off.
  resultBugKind: () => "decimal",
  messages: ["You left it blank.", "That's not a number.", "Type just the number, no symbols.", "You can't have fewer than 0 coins."],
  otherAnswers: ({ coins: c }) => {
    const n = parseNumber(c);
    return n === null ? ["0 coins", "2 coins"] : [coinsText(n), coinsText(n + 2)];
  },
  pseudocode: ["coins = the first whole number in the Coins box", 'show coins × 2 + " coins"'],
  realLines: [[2], [3]],
  rules: [{ id: "double", phrase: "doubles my coins", chip: "Double my coins" }],
  bugs: [
    { kind: "wrong_type", example: { coins: "cat" }, tryThis: "Type a word.", rule: "double" },
    { kind: "empty", example: { coins: "" }, tryThis: "Leave it empty.", rule: "double" },
    { kind: "spaces_only", example: { coins: "  " }, tryThis: "Type only spaces.", rule: "double" },
    { kind: "special", example: { coins: "10!" }, tryThis: "Put a symbol after the number, like 10!", rule: "double" },
    { kind: "decimal", example: { coins: "2.5" }, tryThis: "Try a number with a point in it, like 2.5.", rule: "double" },
    // -5 → "-10 coins" is doubled all right; whether you can have -5 coins, the request doesn't say.
    { kind: "negative", example: { coins: "-5" }, tryThis: "Try a number below zero, like -5." },
  ],
  // Practice never reaches the line question; these keep it complete.
  fixFor: (kind) => {
    if (kind === "negative")
      return missingLine(
        [1],
        'if coins is below 0 → say "You can\'t have fewer than 0 coins."',
        'if coins is 0 → say "You can\'t have fewer than 0 coins."',
        'if coins is above 0 → say "You can\'t have fewer than 0 coins."',
      );
    if (kind === "decimal" || kind === "special")
      return wrongLine(
        1,
        "coins = what's in the Coins box, only if ALL of it is a number",
        "coins = the last whole number in the Coins box",
        "coins = the first digit in the Coins box",
      );
    return missingLine(
      [1],
      'if coins is blank or not a number → say "That\'s not a number."',
      'if coins is blank → say "That\'s not a number."',
      'if coins is 0 → say "That\'s not a number."',
    );
  },
};
