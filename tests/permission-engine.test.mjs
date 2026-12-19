import assert from "node:assert/strict";
import { mergePermissionOverrides, permissionAllowed } from "../fresh-app/permission-engine.js";

const merged = mergePermissionOverrides(
  { fees: { view: true, add: false }, inventory: { view: true, add: true } },
  { fees: { view: false, edit: true } }
);
assert.deepEqual(merged, {
  fees: { view: false, add: false, edit: true },
  inventory: { view: true, add: true }
});
assert.equal(permissionAllowed(merged, "fees", "view"), false, "explicit user deny overrides role grant");
assert.equal(permissionAllowed(merged, "fees", "add"), false, "role deny remains in force when user has no override");
assert.equal(permissionAllowed(merged, "fees", "edit"), true, "explicit user grant overrides role setting");
assert.equal(permissionAllowed(merged, "inventory", "view"), true, "unmodified role grants remain available");
assert.equal(permissionAllowed(merged, "inventory", "delete"), false, "missing permissions remain denied");
console.log("Permission engine tests passed: user overrides take precedence per action without erasing unrelated role grants.");
