import { z } from "zod";
import type { UserRoleValue } from "./users";

/**
 * Roles y permisos: que puede hacer cada rol en cada seccion del sistema.
 * El dueño siempre puede todo (asi nunca queda nadie afuera de la
 * configuracion) y los usuarios se siguen gestionando solo desde
 * administracion: si no, un rol con permiso de configuracion podria
 * darse a si mismo mas permisos.
 */
export const PERMISSION_MODULES = [
  "agenda",
  "pacientes",
  "odontograma",
  "imagenes",
  "caja",
  "recordatorios",
  "asistente",
  "voz",
  "reportes",
  "configuracion",
] as const;
export type PermissionModule = (typeof PERMISSION_MODULES)[number];

export const PERMISSION_LEVELS = ["ninguno", "ver", "editar"] as const;
export type PermissionLevel = (typeof PERMISSION_LEVELS)[number];

export const PERMISSION_LEVEL_LABEL: Record<PermissionLevel, string> = {
  ninguno: "Sin acceso",
  ver: "Solo ver",
  editar: "Ver y editar",
};

export type PermissionModuleInfo = {
  id: PermissionModule;
  label: string;
  description: string;
  /** Niveles que tienen sentido: el agente de voz no tiene "solo ver". */
  levels: readonly PermissionLevel[];
};

export const PERMISSION_MODULE_INFO: readonly PermissionModuleInfo[] = [
  { id: "agenda", label: "Agenda", description: "Turnos, sobreturnos y huecos libres.", levels: PERMISSION_LEVELS },
  {
    id: "pacientes",
    label: "Pacientes",
    description: "Ficha, historia clinica, tratamientos, presupuestos y consentimientos.",
    levels: PERMISSION_LEVELS,
  },
  { id: "odontograma", label: "Odontograma", description: "Hallazgos por pieza y periodontograma.", levels: PERMISSION_LEVELS },
  { id: "imagenes", label: "Imágenes", description: "Radiografias, tomografias y fotos clinicas.", levels: PERMISSION_LEVELS },
  { id: "caja", label: "Caja", description: "Cobros del dia y cierres de caja.", levels: PERMISSION_LEVELS },
  {
    id: "recordatorios",
    label: "Recordatorios",
    description: "Cola de mensajes de WhatsApp y plantillas.",
    levels: PERMISSION_LEVELS,
  },
  { id: "asistente", label: "Asistente de WhatsApp", description: "Conversaciones del bot con pacientes.", levels: PERMISSION_LEVELS },
  {
    id: "voz",
    label: "Agente de voz",
    description: "Dictar por voz y usar la pantalla del consultorio.",
    levels: ["ninguno", "editar"],
  },
  {
    id: "reportes",
    label: "Reportes y facturación",
    description: "Produccion, ingresos por profesional y metricas del panel.",
    levels: ["ninguno", "ver"],
  },
  {
    id: "configuracion",
    label: "Configuración",
    description: "Sedes, sillones, profesionales, horarios, practicas y plantillas.",
    levels: PERMISSION_LEVELS,
  },
];

export type RolePermissions = Record<PermissionModule, PermissionLevel>;
export type PermissionMatrix = Record<UserRoleValue, RolePermissions>;

/** Roles cuyos permisos se pueden cambiar. El dueño queda fijo con todo. */
export const EDITABLE_ROLES = ["admin", "odontologo", "asistente", "recepcion"] as const satisfies readonly UserRoleValue[];

function all(level: PermissionLevel): RolePermissions {
  return Object.fromEntries(PERMISSION_MODULES.map((m) => [m, level])) as RolePermissions;
}

const OPERATIVO: RolePermissions = { ...all("editar"), reportes: "ninguno", configuracion: "ninguno" };

/** Los valores de fabrica son exactamente como funcionaba el sistema antes. */
export const DEFAULT_PERMISSIONS: PermissionMatrix = {
  owner: { ...all("editar"), reportes: "ver" },
  admin: { ...all("editar"), reportes: "ver" },
  odontologo: { ...OPERATIVO },
  asistente: { ...OPERATIVO },
  recepcion: { ...OPERATIVO },
};

const RANK: Record<PermissionLevel, number> = { ninguno: 0, ver: 1, editar: 2 };

/** ¿Alcanza el nivel que tiene para lo que se pide? */
export function levelAllows(have: PermissionLevel, need: PermissionLevel): boolean {
  return RANK[have] >= RANK[need];
}

const levelSchema = z.enum(PERMISSION_LEVELS);
const rolePermissionsSchema = z.object(
  Object.fromEntries(PERMISSION_MODULES.map((m) => [m, levelSchema])) as Record<PermissionModule, typeof levelSchema>,
);

export const permissionsUpdateSchema = z.object({
  roles: z
    .object(
      Object.fromEntries(EDITABLE_ROLES.map((r) => [r, rolePermissionsSchema.optional()])) as Record<
        (typeof EDITABLE_ROLES)[number],
        z.ZodOptional<typeof rolePermissionsSchema>
      >,
    )
    .strict(),
});
export type PermissionsUpdate = z.output<typeof permissionsUpdateSchema>;

export type PermissionsDto = {
  matrix: PermissionMatrix;
  defaults: PermissionMatrix;
  /** Filas que el usuario actual puede cambiar (el admin no toca la suya). */
  editableRoles: UserRoleValue[];
};
