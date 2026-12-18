function salePrice(price, percentOff) {
  const p = parseFloat(price);
  const discount = parseFloat(percentOff);

  if (isNaN(p) || isNaN(discount) || p < 0 || discount < 0 || discount > 100) {
    return "Sale price: $Invalid input";
  }

  const finalPrice = p - (p * (discount / 100));
  return "Sale price: $" + finalPrice.toFixed(2);
}
