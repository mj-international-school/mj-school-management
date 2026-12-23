import test from "node:test";
import assert from "node:assert/strict";
import { DOCUMENT_CATALOG } from "../erp/documents-engine.js";

test("central document catalog contains all approved school-wide categories", () => {
  const names = DOCUMENT_CATALOG.map(item => item.name);
  assert.equal(DOCUMENT_CATALOG.length, 12);
  assert.equal(new Set(names).size, names.length);
  for (const required of [
    "Student Records",
    "Staff & Teacher Records",
    "Parent & Guardian Records",
    "School Administration & Legal",
    "Finance & Accounts",
    "Transport",
    "Academic Department",
    "HR & Employee Management",
    "Infrastructure & Assets",
    "Vendors & Suppliers",
    "Safety, Medical & Emergency",
    "Events, Activities & Communications"
  ]) assert.ok(names.includes(required), "missing category: " + required);
});

test("every category has subcategories and document types", () => {
  let typeCount = 0;
  for (const category of DOCUMENT_CATALOG) {
    const subcategories = Object.entries(category.sub);
    assert.ok(subcategories.length > 0, category.name + " has no subcategories");
    for (const [name, types] of subcategories) {
      assert.ok(name.trim(), category.name + " has an empty subcategory");
      assert.ok(Array.isArray(types) && types.length > 0, name + " has no document types");
      assert.equal(new Set(types).size, types.length, name + " has duplicate document types");
      typeCount += types.length;
    }
  }
  assert.ok(typeCount >= 100, "expected a comprehensive catalog; found " + typeCount);
});
