import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { clinics } from "./tenant";
import { users } from "./auth";
import { professionals } from "./org";
import { patients } from "./patients";
import { appointments } from "./appointments";
import { treatmentPlans } from "./treatments";
import { patientFiles } from "./media";
import { consentStatusEnum } from "./enums";

/**
 * Plantilla de consentimiento informado. El texto admite marcas del tipo
 * {{paciente}} que se reemplazan al emitirlo. La plantilla se puede editar
 * despues sin tocar los consentimientos ya firmados: cada firma guarda su
 * propia copia del texto.
 */
export const consentTemplates = pgTable(
  "consent_templates",
  {
    id: uuid().primaryKey().defaultRandom(),
    clinicId: uuid()
      .notNull()
      .references(() => clinics.id, { onDelete: "cascade" }),
    /** Codigo corto para elegirla desde la ficha: GENERAL, EXODONCIA, ... */
    code: varchar({ length: 40 }).notNull(),
    title: varchar({ length: 200 }).notNull(),
    /** Texto con marcas {{...}}. Los parrafos se separan con linea en blanco. */
    body: text().notNull(),
    /** Aclaracion que se imprime arriba de la firma. */
    footer: text(),
    /** Sube de a uno cada vez que se edita el texto. */
    version: integer().notNull().default(1),
    isActive: boolean().notNull().default(true),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("consent_templates_code_unique").on(t.clinicId, t.code)],
);

/**
 * Consentimiento emitido a un paciente. Nace "pendiente" con el texto ya
 * resuelto y pasa a "firmado" cuando el paciente firma en pantalla: ahi se
 * guardan los trazos, la fecha, la hora, la IP y el PDF resultante.
 *
 * Un consentimiento firmado no se edita ni se borra nunca. Si hay que dejarlo
 * sin efecto se anula, y queda con el motivo y la fecha de anulacion.
 */
export const consents = pgTable(
  "consents",
  {
    id: uuid().primaryKey().defaultRandom(),
    clinicId: uuid()
      .notNull()
      .references(() => clinics.id, { onDelete: "cascade" }),
    patientId: uuid()
      .notNull()
      .references(() => patients.id, { onDelete: "cascade" }),
    templateId: uuid().references(() => consentTemplates.id, { onDelete: "set null" }),
    treatmentPlanId: uuid().references(() => treatmentPlans.id, { onDelete: "set null" }),
    appointmentId: uuid().references(() => appointments.id, { onDelete: "set null" }),
    professionalId: uuid().references(() => professionals.id, { onDelete: "set null" }),
    status: consentStatusEnum().notNull().default("pendiente"),
    title: varchar({ length: 200 }).notNull(),
    /** Copia del texto tal cual se le mostro al paciente, ya sin marcas. */
    body: text().notNull(),
    footer: text(),
    templateVersion: integer(),

    /* --- Firma ---------------------------------------------------- */
    /** Quien firma: el paciente o un tutor/responsable. */
    signerName: varchar({ length: 160 }),
    signerDocument: varchar({ length: 40 }),
    signerRelation: varchar({ length: 60 }),
    /**
     * Trazos de la firma normalizados a 0..1 sobre el alto y el ancho del
     * recuadro: [[{x,y}, ...], ...]. Se guardan como vectores para poder
     * dibujarlos en el PDF y en pantalla sin perder definicion.
     */
    signatureStrokes: jsonb().$type<{ x: number; y: number }[][]>(),
    signedAt: timestamp({ withTimezone: true }),
    /** Desde donde se firmo, para poder probar despues cuando y donde fue. */
    signedIp: varchar({ length: 64 }),
    signedUserAgent: text(),
    /** PDF archivado en la historia del paciente. */
    fileId: uuid().references(() => patientFiles.id, { onDelete: "set null" }),

    /* --- Anulacion ------------------------------------------------ */
    revokedAt: timestamp({ withTimezone: true }),
    revokeReason: text(),

    notes: text(),

    /* --- Firma desde el celular del paciente (QR) ------------------ */
    /** SHA-256 del enlace de firma: en la base nunca queda el enlace en claro. */
    signTokenHash: varchar({ length: 64 }),
    signTokenExpiresAt: timestamp({ withTimezone: true }),

    createdBy: uuid().references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("consents_sign_token_unique").on(t.signTokenHash),
    index("consents_patient_idx").on(t.patientId, t.createdAt),
    index("consents_clinic_status_idx").on(t.clinicId, t.status),
  ],
);

export type ConsentTemplate = typeof consentTemplates.$inferSelect;
export type Consent = typeof consents.$inferSelect;
