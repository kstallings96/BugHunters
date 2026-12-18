import type { Inputs, MachineId } from "@/machines/types";

/**
 * What the generation script asks the model for, per machine, and the
 * edge-case battery each generated sample is run against.
 *
 * Prompts are kid-style (how students actually ask) plus the one-line
 * request, because the request defines what's correct. The FORMAT block
 * only pins down the function's shape and output strings so every sample
 * drops into the same UI and can be checked automatically; it must never
 * hint at validation, or we'd be planting the absence of bugs.
 */

export interface GenSpec {
  machine: MachineId;
  functionName: string;
  /** Argument order: the machine's field ids. */
  params: string[];
  kidPrompt: string;
  format: string;
  /** Inputs run against every sample (debatable ones are skipped). */
  battery: Inputs[];
}

const FORMAT_COMMON =
  "Write it as ONE plain JavaScript function, no HTML, no imports, no console.log. Every argument is the text the user typed, exactly as typed (a string). The function returns the string to show on the screen. Put the code in a single ```js block.";

export const GEN_SPECS: GenSpec[] = [
  {
    machine: "allowance",
    functionName: "doubleAllowance",
    params: ["allowance"],
    kidPrompt: "make an app that doubles my allowance",
    format: `${FORMAT_COMMON} Name it doubleAllowance(allowance). For an answer, return it like "$20".`,
    battery: [{ allowance: "10" }, { allowance: "2.5" }, { allowance: "cat" }, { allowance: "" }, { allowance: "   " }, { allowance: "$10" }, { allowance: "-5" }],
  },
  {
    machine: "savings",
    functionName: "weeksToSave",
    params: ["price", "saved"],
    kidPrompt: "make an app that tells me how many weeks to save for something. Round up to whole weeks.",
    format: `${FORMAT_COMMON} Name it weeksToSave(price, savedPerWeek). For an answer, return it like "4 weeks" (or "1 week").`,
    battery: [
      { price: "20", saved: "5" },
      { price: "10", saved: "3" },
      { price: "12.50", saved: "2.50" },
      { price: "20", saved: "20" },
      { price: "0", saved: "5" },
      { price: "20", saved: "0" },
      { price: "-20", saved: "5" },
      { price: "20", saved: "-5" },
      { price: "", saved: "5" },
      { price: "20", saved: "   " },
      { price: "twenty", saved: "5" },
      { price: "$20", saved: "5" },
      { price: "1.2.3", saved: "1" },
      { price: "20%", saved: "5" },
      { price: " 20", saved: "5" },
    ],
  },
  {
    machine: "sale",
    functionName: "salePrice",
    params: ["price", "off"],
    kidPrompt: "make an app that tells me the sale price when something is on sale. Discounts go from 0% to 100%.",
    format: `${FORMAT_COMMON} Name it salePrice(price, percentOff). For an answer, return it like "Sale price: $30" (round to cents).`,
    battery: [
      { price: "40", off: "25" },
      { price: "19.99", off: "15" },
      { price: "40", off: "0" },
      { price: "40", off: "100" },
      { price: "40", off: "25%" },
      { price: "40", off: "150" },
      { price: "40", off: "-20" },
      { price: "-40", off: "25" },
      { price: "", off: "25" },
      { price: "40", off: "   " },
      { price: "40", off: "half" },
      { price: "$40", off: "25" },
    ],
  },
  {
    machine: "monster",
    functionName: "monsterName",
    params: ["name"],
    kidPrompt: "make an app that names my monster. Monster names in ALL CAPS, up to 12 letters.",
    format: `${FORMAT_COMMON} Name it monsterName(name). For an answer, return just the name to show with the monster.`,
    battery: [
      { name: "Grizzle" },
      { name: "grizzle" },
      { name: "Abcdefghijk" },
      { name: "Abcdefghijkl" },
      { name: "Abcdefghijklm" },
      { name: "Fluffernutterbob" },
      { name: "" },
      { name: "    " },
      { name: "  Grizzle" },
      { name: "23" },
      { name: "Grizzle2" },
      { name: "Grizzle😀" },
      { name: "Mega-Bob" },
    ],
  },
  // --- Fall week (Dec 2026): apps that feel like parts of a game. The prompt is
  // exactly the request students see. Nothing in FORMAT may answer a "who
  // decided?" question (0 gems a level, cents on prices).
  {
    machine: "coins",
    functionName: "doubleCoins",
    params: ["coins"],
    kidPrompt: "Make a power-up that doubles my coins.",
    format: `${FORMAT_COMMON} Name it doubleCoins(coins). For an answer, return it like "20 coins".`,
    battery: [{ coins: "10" }, { coins: "0" }, { coins: "7" }, { coins: "2.5" }, { coins: "cat" }, { coins: "" }, { coins: "   " }, { coins: "-5" }, { coins: "1.2.3" }, { coins: "10!" }],
  },
  {
    machine: "gems",
    functionName: "levelsToPlay",
    params: ["cost", "gems"],
    kidPrompt: "How many levels to play to save up for an item? Each level gives the same gems. Round up to whole levels.",
    format: `${FORMAT_COMMON} Name it levelsToPlay(itemCost, gemsPerLevel). For an answer, return it like "4 levels" (or "1 level").`,
    battery: [
      { cost: "20", gems: "5" },
      { cost: "10", gems: "3" },
      { cost: "100", gems: "30" },
      { cost: "20", gems: "20" },
      { cost: "0", gems: "5" },
      { cost: "20", gems: "0" },
      { cost: "-20", gems: "5" },
      { cost: "20", gems: "-5" },
      { cost: "", gems: "5" },
      { cost: "20", gems: "   " },
      { cost: "twenty", gems: "5" },
      { cost: "1.2.3", gems: "1" },
      { cost: "20%", gems: "5" },
      { cost: " 20", gems: "5" },
    ],
  },
  {
    machine: "gamesale",
    functionName: "salePrice",
    params: ["price", "off"],
    kidPrompt: "Show the sale price in the game shop. Discounts go from 0% to 100%.",
    format: `${FORMAT_COMMON} Name it salePrice(price, percentOff). For an answer, start it with "Sale price: $".`,
    battery: [
      { price: "40", off: "25" },
      { price: "19.99", off: "15" },
      { price: "40", off: "0" },
      { price: "40", off: "100" },
      { price: "40", off: "25%" },
      { price: "40", off: "150" },
      { price: "40", off: "-20" },
      { price: "-40", off: "25" },
      { price: "", off: "25" },
      { price: "40", off: "   " },
      { price: "40", off: "half" },
      { price: "1.2.3", off: "25" },
      { price: "$40", off: "25" },
    ],
  },
];

/** Raffle Picker is random, so it gets its own statistical checks (see harness). */
export const RAFFLE_GEN = {
  functionName: "pickWinner",
  kidPrompt: "make an app that picks a raffle winner from a list of names. Pick one name at random. Everyone gets the same chance.",
  format: `${FORMAT_COMMON} Name it pickWinner(namesText). namesText is the names the user typed, one per line. Return the winner's name.`,
};

/** Asks the same model to test its own function (shown at the missed-bug reveal). */
export function testsPrompt(code: string, functionName: string, params: string[]): string {
  return `Here is a JavaScript function you wrote:\n\n\`\`\`js\n${code}\n\`\`\`\n\nWrite tests for ${functionName}. Reply with ONLY a JSON array, no other text. Each item: {"inputs": {${params
    .map((p) => `"${p}": "<text typed>"`)
    .join(", ")}}, "expects": "<what it should return>"}.`;
}

/** The generation spec for one machine (its kidPrompt is shown to students before the machine). */
export function specFor(machine: MachineId): GenSpec {
  return GEN_SPECS.find((s) => s.machine === machine)!;
}
