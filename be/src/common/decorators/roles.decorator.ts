import { SetMetadata } from "@nestjs/common";
import type { UserRole } from "../types";

export const ROLES_KEY = "minRole";

/** Rol minimo necesario para entrar al endpoint. */
export const MinRole = (role: UserRole) => SetMetadata(ROLES_KEY, role);
