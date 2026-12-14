export type UserRole = "owner" | "admin" | "odontologo" | "asistente" | "recepcion";

/**
 * Identidad que viaja en el token de servicio que firma fe/. La API confia en
 * este contenido: quien pueda firmar con SERVICE_JWT_SECRET puede actuar como
 * cualquier usuario, por eso el secreto se trata como una credencial.
 */
export type RequestUser = {
  id: string;
  email: string;
  role: UserRole;
  clinicId: string;
  professionalId: string | null;
};

/** Jerarquia de roles: un rol mas alto puede todo lo del mas bajo. */
export const ROLE_RANK: Record<UserRole, number> = {
  owner: 100,
  admin: 80,
  odontologo: 60,
  asistente: 40,
  recepcion: 30,
};

export function hasRole(user: RequestUser, minimum: UserRole): boolean {
  return ROLE_RANK[user.role] >= ROLE_RANK[minimum];
}
