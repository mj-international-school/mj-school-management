export function defaultRolePermissions(role = "") {
  // Access is deny-by-default. The Director configures every role in the ERP.
  return {};
}

export function mergePermissionOverrides(rolePermissions = {}, userPermissions = {}) {
  const merged = {};
  for (const moduleName of new Set([...Object.keys(rolePermissions || {}), ...Object.keys(userPermissions || {})])) {
    merged[moduleName] = { ...(rolePermissions?.[moduleName] || {}), ...(userPermissions?.[moduleName] || {}) };
  }
  return merged;
}
export function permissionAllowed(permissions, moduleName, actionName) {
  return permissions?.[moduleName]?.[actionName] === true;
}
