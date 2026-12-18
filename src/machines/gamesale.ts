import { specFor } from "@/generation/specs";
import { salePrice } from "./ai/gamesale";
import { aiOutput } from "./classify";
import { sale } from "./sale";
import type { Inputs, Machine, Output } from "./types";

/**
 * Game Sale (number machine A or B since the fall week; replaces Sale
 * Price). Buggy: the AI's own code (src/machines/ai/gamesale.js), nothing
 * planted. For the new request the model wrote the same four steps as in
 * Sale Price, so the bugs, plain-language code and fixes are shared: blank
 * or words → $???, 150% off → a negative price, -20% off raises it.
 * The request didn't say: whether prices show cents ("$30.00"). All 15
 * samples chose cents; the format we asked for didn't mention them.
 */
export const gamesale: Machine = {
  ...sale,
  id: "gamesale",
  name: "Game Sale",
  purpose: "Shows the sale price in the game shop.",
  request: specFor("gamesale").kidPrompt,
  prompt: specFor("gamesale").kidPrompt,
  buggy: ({ price, off }: Inputs): Output => aiOutput(salePrice(price, off)),
  // On a working answer, the choice beside "$30.00" is the same price without cents: that's what the request left open.
  otherAnswers: (inputs) => {
    const right = sale.reference(inputs, { today: new Date() });
    const n = right.type === "result" ? Number(right.text.replace("Sale price: $", "")) : NaN;
    return Number.isFinite(n) ? [`Sale price: $${Math.round(n)}`] : sale.otherAnswers(inputs);
  },
  rules: [
    { id: "price", phrase: "Show the sale price" },
    { id: "range", phrase: "Discounts go from 0% to 100%" },
  ],
};
