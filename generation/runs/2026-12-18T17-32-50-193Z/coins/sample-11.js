function doubleCoins(coins) {
  const parts = coins.split(' ');
  const amount = parseInt(parts[0], 10);
  const label = parts.slice(1).join(' ');
  return (amount * 2) + (label ? ' ' + label : '');
}
