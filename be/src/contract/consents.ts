import { z } from "zod";
import { uuid } from "./common";

/* ------------------------------------------------------------------ */
/* Vocabulario                                                         */
/* ------------------------------------------------------------------ */

export const consentStatuses = ["pendiente", "firmado", "anulado"] as const;
export type ConsentStatus = (typeof consentStatuses)[number];

export const CONSENT_STATUS_LABEL: Record<ConsentStatus, string> = {
  pendiente: "Pendiente de firma",
  firmado: "Firmado",
  anulado: "Anulado",
};

/** Quien firma el consentimiento. */
export const signerRelations = ["paciente", "madre", "padre", "tutor", "apoderado"] as const;
export type SignerRelation = (typeof signerRelations)[number];

export const SIGNER_RELATION_LABEL: Record<SignerRelation, string> = {
  paciente: "El paciente",
  madre: "La madre",
  padre: "El padre",
  tutor: "Tutor/a legal",
  apoderado: "Apoderado/a",
};

/** La misma relacion, en genitivo: "Firma del paciente", "Firma de la madre". */
export const SIGNER_RELATION_OF: Record<SignerRelation, string> = {
  paciente: "del paciente",
  madre: "de la madre",
  padre: "del padre",
  tutor: "del tutor/a legal",
  apoderado: "del apoderado/a",
};

/**
 * Marcas que se reemplazan al emitir el consentimiento. Es la lista que ve el
 * usuario cuando edita una plantilla, asi no tiene que adivinar.
 */
export const CONSENT_PLACEHOLDERS = [
  { token: "{{paciente}}", label: "Nombre y apellido del paciente" },
  { token: "{{documento}}", label: "Tipo y numero de documento" },
  { token: "{{fecha_nacimiento}}", label: "Fecha de nacimiento" },
  { token: "{{cobertura}}", label: "Obra social y plan" },
  { token: "{{profesional}}", label: "Profesional que atiende" },
  { token: "{{matricula}}", label: "Matricula del profesional" },
  { token: "{{clinica}}", label: "Nombre del consultorio" },
  { token: "{{fecha}}", label: "Fecha de hoy" },
  { token: "{{practicas}}", label: "Practicas del plan de tratamiento" },
  { token: "{{importe}}", label: "Importe a cargo del paciente" },
] as const;

/* ------------------------------------------------------------------ */
/* Plantillas                                                          */
/* ------------------------------------------------------------------ */

export const consentTemplateSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, "Poné un codigo")
    .max(40)
    .regex(/^[A-Za-z0-9_-]+$/, "Solo letras, numeros, guion y guion bajo")
    .transform((v) => v.toUpperCase()),
  title: z.string().trim().min(4, "Poné un titulo").max(200),
  body: z.string().trim().min(20, "El texto del consentimiento es demasiado corto").max(20000),
  footer: z.string().trim().max(2000).optional(),
  isActive: z.boolean().default(true),
});

export type ConsentTemplateValues = z.output<typeof consentTemplateSchema>;

export const consentTemplateUpdateSchema = consentTemplateSchema.partial();
export type ConsentTemplateUpdateValues = z.output<typeof consentTemplateUpdateSchema>;

/* ------------------------------------------------------------------ */
/* Emision y firma                                                     */
/* ------------------------------------------------------------------ */

/**
 * Emitir un consentimiento. Se puede partir de una plantilla o escribir el
 * texto a mano; en los dos casos el texto queda congelado en el documento.
 */
export const consentSchema = z
  .object({
    templateId: uuid.optional().nullable(),
    treatmentPlanId: uuid.optional().nullable(),
    appointmentId: uuid.optional().nullable(),
    professionalId: uuid.optional().nullable(),
    /** Solo si no se usa plantilla, o para pisar lo que dice la plantilla. */
    title: z.string().trim().min(4).max(200).optional(),
    body: z.string().trim().min(20).max(20000).optional(),
    footer: z.string().trim().max(2000).optional(),
    notes: z.string().trim().max(1000).optional(),
  })
  .refine((v) => Boolean(v.templateId) || (Boolean(v.title) && Boolean(v.body)), {
    message: "Elegí una plantilla o escribí el titulo y el texto",
    path: ["templateId"],
  });

export type ConsentValues = z.output<typeof consentSchema>;

/** Un punto de la firma, normalizado a 0..1 sobre el recuadro. */
const point = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
});

/**
 * Firma manuscrita capturada en pantalla. Viaja como trazos vectoriales, no
 * como imagen: ocupa menos, se dibuja nitida en el PDF y se puede verificar.
 */
export const signatureSchema = z
  .array(z.array(point).min(1).max(4000))
  .min(1, "Falta la firma")
  .max(200, "Firma demasiado compleja")
  .refine(
    (strokes) => strokes.reduce((n, s) => n + s.length, 0) >= 8,
    "La firma quedo muy corta, volvé a intentar",
  );

export const consentSignSchema = z.object({
  signerName: z.string().trim().min(3, "Poné el nombre de quien firma").max(160),
  signerDocument: z.string().trim().min(4, "Poné el documento de quien firma").max(40),
  signerRelation: z.enum(signerRelations).default("paciente"),
  signature: signatureSchema,
});

export type ConsentSignValues = z.output<typeof consentSignSchema>;

export const consentRevokeSchema = z.object({
  reason: z.string().trim().min(4, "Contá por que se anula").max(1000),
});

export type ConsentRevokeValues = z.output<typeof consentRevokeSchema>;

/* ------------------------------------------------------------------ */
/* Respuestas                                                          */
/* ------------------------------------------------------------------ */

export type ConsentTemplateDto = {
  id: string;
  code: string;
  title: string;
  body: string;
  footer: string | null;
  version: number;
  isActive: boolean;
  /** Cuantos consentimientos se emitieron con esta plantilla. */
  usageCount: number;
  createdAt: string;
  updatedAt: string;
};

export type ConsentDto = {
  id: string;
  patientId: string;
  patientName: string;
  status: ConsentStatus;
  title: string;
  body: string;
  footer: string | null;
  templateId: string | null;
  templateCode: string | null;
  templateVersion: number | null;
  treatmentPlanId: string | null;
  treatmentPlanName: string | null;
  professionalId: string | null;
  professionalName: string | null;
  signerName: string | null;
  signerDocument: string | null;
  signerRelation: string | null;
  signature: { x: number; y: number }[][] | null;
  signedAt: string | null;
  signedIp: string | null;
  fileId: string | null;
  revokedAt: string | null;
  revokeReason: string | null;
  notes: string | null;
  createdAt: string;
};

export type ConsentSummaryDto = Omit<ConsentDto, "body" | "footer" | "signature">;
