function salePrice(price, percentOff) {
  const p = parseFloat(price);
  const discount = parseFloat(percentOff);
  const result = p - (p * (discount / 100));
  return "Sale price: $" + result.toFixed(2);
}
