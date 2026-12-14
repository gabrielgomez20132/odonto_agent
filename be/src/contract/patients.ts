import { z } from "zod";
import { paginationSchema, uuid } from "./common";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v === "" ? undefined : v));

export const docTypes = ["DNI", "LC", "LE", "CI", "PAS", "CUIT", "OTRO"] as const;
export const genders = ["femenino", "masculino", "otro", "sin_dato"] as const;

export type DocType = (typeof docTypes)[number];
export type Gender = (typeof genders)[number];

/** Alta y edicion de paciente. El mismo schema valida el form y el body. */
export const patientSchema = z.object({
  firstName: z.string().trim().min(2, "El nombre es obligatorio").max(80),
  lastName: z.string().trim().min(2, "El apellido es obligatorio").max(80),
  docType: z.enum(docTypes).default("DNI"),
  docNumber: optionalText(24),
  birthDate: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v === "" ? undefined : v))
    .refine((v) => !v || !Number.isNaN(Date.parse(v)), "Fecha invalida")
    .refine((v) => !v || new Date(v) <= new Date(), "La fecha no puede ser futura"),
  gender: z.enum(genders).default("sin_dato"),
  phone: optionalText(40),
  mobile: optionalText(40),
  email: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v === "" ? undefined : v))
    .refine((v) => !v || z.string().email().safeParse(v).success, "Email invalido"),
  address: optionalText(240),
  city: optionalText(120),
  province: optionalText(120),
  postalCode: optionalText(20),
  occupation: optionalText(120),
  referredBy: optionalText(160),
  emergencyContactName: optionalText(160),
  emergencyContactPhone: optionalText(40),
  notes: optionalText(2000),
  remindersOptIn: z.boolean().default(true),
});

export type PatientInput = z.input<typeof patientSchema>;
export type PatientValues = z.output<typeof patientSchema>;

/**
 * Edicion parcial: PATCH solo modifica los campos presentes en el body, para
 * que un cliente que manda {"mobile": "..."} no borre el resto de la ficha.
 */
export const patientUpdateSchema = patientSchema.partial();
export type PatientUpdateValues = z.output<typeof patientUpdateSchema>;

export const medicalRecordSchema = z.object({
  bloodType: optionalText(8),
  allergies: optionalText(1000),
  currentMedication: optionalText(1000),
  surgeries: optionalText(1000),
  familyHistory: optionalText(1000),
  observations: optionalText(2000),
  conditions: z.record(z.string(), z.boolean()).default({}),
});

export type MedicalRecordValues = z.output<typeof medicalRecordSchema>;

export const clinicalNoteSchema = z.object({
  appointmentId: uuid.optional().nullable(),
  professionalId: uuid.optional().nullable(),
  title: optionalText(160),
  content: z.string().trim().min(3, "Escribi la evolucion de la consulta").max(8000),
  toothNumbers: z.array(z.number().int().min(11).max(85)).optional(),
});

export type ClinicalNoteValues = z.output<typeof clinicalNoteSchema>;

export const patientFiltersSchema = paginationSchema.extend({
  q: z.string().trim().optional(),
  orderBy: z.enum(["lastName", "createdAt", "recordNumber"]).default("lastName"),
  order: z.enum(["asc", "desc"]).default("asc"),
  onlyActive: z.coerce.boolean().default(true),
});

export type PatientFilters = z.output<typeof patientFiltersSchema>;

export const patientSearchSchema = z.object({
  q: z.string().trim().min(2, "Escribi al menos 2 letras").max(80),
  limit: z.coerce.number().int().min(1).max(25).default(8),
});

/* ------------------------------------------------------------------ */
/* Respuestas                                                          */
/* ------------------------------------------------------------------ */

export type PatientListItemDto = {
  id: string;
  recordNumber: string | null;
  firstName: string;
  lastName: string;
  docType: DocType;
  docNumber: string | null;
  birthDate: string | null;
  mobile: string | null;
  phone: string | null;
  email: string | null;
  isActive: boolean;
  createdAt: string;
  coverage: string | null;
  lastVisit: string | null;
  nextVisit: string | null;
  alerts: number;
};

export type PatientSearchItemDto = {
  id: string;
  firstName: string;
  lastName: string;
  docNumber: string | null;
  recordNumber: string | null;
  mobile: string | null;
};

export type MedicalAlertDto = {
  id: string;
  severity: "info" | "advertencia" | "critica";
  label: string;
  detail: string | null;
};

export type CoverageDto = {
  id: string;
  insurerName: string;
  planName: string | null;
  memberNumber: string | null;
  isPrimary: boolean;
};

export type MedicalRecordDto = {
  bloodType: string | null;
  allergies: string | null;
  currentMedication: string | null;
  surgeries: string | null;
  familyHistory: string | null;
  observations: string | null;
  conditions: Record<string, boolean>;
  updatedAt: string | null;
};

export type PatientDetailDto = {
  id: string;
  recordNumber: string | null;
  firstName: string;
  lastName: string;
  docType: DocType;
  docNumber: string | null;
  birthDate: string | null;
  gender: Gender;
  phone: string | null;
  mobile: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  province: string | null;
  postalCode: string | null;
  occupation: string | null;
  referredBy: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  notes: string | null;
  remindersOptIn: boolean;
  isActive: boolean;
  createdAt: string;
  medicalRecord: MedicalRecordDto | null;
  alerts: MedicalAlertDto[];
  coverages: CoverageDto[];
};

export type TimelineEntryDto = {
  kind: "nota" | "turno" | "practica" | "estudio" | "consentimiento" | "cargo" | "pago";
  id: string;
  at: string;
  title: string;
  detail: string | null;
  professional: string | null;
  /** Importe del movimiento, solo en las entradas de cargo y pago. */
  amount: number | null;
};

export type ClinicalNoteDto = {
  id: string;
  noteDate: string;
  title: string | null;
  content: string;
  professionalName: string | null;
  authorName: string | null;
};
