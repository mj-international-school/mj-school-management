export function stockMovementDelta(movement = {}) {
  const quantity = finite(movement.quantity);
  if (["Purchase", "Return", "Sales Return", "Exchange In", "Opening Stock"].includes(movement.transactionType)) return quantity;
  if (["Sale", "Damaged", "Lost", "Donated", "Exchange Out"].includes(movement.transactionType)) return -quantity;
  if (movement.transactionType === "Adjustment") return movement.adjustmentSign === "Add" ? quantity : -quantity;
  return 0;
}
export function calculateAvailableStock(item = {}, movements = []) {
  const opening = Math.max(0, finite(item.openingStock));
  const delta = movements.filter(x => x.sku === item.sku).reduce((sum, x) => sum + stockMovementDelta(x), 0);
  return Math.round((opening + delta + Number.EPSILON) * 1000) / 1000;
}
function finite(value) { const n = Number(value); return Number.isFinite(n) ? n : 0; }
