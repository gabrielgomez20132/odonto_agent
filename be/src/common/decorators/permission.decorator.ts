import { SetMetadata } from "@nestjs/common";
import type { PermissionModule } from "../../contract";

export const PERMISSION_KEY = "permissionModule";

/**
 * Seccion a la que pertenece el endpoint. Un GET pide permiso de "ver"; el
 * resto (crear, editar, borrar) pide "editar". Lo decide el dueño en
 * Configuracion > Roles y permisos.
 */
export const RequirePermission = (module: PermissionModule) => SetMetadata(PERMISSION_KEY, module);
