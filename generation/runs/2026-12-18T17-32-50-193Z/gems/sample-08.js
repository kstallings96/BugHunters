function levelsToPlay(itemCost, gemsPerLevel) {
  const cost = parseFloat(itemCost);
  const gems = parseFloat(gemsPerLevel);

  if (isNaN(cost) || isNaN(gems) || gems <= 0) {
    return "0 levels";
  }

  const levelsNeeded = Math.ceil(cost / gems);

  return levelsNeeded === 1 ? "1 level" : levelsNeeded + " levels";
}
