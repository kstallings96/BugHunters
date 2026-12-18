function salePrice(price, percentOff) {
  const p = parseFloat(price);
  const d = parseFloat(percentOff);
  const finalPrice = p * (1 - (d / 100));
  return "Sale price: $" + finalPrice.toFixed(2);
}
