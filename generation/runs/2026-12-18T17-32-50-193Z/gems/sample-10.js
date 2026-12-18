function levelsToPlay(itemCost, gemsPerLevel) {
  const cost = parseFloat(itemCost);
  const gems = parseFloat(gemsPerLevel);

  if (isNaN(cost) || isNaN(gems) || gems <= 0) {
    return "Invalid input";
  }

  const levels = Math.ceil(cost / gems);
  const label = levels === 1 ? "level" : "levels";

  return `${levels} ${label}`;
}
