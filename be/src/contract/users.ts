import { z } from "zod";
import { uuid } from "./common";

/**
 * Roles del sistema, de mayor a menor. La jerarquia vive en common/types.ts:
 * un rol alto puede todo lo del mas bajo.
 */
export const USER_ROLES = ["owner", "admin", "odontologo", "asistente", "recepcion"] as const;
export type UserRoleValue = (typeof USER_ROLES)[number];

export const userRoleSchema = z.enum(USER_ROLES);

/** Como se explica cada rol en la pantalla, para no tener que adivinar. */
export const ROLE_LABELS: Record<UserRoleValue, string> = {
  owner: "Dueño",
  admin: "Administrador",
  odontologo: "Odontologo",
  asistente: "Asistente",
  recepcion: "Recepcion",
};

export const ROLE_DESCRIPTIONS: Record<UserRoleValue, string> = {
  owner: "Acceso total, incluida la configuracion y los usuarios.",
  admin: "Todo lo operativo y la configuracion del consultorio.",
  odontologo: "Su agenda, la historia clinica y los tratamientos.",
  asistente: "Acompaña al profesional: agenda y evoluciones.",
  recepcion: "Agenda, pacientes y cobros. No ve la configuracion.",
};

/**
 * Contrasena: ocho caracteres es el minimo razonable para algo que va a estar
 * anotado en un papel al lado del mostrador. No pedimos simbolos raros porque
 * terminan en "Clinica1!" pegado al monitor.
 */
export const passwordSchema = z
  .string()
  .min(8, "La contrasena necesita al menos 8 caracteres")
  .max(72, "La contrasena no puede pasar de 72 caracteres");

export const userCreateSchema = z.object({
  name: z.string().trim().min(2, "Poné el nombre de la persona").max(160),
  email: z.string().trim().toLowerCase().email("Email invalido").max(160),
  role: userRoleSchema,
  password: passwordSchema,
  /** Profesional al que se vincula, para que vea "su" agenda. */
  professionalId: uuid.nullish(),
  isActive: z.boolean().default(true),
});

export type UserCreateValues = z.output<typeof userCreateSchema>;

export const userUpdateSchema = z.object({
  name: z.string().trim().min(2, "Poné el nombre de la persona").max(160).optional(),
  role: userRoleSchema.optional(),
  professionalId: uuid.nullish(),
  isActive: z.boolean().optional(),
});

export type UserUpdateValues = z.output<typeof userUpdateSchema>;

/** Un administrador le pone una contrasena nueva a otra persona. */
export const passwordResetSchema = z.object({ password: passwordSchema });
export type PasswordResetValues = z.output<typeof passwordResetSchema>;

/** Cada uno cambia la propia, y para eso tiene que saber la actual. */
export const passwordChangeSchema = z
  .object({
    currentPassword: z.string().min(1, "Poné tu contrasena actual"),
    newPassword: passwordSchema,
  })
  .refine((values) => values.currentPassword !== values.newPassword, {
    path: ["newPassword"],
    message: "La contrasena nueva tiene que ser distinta de la actual",
  });

export type PasswordChangeValues = z.output<typeof passwordChangeSchema>;

export type UserDetailDto = {
  id: string;
  name: string | null;
  email: string;
  role: UserRoleValue;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  professionalId: string | null;
  professionalName: string | null;
  /** El usuario con el que estas navegando ahora. */
  isYou: boolean;
  /**
   * Si no se puede borrar, el motivo. La regla es la misma que en sedes y
   * profesionales: lo que ya se uso no se borra, se desactiva.
   */
  deleteBlockedReason: string | null;
};

export type UsersPageDto = {
  users: UserDetailDto[];
  /** Profesionales sin usuario, para ofrecerlos al vincular. */
  linkableProfessionals: { id: string; name: string }[];
  /** Rol mas alto que el usuario actual puede otorgar. */
  maxAssignableRole: UserRoleValue;
};
