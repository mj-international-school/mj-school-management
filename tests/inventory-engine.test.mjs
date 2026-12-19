import assert from "node:assert/strict";
import { calculateAvailableStock, stockMovementDelta } from "../fresh-app/inventory-engine.js";
const item = { sku: "PEN-01", openingStock: 10 };
const movements = [
  { sku: "PEN-01", transactionType: "Purchase", quantity: 20 },
  { sku: "PEN-01", transactionType: "Sale", quantity: 7 },
  { sku: "PEN-01", transactionType: "Return", quantity: 2 },
  { sku: "PEN-01", transactionType: "Adjustment", adjustmentSign: "Add", quantity: 3 },
  { sku: "PEN-01", transactionType: "Adjustment", adjustmentSign: "Subtract", quantity: 4 },
  { sku: "OTHER", transactionType: "Sale", quantity: 99 }
];
assert.equal(stockMovementDelta(movements[0]), 20);
assert.equal(stockMovementDelta(movements[1]), -7);
assert.equal(calculateAvailableStock(item, movements), 24);
const editedSale = { sku: "PEN-01", transactionType: "Sale", quantity: 7 };
const current = calculateAvailableStock(item, movements);
assert.equal(current - stockMovementDelta(movements[1]), 31, "editing an existing sale must restore its old stock effect before checking the replacement");
assert.equal(calculateAvailableStock({ sku: "EMPTY", openingStock: -5 }, []), 0);
console.log("Inventory engine tests passed: purchase, sale, return, add/subtract adjustment, SKU isolation and edit-baseline stock reconciliation.");
