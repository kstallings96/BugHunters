function salePrice(price, percentOff) {
  const p = parseFloat(price);
  const discount = parseFloat(percentOff);
  const finalPrice = p * (1 - (discount / 100));
  return "Sale price: $" + finalPrice.toFixed(2);
}
