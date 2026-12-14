import { ForbiddenException, Inject, Injectable } from "@nestjs/common";
import { eq, sql } from "drizzle-orm";
import {
  DEFAULT_PERMISSIONS,
  EDITABLE_ROLES,
  PERMISSION_LEVELS,
  PERMISSION_MODULE_INFO,
  PERMISSION_MODULES,
  levelAllows,
  type PermissionLevel,
  type PermissionMatrix,
  type PermissionModule,
  type PermissionsDto,
  type PermissionsUpdate,
  type RolePermissions,
  type UserRoleValue,
} from "../../contract";
import { DRIZZLE } from "../../database/database.module";
import type { Database } from "../../database/client";
import { clinics } from "../../database/schema/index";
import type { RequestUser } from "../../common/types";

/** Cuanto se recuerdan los permisos de una clinica antes de volver a leerlos. */
const CACHE_MS = 15_000;

@Injectable()
export class PermissionsService {
  private readonly cache = new Map<string, { matrix: PermissionMatrix; at: number }>();

  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  /** Matriz completa: lo guardado por la clinica encima de los valores de fabrica. */
  async matrix(clinicId: string): Promise<PermissionMatrix> {
    const hit = this.cache.get(clinicId);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.matrix;

    const clinic = await this.db.query.clinics.findFirst({
      where: eq(clinics.id, clinicId),
      columns: { settings: true },
    });
    const saved = clinic?.settings?.permissions ?? {};

    const matrix = structuredClone(DEFAULT_PERMISSIONS);
    for (const role of EDITABLE_ROLES) {
      for (const module of PERMISSION_MODULES) {
        const level = saved[role]?.[module];
        if (level && (PERMISSION_LEVELS as readonly string[]).includes(level)) {
          matrix[role][module] = clampLevel(module, level);
        }
      }
    }

    this.cache.set(clinicId, { matrix, at: Date.now() });
    return matrix;
  }

  async forUser(user: RequestUser): Promise<RolePermissions> {
    return (await this.matrix(user.clinicId))[user.role];
  }

  async can(user: RequestUser, module: PermissionModule, need: PermissionLevel): Promise<boolean> {
    if (user.role === "owner") return true;
    return levelAllows((await this.forUser(user))[module], need);
  }

  async assert(user: RequestUser, module: PermissionModule, need: PermissionLevel): Promise<void> {
    if (await this.can(user, module, need)) return;
    const label = PERMISSION_MODULE_INFO.find((m) => m.id === module)?.label ?? module;
    throw new ForbiddenException(
      need === "ver"
        ? `Tu rol no tiene acceso a ${label}.`
        : `Tu rol puede ver ${label} pero no modificarlo. Pedile el permiso al dueño del consultorio.`,
    );
  }

  async get(user: RequestUser): Promise<PermissionsDto> {
    return {
      matrix: await this.matrix(user.clinicId),
      defaults: DEFAULT_PERMISSIONS,
      editableRoles: this.editableBy(user),
    };
  }

  async update(user: RequestUser, input: PermissionsUpdate): Promise<PermissionsDto> {
    const allowed = this.editableBy(user);
    const current = await this.matrix(user.clinicId);

    const saved: Record<string, Record<string, PermissionLevel>> = {};
    for (const role of EDITABLE_ROLES) {
      const incoming = input.roles[role];
      const source = incoming && allowed.includes(role) ? incoming : current[role];
      saved[role] = Object.fromEntries(
        PERMISSION_MODULES.map((module) => [module, clampLevel(module, source[module])]),
      );
    }

    // Se escribe solo la clave de permisos: el resto de la configuracion no se toca.
    await this.db
      .update(clinics)
      .set({
        settings: sql`coalesce(${clinics.settings}, '{}'::jsonb) || jsonb_build_object('permissions', ${JSON.stringify(saved)}::jsonb)`,
        updatedAt: new Date(),
      })
      .where(eq(clinics.id, user.clinicId));

    this.cache.delete(user.clinicId);
    return this.get(user);
  }

  /** El dueño cambia todo; el administrador todo menos su propia fila. */
  private editableBy(user: RequestUser): UserRoleValue[] {
    if (user.role === "owner") return [...EDITABLE_ROLES];
    if (user.role === "admin") return EDITABLE_ROLES.filter((r) => r !== "admin");
    return [];
  }
}

/** Evita niveles que no aplican (ej: "solo ver" en el agente de voz). */
function clampLevel(module: PermissionModule, level: PermissionLevel): PermissionLevel {
  const levels = PERMISSION_MODULE_INFO.find((m) => m.id === module)?.levels ?? PERMISSION_LEVELS;
  if (levels.includes(level)) return level;
  // Se redondea para abajo al nivel valido mas cercano.
  const lower = [...levels].reverse().find((l) => levelAllows(level, l));
  return lower ?? "ninguno";
}
