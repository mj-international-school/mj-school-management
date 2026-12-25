export function defaultRolePermissions(role = "") {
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

const LEGACY_GROUPS = {
  students: ["studentAchievements", "students"],
  exams: ["seatingPlans", "examPlans", "examMarks"],
  fees: ["charges", "payments", "discounts", "feeDiscounts", "feeStructures", "studentTransportFees"],
  staff: ["payrollRecords", "staffAdvances", "staff", "teacherIncomeAssignments", "staffLedger", "staffTasks", "staffTraining"],
  attendance: ["staffAttendance", "teacherAttendance", "adminAttendance", "otherStaffAttendance"],
  inventory: ["inventoryItems", "purchaseOrders", "stockMovements"],
  schedules: ["personSchedules", "substituteDuties"],
  communication: ["notices"],
  library: ["libraryBooks", "libraryTransactions"],
  schoolDetails: ["schoolSettings"],
  holidays: ["schoolHolidays"],
  accounts: ["expenses", "vendors", "vendorBills", "schoolOtherIncome", "cashSales", "salesReturns", "cashClosings", "cashbook", "accountSettings", "bankReconciliations"],
  assets: ["schoolAssets"],
  schoolOperations: ["schoolVisitors", "schoolComplaints", "parentMeetings", "schoolInspections"],
  studentHealth: ["studentHealth"],
  schoolDocuments: ["schoolDocuments"],
  backupCentre: ["backupCentre"],
  aiAcademics: ["homework", "classwork", "assignments", "holidayHomework", "academicResources", "academicAttachments", "teachingDiary", "remedialPlans", "academicTests", "questionBank", "assignmentSubmissions"],
  permissions: ["rolePermissions"]
};

export function legacyPermissionKey(moduleKey) {
  for ( (const [group, members] of Object.entries(LEGACY_GROUPS)) ) {
    if (members.includes(moduleKey)) return group;
  }
  return moduleKey;
}

export function modulePermissionEntries(items = []) {
  const seen = new Set();
  return items.filter(item => item?.key && !seen.has(item.key) && seen.add(item.key))
    .map(item => ({ key: item.key, label: item.label || item.key, collection: item.collection || item.key }));
}

export function permissionForModule(matrix = {}, moduleKey, action = "view") {
  if (typeof matrix?.[moduleKey]?.[action] === "boolean") return matrix[moduleKey][action];
  const legacy = legacyPermissionKey(moduleKey);
  return typeof matrix?.[legacy]?.[action] === "boolean" ? matrix[legacy][action] : false;
}

export function migrateLegacyPermissionMatrix(matrix = {}, moduleKeys = []) {
  const migrated = { ...(matrix || {}) };
  for (const section of ["roles", "users"]) {
    const source = matrix?.[section] || {};
    migrated[section] = {};
    for (const [principal, permissions] of Object.entries(source)) {
      const next = { ...(permissions || {}) };
      for (const key of moduleKeys) {
        if (!next[key]) {
          const legacy = legacyPermissionKey(key);
          if (permissions?.[legacy]) next[key] = { ...permissions[legacy] };
        }
      }
      migrated[section][principal] = next;
    }
  }
  return migrated;
}
