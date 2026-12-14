import { z } from "zod";
import { uuid } from "./common";

const hexColor = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, "Usá un color en formato #rrggbb");

/* ------------------------------------------------------------------ */
/* Datos del consultorio                                               */
/* ------------------------------------------------------------------ */

export const clinicUpdateSchema = z.object({
  name: z.string().trim().min(2, "Poné el nombre del consultorio").max(160),
  taxId: z.string().trim().max(20).optional(),
  email: z.string().trim().email("Email invalido").max(160).optional().or(z.literal("")),
  phone: z.string().trim().max(40).optional(),
  timezone: z.string().trim().min(3).max(64).default("America/Argentina/Buenos_Aires"),
  /** Duracion por defecto de un turno, en minutos. */
  defaultSlotMinutes: z.coerce.number().int().min(5).max(240).default(30),
  /** Primera y ultima hora que dibuja la grilla de la agenda. */
  agendaStartHour: z.coerce.number().int().min(0).max(23).default(8),
  agendaEndHour: z.coerce.number().int().min(1).max(24).default(20),
  remindersEnabled: z.boolean().default(true),
});

export type ClinicUpdateValues = z.output<typeof clinicUpdateSchema>;

/* ------------------------------------------------------------------ */
/* Sedes                                                               */
/* ------------------------------------------------------------------ */

export const locationSchema = z.object({
  name: z.string().trim().min(2, "Poné el nombre de la sede").max(120),
  address: z.string().trim().max(240).optional(),
  city: z.string().trim().max(120).optional(),
  province: z.string().trim().max(120).optional(),
  postalCode: z.string().trim().max(20).optional(),
  phone: z.string().trim().max(40).optional(),
  timezone: z.string().trim().min(3).max(64).default("America/Argentina/Buenos_Aires"),
  color: hexColor.default("#0ea5e9"),
  isActive: z.boolean().default(true),
});

export type LocationValues = z.output<typeof locationSchema>;

export const locationUpdateSchema = locationSchema.partial();
export type LocationUpdateValues = z.output<typeof locationUpdateSchema>;

/* ------------------------------------------------------------------ */
/* Sillones                                                            */
/* ------------------------------------------------------------------ */

export const chairSchema = z.object({
  name: z.string().trim().min(1, "Poné el nombre del sillon").max(80),
  color: hexColor.default("#94a3b8"),
  sortOrder: z.coerce.number().int().min(0).max(99).default(0),
  isActive: z.boolean().default(true),
});

export type ChairValues = z.output<typeof chairSchema>;

export const chairUpdateSchema = chairSchema.partial().extend({
  /** Mover el sillon a otra sede. */
  locationId: uuid.optional(),
});
export type ChairUpdateValues = z.output<typeof chairUpdateSchema>;

/* ------------------------------------------------------------------ */
/* Profesionales                                                       */
/* ------------------------------------------------------------------ */

export const professionalSchema = z.object({
  firstName: z.string().trim().min(2, "Poné el nombre").max(80),
  lastName: z.string().trim().min(2, "Poné el apellido").max(80),
  licenseNumber: z.string().trim().max(40).optional(),
  specialty: z.string().trim().max(120).optional(),
  email: z.string().trim().email("Email invalido").max(160).optional().or(z.literal("")),
  phone: z.string().trim().max(40).optional(),
  color: hexColor.default("#6366f1"),
  /** Porcentaje que se lleva sobre lo producido; alimenta el panel. */
  commissionPct: z.coerce.number().int().min(0).max(100).default(0),
  /** Sedes donde atiende. Si esta vacio, aparece en todas. */
  locationIds: z.array(uuid).max(20).default([]),
  isActive: z.boolean().default(true),
});

export type ProfessionalValues = z.output<typeof professionalSchema>;

export const professionalUpdateSchema = professionalSchema.partial();
export type ProfessionalUpdateValues = z.output<typeof professionalUpdateSchema>;

/* ------------------------------------------------------------------ */
/* Respuestas                                                          */
/* ------------------------------------------------------------------ */

export type ChairDetailDto = {
  id: string;
  locationId: string;
  name: string;
  color: string;
  sortOrder: number;
  isActive: boolean;
  /** Turnos agendados en este sillon: decide si se puede borrar. */
  appointmentsCount: number;
};

export type LocationDetailDto = {
  id: string;
  name: string;
  address: string | null;
  city: string | null;
  province: string | null;
  postalCode: string | null;
  phone: string | null;
  timezone: string;
  color: string;
  isActive: boolean;
  appointmentsCount: number;
  chairs: ChairDetailDto[];
};

export type ProfessionalDetailDto = {
  id: string;
  firstName: string;
  lastName: string;
  licenseNumber: string | null;
  specialty: string | null;
  email: string | null;
  phone: string | null;
  color: string;
  commissionPct: number;
  isActive: boolean;
  locationIds: string[];
  appointmentsCount: number;
  /** Si tiene usuario para entrar al sistema. */
  hasUser: boolean;
};

export type OrgSettingsDto = {
  clinic: {
    id: string;
    name: string;
    taxId: string | null;
    email: string | null;
    phone: string | null;
    timezone: string;
    plan: "basico" | "profesional";
    defaultSlotMinutes: number;
    agendaStartHour: number;
    agendaEndHour: number;
    remindersEnabled: boolean;
  };
  locations: LocationDetailDto[];
  professionals: ProfessionalDetailDto[];
};
