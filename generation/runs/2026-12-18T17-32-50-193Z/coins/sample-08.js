function doubleCoins(coins) {
  const amount = parseInt(coins);
  if (isNaN(amount)) {
    return "Invalid input";
  }
  return (amount * 2) + " coins";
}
