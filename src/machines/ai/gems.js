// Written by google/gemini-3.1-flash-lite via OpenRouter: generation/runs/2026-12-18T17-32-50-193Z/gems/sample-08.js
// Copied unchanged except for `export` and the PLANTED lines marked below.
// See generation/DISCLOSURE.md.
export function levelsToPlay(itemCost, gemsPerLevel) {
  const cost = parseFloat(itemCost);
  const gems = parseFloat(gemsPerLevel);

  // PLANTED by the research team (the AI wrote `isNaN(cost) || isNaN(gems) || gems <= 0`): a blank or a word as the cost now gets through.
  if (isNaN(gems) || gems <= 0) {
    return "0 levels";
  }

  // PLANTED by the research team (the AI wrote Math.ceil): rounds to the nearest level, not up.
  const levelsNeeded = Math.round(cost / gems);

  return levelsNeeded === 1 ? "1 level" : levelsNeeded + " levels";
}
