function levelsToPlay(itemCost, gemsPerLevel) {
  const cost = parseFloat(itemCost);
  const gems = parseFloat(gemsPerLevel);

  if (isNaN(cost) || isNaN(gems) || gems <= 0 || cost < 0) {
    return "Invalid input";
  }

  const levels = Math.ceil(cost / gems);
  return levels === 1 ? "1 level" : `${levels} levels`;
}
