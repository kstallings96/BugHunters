import { specFor } from "@/generation/specs";
import { salePrice as aiSalePrice } from "./ai/sale";
import { aiOutput, classifyNumberField, missingLine, parseMoney, parsePercent, symbolsNotNumber, wrongLine } from "./classify";
import type { Category, Fix, Inputs, Machine, Output } from "./types";

/**
 * Sale Price (number machine A or B). Price minus a percent off.
 * Buggy: the AI's own code (src/machines/ai/sale.js), unchanged. No checks,
 * so 150% off gives a negative price, -20% off raises the price, a
 * negative price goes through, blank or words → $???, "$40" → $??? (the
 * dollar sign), and parseFloat reads "1.2.3" as 1.2. "20%" works.
 * Reference: money may start with "$", percent may end with "%"; prices
 * can't be below zero; discounts go from 0% to 100% (the request). Same
 * formula and two decimals as the AI's, so ordinary answers match exactly.
 */

const salePrice = (p: number, off: number) => `Sale price: $${(p - p * (off / 100)).toFixed(2)}`;

// Lines: 1 read price, 2 read off, 3 compute, 4 show.
// Near misses: "and" for "or", the wrong box, a check that only covers this one input.
const FIXES: Partial<Record<Category, Fix>> = {
  out_of_range: missingLine(
    [2, 3],
    'if % off is below 0 or above 100 → say "Discounts go from 0% to 100%."',
    'if % off is above 0 or below 100 → say "Discounts go from 0% to 100%."',
    'if price is below 0 or above 100 → say "Discounts go from 0% to 100%."',
  ),
  negative: missingLine(
    [1, 2, 3],
    'if price is below 0 → say "Prices can\'t be below zero."',
    'if % off is below 0 → say "Prices can\'t be below zero."',
    'if price is 0 → say "Prices can\'t be below zero."',
  ),
  empty: missingLine(
    [2, 3],
    'if price or % off is blank → say "You left it blank."',
    'if price or % off is 0 → say "You left it blank."',
    "if price or % off is blank → sale = 0",
  ),
  spaces_only: missingLine(
    [2, 3],
    'if price or % off is blank or only spaces → say "You left it blank."',
    'if price or % off is blank → say "You left it blank."',
    'if price or % off has a space in it → say "You left it blank."',
  ),
  wrong_type: missingLine(
    [2, 3],
    'if price or % off is not a number → say "That\'s not a number."',
    'if price or % off is a number → say "That\'s not a number."',
    'if price or % off is a word → say "That\'s not a number."',
  ),
  special: wrongLine(
    1,
    'price = the number in the Price box, after a "$" if there is one',
    'price = "$" + the first number in the Price box',
    "price = what's in the Price box, without any numbers",
  ),
};

type Num = { ok: true; n: number } | { ok: false; out: Output };

function read(raw: string, what: string, parse: (s: string) => number | null): Num {
  const no = (text: string, rule: Category): Num => ({ ok: false, out: { type: "not_allowed", text, rule } });
  if (raw === "") return no(`You left the ${what} blank.`, "empty");
  if (raw.trim() === "") return no(`You left the ${what} blank.`, "spaces_only");
  const n = parse(raw);
  if (n === null && symbolsNotNumber(raw)) return no("Type just the number, no symbols.", "special");
  return n === null ? no("That's not a number.", "wrong_type") : { ok: true, n };
}

export const sale: Machine = {
  id: "sale",
  name: "Sale Price",
  icon: "🏷️",
  purpose: "Tells you the price after a discount.",
  request: "Discounts go from 0% to 100%.",
  prompt: specFor("sale").kidPrompt,
  fields: [
    { id: "price", label: "Price ($)", kind: "number" },
    { id: "off", label: "% off", kind: "number" },
  ],
  buggy: ({ price, off }: Inputs): Output => aiOutput(aiSalePrice(price, off)),
  reference: ({ price, off }: Inputs): Output => {
    const p = read(price, "price", parseMoney);
    if (!p.ok) return p.out;
    if (p.n < 0) return { type: "not_allowed", text: "Prices can't be below zero.", rule: "negative" };
    const o = read(off, "% off", parsePercent);
    if (!o.ok) return o.out;
    if (o.n < 0 || o.n > 100) return { type: "not_allowed", text: "Discounts go from 0% to 100%.", rule: "out_of_range" };
    return { type: "result", text: salePrice(p.n, o.n) };
  },
  rulesBroken: ({ price, off }) => {
    const broken: Category[] = [];
    const p = read(price, "price", parseMoney);
    if (!p.ok) broken.push((p.out as { rule: Category }).rule);
    else if (p.n < 0) broken.push("negative");
    // The AI's code can't read a "$" (it shows $???).
    if (p.ok && /^\s*\$/.test(price)) broken.push("special");
    const o = read(off, "% off", parsePercent);
    if (!o.ok) broken.push((o.out as { rule: Category }).rule);
    else if (o.n < 0 || o.n > 100) broken.push("out_of_range");
    return broken;
  },
  extraCategories: ({ off }) => {
    const o = parsePercent(off);
    if (o === null) return [];
    if (o === 0 || o === 100) return ["boundary"];
    return o < 0 || o > 100 ? ["out_of_range"] : [];
  },
  // "$40" is not debatable here: the app doesn't refuse it, it breaks ($???).
  debatable: () => false,
  // Both versions answer but disagree: "$40" ($???) or "1.2.3" read as 1.2.
  resultBugKind: (_inputs, categories) => (categories.includes("special") ? "special" : categories.includes("wrong_type") ? "wrong_type" : categories[0]),
  messages: ["You left the price blank.", "You left the % off blank.", "That's not a number.", "Type just the number, no symbols.", "Prices can't be below zero.", "Discounts go from 0% to 100%."],
  goodInputs: { price: "40", off: "25" },
  otherAnswers: ({ price }) => {
    const p = parseMoney(price);
    return [salePrice(0, 0), p !== null && p > 0 ? salePrice(p, 0) : "Sale price: $10.00"];
  },
  pseudocode: [
    "price = the first number in the Price box",
    "% off = the first number in the % off box",
    "sale = price − price × % off ÷ 100",
    'show "Sale price: $" + sale, with 2 decimals',
  ],
  realLines: [[2], [3], [4], [5]],
  fixFor: (kind, inputs) => {
    // A symbol after a number ("40%" as a price) is read as just the number, like "1.2.3".
    const symbolBox = symbolsNotNumber(inputs.price ?? "") ? "price" : symbolsNotNumber(inputs.off ?? "") ? "off" : null;
    if (kind === "wrong_type" || (kind === "special" && symbolBox)) {
      const box = kind === "special" ? symbolBox! : classifyNumberField(inputs.price ?? "").includes("wrong_type") ? "price" : "off";
      // "1.2.3" starts like a number and gets read as 1.2: the line that reads it is guilty.
      // "half" can't be read at all: a check is missing.
      // The code calls each box by its label: "price" and "% off".
      const name = box === "price" ? "price" : "% off";
      const label = box === "price" ? "Price" : "% off";
      if (Number.isFinite(parseFloat(inputs[box] ?? "")))
        return wrongLine(
          box === "price" ? 1 : 2,
          `${name} = what's in the ${label} box, only if ALL of it is a number`,
          `${name} = the last number in the ${label} box`,
          `${name} = the first digit in the ${label} box`,
        );
    }
    return FIXES[kind] ?? FIXES.wrong_type!;
  },
  rules: [
    { id: "price", phrase: "the sale price", chip: "Show the sale price" },
    { id: "range", phrase: "Discounts go from 0% to 100%" },
  ],
  bugs: [
    {
      kind: "out_of_range",
      example: { price: "40", off: "150" },
      tryThis: "Try more than 100% off, like 150%. Or try -20%.",
      rule: "range",
      hint: "Nothing checks the % off. The check has to come before the app works out the sale.",
    },
    {
      kind: "negative",
      example: { price: "-40", off: "25" },
      tryThis: "Try a price below zero.",
      rule: "price",
      hint: "Nothing checks for a price below zero. The check has to come before the app works out the sale.",
    },
    { kind: "empty", example: { price: "", off: "25" }, tryThis: "Leave a box empty.", rule: "price", hint: "Nothing checks for a blank box. The check has to come before the app works out the sale." },
    { kind: "spaces_only", example: { price: "40", off: "  " }, tryThis: "Type only spaces in a box.", rule: "price", hint: "Nothing checks for a box with only spaces." },
    { kind: "wrong_type", example: { price: "40", off: "half" }, tryThis: "Type a word instead of a number.", rule: "price", hint: "Look at the lines that read the boxes." },
    { kind: "special", example: { price: "$50", off: "20" }, tryThis: "Type the price with a dollar sign, like $50.", rule: "price", hint: "Look for the line that reads the Price box." },
  ],
  decisions: [
    {
      id: "cents",
      about: "whether prices show cents",
      applies: (_inputs, shown) => shown.type === "result" && /\.\d\d$/.test(shown.text) && !shown.text.includes("-"),
      example: { price: "40", off: "25" },
      tryThis: "Try $40 at 25% off. It says $30.00. Should a game shop show cents?",
      line: 4,
      fix: 'show "Sale price: $" + sale, rounded to whole dollars',
      hint: "Look for the line that shows the answer.",
    },
  ],
};
