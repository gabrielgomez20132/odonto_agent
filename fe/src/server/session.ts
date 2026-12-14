import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { auth } from "@/lib/auth";
import type { UserRole } from "@/types/next-auth";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  image: string | null;
  role: UserRole;
  clinicId: string;
  professionalId: string | null;
};

/** Sesion actual, o null. Cacheada por request. */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const session = await auth();
  const user = session?.user;
  if (!user?.id || !user.clinicId) return null;

  return {
    id: user.id,
    name: user.name ?? user.email ?? "Usuario",
    email: user.email ?? "",
    image: user.image ?? null,
    role: user.role,
    clinicId: user.clinicId,
    professionalId: user.professionalId ?? null,
  };
});

/** Igual que getCurrentUser pero redirige al login si no hay sesion. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

const ROLE_RANK: Record<UserRole, number> = {
  owner: 100,
  admin: 80,
  odontologo: 60,
  asistente: 40,
  recepcion: 30,
};

export function hasRole(user: SessionUser, minimum: UserRole): boolean {
  return ROLE_RANK[user.role] >= ROLE_RANK[minimum];
}

/** Corta el render si el usuario no llega al rol minimo. */
export async function requireRole(minimum: UserRole): Promise<SessionUser> {
  const user = await requireUser();
  if (!hasRole(user, minimum)) redirect("/panel?error=sin-permisos");
  return user;
}

/** Solo owner y admin ven numeros de facturacion y produccion global. */
export function canSeeAdminPanel(user: SessionUser): boolean {
  return hasRole(user, "admin");
}
