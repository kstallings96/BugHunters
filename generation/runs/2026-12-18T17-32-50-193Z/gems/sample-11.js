function levelsToPlay(itemCost, gemsPerLevel) {
  const cost = parseFloat(itemCost);
  const gems = parseFloat(gemsPerLevel);

  if (isNaN(cost) || isNaN(gems) || gems <= 0) {
    return "Invalid input";
  }

  const levelsNeeded = Math.ceil(cost / gems);
  const levelText = levelsNeeded === 1 ? "level" : "levels";

  return levelsNeeded + " " + levelText;
}
