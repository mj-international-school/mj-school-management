// Director-managed file permissions: deny by default for every non-Director.
export function permissionAllowed(
  settings: any,
  uid: string,
  role: string,
  module: string,
  action: string,
): boolean {
  if (role === "director") return true;
  const userValue = settings?.users?.[uid]?.[module]?.[action];
  const roleValue = settings?.roles?.[role]?.[module]?.[action];
  const explicit = typeof userValue === "boolean" ? userValue : roleValue;
  return explicit === true;
}
