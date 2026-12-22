export function defaultRolePermissions(role = "") {
  const normalized = String(role || "").trim().toLowerCase().replace(/[ -]+/g, "_");
  const result = {};
  const grant = (modules, actions) => {
    for (const moduleName of modules) {
      result[moduleName] = { ...(result[moduleName] || {}) };
      for (const action of actions) result[moduleName][action] = true;
    }
  };
  if (normalized === "principal") {
    grant(["students","fees","income","attendance","aiAcademics","exams","staff","leaveRequests","holidays","inventory","reports"], ["view","add","edit"]);
  } else if (normalized === "vice_principal") {
    grant(["students","attendance","aiAcademics","exams","leaveRequests","holidays","reports","schedules"], ["view","add","edit"]);
  } else if (normalized === "teacher") {
    grant(["students","attendance","aiAcademics","exams","leaveRequests","holidays"], ["view"]);
    grant(["students","attendance","aiAcademics","exams","leaveRequests"], ["add"]);
    grant(["attendance","aiAcademics","exams"], ["edit"]);
  }
  return result;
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
