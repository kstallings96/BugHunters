function doubleCoins(coins) {
  const parts = coins.split(' ');
  const number = parseInt(parts[0], 10);
  const label = parts.slice(1).join(' ');
  return (number * 2) + (label ? " " + label : "");
}
