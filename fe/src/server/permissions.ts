import "server-only";
import { redirect } from "next/navigation";
import { levelAllows, type PermissionLevel, type PermissionModule, type RolePermissions } from "@odonto/be/contract";
import { getClinicContext } from "./clinic";
import { requireUser, type SessionUser } from "./session";

/** Permisos del rol del usuario actual (Configuracion > Roles y permisos). */
export async function getMyPermissions(): Promise<RolePermissions> {
  return (await getClinicContext()).permissions;
}

export async function canAccess(module: PermissionModule, level: PermissionLevel = "ver"): Promise<boolean> {
  const user = await requireUser();
  if (user.role === "owner") return true;
  return levelAllows((await getMyPermissions())[module], level);
}

/** Corta el render y vuelve al panel si el rol no tiene acceso a la seccion. */
export async function requirePermission(
  module: PermissionModule,
  level: PermissionLevel = "ver",
): Promise<SessionUser> {
  const user = await requireUser();
  if (!(await canAccess(module, level))) redirect("/panel?error=sin-permisos");
  return user;
}
