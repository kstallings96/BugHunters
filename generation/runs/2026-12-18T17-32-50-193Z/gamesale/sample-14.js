function salePrice(price, percentOff) {
  const p = parseFloat(price);
  const discount = parseFloat(percentOff);
  const final = p - (p * (discount / 100));
  return "Sale price: $" + final.toFixed(2);
}
