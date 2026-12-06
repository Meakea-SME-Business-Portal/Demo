export type AppRole = "ADMIN" | "CLIENT";

export interface RolePermissions {
  canCreate: boolean;
  canRead: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  scope: "ALL" | "OWN";
}

export type PermissionAction = "create" | "read" | "update" | "delete";

export const ROLE_PERMISSIONS: Record<AppRole, RolePermissions> = {
  ADMIN: {
    canCreate: true,
    canRead: true,
    canUpdate: true,
    canDelete: true,
    scope: "ALL",
  },
  CLIENT: {
    canCreate: true,
    canRead: true,
    canUpdate: true,
    canDelete: true,
    scope: "OWN",
  },
};

export function getPermissionsForRole(role: AppRole): RolePermissions {
  return ROLE_PERMISSIONS[role] ?? ROLE_PERMISSIONS.CLIENT;
}

export function hasPermission(role: AppRole, action: PermissionAction): boolean {
  const perms = getPermissionsForRole(role);
  switch (action) {
    case "create":
      return perms.canCreate;
    case "read":
      return perms.canRead;
    case "update":
      return perms.canUpdate;
    case "delete":
      return perms.canDelete;
  }
}

export function canAccessItem(
  user: { id: string; role: AppRole },
  item: { ownerUserId: string },
): boolean {
  if (user.role === "ADMIN") {
    return true;
  }
  return item.ownerUserId === user.id;
}

export function isAppRole(value: unknown): value is AppRole {
  return value === "ADMIN" || value === "CLIENT";
}
