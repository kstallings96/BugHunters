function salePrice(price, percentOff) {
  const original = parseFloat(price);
  const discount = parseFloat(percentOff);
  const finalPrice = original * (1 - (discount / 100));
  
  if (isNaN(original) || isNaN(discount)) {
    return "Sale price: $0.00";
  }

  return "Sale price: $" + finalPrice.toFixed(2);
}
