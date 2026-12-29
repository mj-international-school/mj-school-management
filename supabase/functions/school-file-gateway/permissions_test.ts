import { permissionAllowed } from "./permissions.ts";

Deno.test("no implicit file access for any school role", () => {
  const settings = {};
  for (const role of ["principal", "vice_principal", "teacher", "student", "accountant", "librarian", "driver", "sweeper", "unknown"]) {
    for (const action of ["view", "add", "edit", "delete"]) {
      if (role === "director") continue;
      if (permissionAllowed(settings, "user-1", role, "students", action)) {
        throw new Error(`Unexpected implicit grant: ${role} ${action}`);
      }
    }
  }
});

Deno.test("explicit role permission grants only the configured action", () => {
  const settings = { roles: { teacher: { attendance: { view: true, add: false } } } };
  if (!permissionAllowed(settings, "teacher-1", "teacher", "attendance", "view")) throw new Error("Explicit view grant was denied");
  if (permissionAllowed(settings, "teacher-1", "teacher", "attendance", "add")) throw new Error("Explicit false was ignored");
  if (permissionAllowed(settings, "teacher-1", "teacher", "attendance", "delete")) throw new Error("Unconfigured action was granted");
});

Deno.test("user-specific boolean overrides the role permission", () => {
  const settings = {
    roles: { teacher: { aiAcademics: { view: true, add: true } } },
    users: { "teacher-1": { aiAcademics: { view: false, add: true } } },
  };
  if (permissionAllowed(settings, "teacher-1", "teacher", "aiAcademics", "view")) throw new Error("User-specific denial did not override role grant");
  if (!permissionAllowed(settings, "teacher-1", "teacher", "aiAcademics", "add")) throw new Error("User-specific grant was not applied");
});

Deno.test("Director retains full file access", () => {
  for (const action of ["view", "add", "edit", "delete"]) {
    if (!permissionAllowed({}, "director-1", "director", "schoolDetails", action)) {
      throw new Error(`Director was denied ${action}`);
    }
  }
});
