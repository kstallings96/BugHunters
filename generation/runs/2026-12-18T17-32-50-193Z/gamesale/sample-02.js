function salePrice(price, percentOff) {
  const originalPrice = parseFloat(price);
  const discount = parseFloat(percentOff);
  const finalPrice = originalPrice - (originalPrice * (discount / 100));
  return "Sale price: $" + finalPrice.toFixed(2);
}
