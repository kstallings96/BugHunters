// Written by google/gemini-3.1-flash-lite via OpenRouter: generation/runs/2026-12-18T17-32-50-193Z/gamesale/sample-14.js
// Copied unchanged except for `export` and nothing else.
// See generation/DISCLOSURE.md.
export function salePrice(price, percentOff) {
  const p = parseFloat(price);
  const discount = parseFloat(percentOff);
  const final = p - (p * (discount / 100));
  return "Sale price: $" + final.toFixed(2);
}
