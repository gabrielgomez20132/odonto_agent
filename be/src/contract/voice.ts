import { z } from "zod";
import { uuid } from "./common";
import {
  findingStates,
  toothFindings,
  toothNumberSchema,
  toothStatuses,
  toothSurfaces,
  type OdontogramDto,
} from "./odontogram";
import type { TreatmentPlanDto } from "./treatments";

/* ------------------------------------------------------------------ */
/* Temas para explicarle al paciente                                   */
/* ------------------------------------------------------------------ */

export const educationTopics = [
  "implante",
  "extraccion",
  "conducto",
  "corona",
  "limpieza",
  "blanqueamiento",
] as const;
export type EducationTopic = (typeof educationTopics)[number];

/* ------------------------------------------------------------------ */
/* Comandos                                                            */
/* ------------------------------------------------------------------ */

/**
 * Lo que el odontologo pidio, ya interpretado. Es una lista cerrada: la voz
 * nunca ejecuta nada que no este aca, y cada comando se valida otra vez en el
 * servidor antes de tocar la historia clinica.
 */
export const voiceCommandSchema = z.discriminatedUnion("intent", [
  z.object({ intent: z.literal("abrir_paciente"), query: z.string().trim().min(2).max(120) }),
  /** "Cambiemos de paciente" sin decir cual: se pregunta el nombre. */
  z.object({ intent: z.literal("pedir_paciente") }),
  /** Turnos de un dia, o los proximos del paciente que se esta atendiendo. */
  z.object({
    intent: z.literal("turnos_ver"),
    day: z.enum(["hoy", "manana", "pasado", "ayer", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado", "domingo"]),
    /** Solo los del paciente actual. */
    mine: z.boolean(),
    /** "¿Quien sigue?": se contesta solo el proximo. */
    next: z.boolean(),
    /** "Leé los turnos": se leen uno por uno. */
    read: z.boolean(),
    /** "¿Y el que le sigue?" (+1) o "¿y el anterior?" (-1): se mueve desde el ultimo nombrado. */
    move: z.number().int().min(-1).max(1).default(0),
    /** "Los turnos confirmados", "¿quiénes faltaron?": solo los de ese estado. */
    status: z
      .enum(["programado", "confirmado", "en_sala", "en_atencion", "completado", "ausente", "cancelado"])
      .nullable()
      .default(null),
    /** "Los turnos de la sede Norte": se busca por nombre. "todas" = todas las sedes. */
    locationQuery: z.string().trim().max(80).nullable().default(null),
  }),
  z.object({ intent: z.literal("inicio") }),
  z.object({ intent: z.literal("odontograma_ver") }),
  z.object({
    intent: z.literal("odontograma_pieza"),
    tooth: toothNumberSchema,
    finding: z.enum(toothFindings).optional(),
    status: z.enum(toothStatuses).optional(),
    surfaces: z.array(z.enum(toothSurfaces)).max(6).default([]),
    state: z.enum(findingStates).default("diagnosticado"),
  }),
  z.object({ intent: z.literal("presupuesto_ver") }),
  z.object({
    intent: z.literal("presupuesto_agregar"),
    practiceQuery: z.string().trim().min(2).max(120),
    practiceId: uuid.optional(),
    tooth: toothNumberSchema.nullable().default(null),
  }),
  z.object({
    intent: z.literal("presupuesto_precio"),
    practiceQuery: z.string().trim().min(2).max(120),
    itemId: uuid.optional(),
    amount: z.number().min(0).max(999_999_999),
  }),
  z.object({ intent: z.literal("presupuesto_descuento"), percent: z.number().min(0).max(100) }),
  z.object({ intent: z.literal("presupuesto_enviar") }),
  z.object({ intent: z.literal("radiografia_mostrar"), tooth: toothNumberSchema.nullable().default(null) }),
  z.object({ intent: z.literal("leer_piezas") }),
  z.object({ intent: z.literal("educacion"), topic: z.enum(educationTopics) }),
  z.object({ intent: z.literal("consentimiento"), topic: z.string().trim().max(80).nullable().default(null) }),
  z.object({ intent: z.literal("confirmar") }),
  z.object({ intent: z.literal("cancelar") }),
  z.object({ intent: z.literal("elegir"), n: z.number().int().min(1).max(9) }),
  z.object({ intent: z.literal("ayuda") }),
  z.object({ intent: z.literal("desconocido") }),
]);

export type VoiceCommand = z.output<typeof voiceCommandSchema>;
export type VoiceIntent = VoiceCommand["intent"];

/** Comandos que escriben en la historia clinica, el presupuesto o salen al paciente. */
export const MUTATING_INTENTS: VoiceIntent[] = [
  "odontograma_pieza",
  "presupuesto_agregar",
  "presupuesto_precio",
  "presupuesto_descuento",
  "presupuesto_enviar",
  "consentimiento",
];

export const voiceRequestSchema = z.object({
  text: z.string().trim().min(1).max(400),
  patientId: uuid.nullable().optional(),
  /** Lo que quedo esperando un "si" en el turno anterior. */
  pending: voiceCommandSchema.nullable().optional(),
  /** Las opciones que se le leyeron, para poder contestar "el segundo". */
  options: z.array(voiceCommandSchema).max(9).nullable().optional(),
  /** Si es true, los comandos que escriben se ejecutan sin pedir confirmacion. */
  autoConfirm: z.boolean().default(false),
  /** Sede elegida en la app de quien habla: cada sede tiene su propia pantalla. */
  locationId: uuid.nullable().optional(),
});
export type VoiceRequestValues = z.output<typeof voiceRequestSchema>;

export const voiceStatusSchema = z.object({
  status: z.enum(["idle", "listening", "processing"]),
  heard: z.string().trim().max(400).nullable().optional(),
  /** Pieza que se esta leyendo en voz alta, para resaltarla tambien en la TV. */
  highlight: z.array(toothNumberSchema).max(32).optional(),
  /** Paso de la explicacion que se esta leyendo. */
  step: z.number().int().min(0).max(30).nullable().optional(),
  locationId: uuid.nullable().optional(),
});
export type VoiceStatusValues = z.output<typeof voiceStatusSchema>;

/* ------------------------------------------------------------------ */
/* Pantalla del consultorio                                            */
/* ------------------------------------------------------------------ */

export type VoiceStatus = "idle" | "listening" | "processing" | "confirm" | "saved" | "error";

export type VoiceView =
  | "inicio"
  | "odontograma"
  | "presupuesto"
  | "radiografia"
  | "educacion"
  | "consentimiento"
  | "whatsapp"
  | "turnos";

export type VoiceAgendaItem = {
  id: string;
  time: string;
  patient: string;
  practice: string;
  professional: string;
  chair: string | null;
  status: string;
  statusLabel: string;
};

export type VoiceScene = {
  status: VoiceStatus;
  view: VoiceView;
  /** Lo ultimo que se escucho, tal cual. */
  heard: string | null;
  /** Lo que el asistente le contesta al odontologo. */
  message: string | null;
  patient: { id: string; name: string; mobile: string | null } | null;
  odontogram: OdontogramDto | null;
  /** Piezas a resaltar en el odontograma. */
  highlight: number[];
  /** Paso resaltado de la explicacion al paciente. */
  step: number | null;
  plan: (TreatmentPlanDto & { discountPercent: number }) | null;
  radiography: { fileId: string; title: string; kind: string; takenAt: string | null } | null;
  education: { topic: EducationTopic; title: string; steps: { title: string; text: string }[] } | null;
  consent: { id: string; title: string; signUrl: string; expiresAt: string; signed: boolean } | null;
  whatsapp: { to: string; what: string; simulated: boolean; sentAt: string } | null;
  /** Quien esta atendiendo (el profesional de quien habla), para la TV. */
  attending: { name: string; detail: string | null } | null;
  /** Sede de esta pantalla. null si la clinica tiene una sola: no hace falta aclararla. */
  location: string | null;
  /** Turnos a la vista: los del dia o los proximos del paciente. */
  agenda: {
    title: string;
    items: VoiceAgendaItem[];
    nextIndex: number | null;
    /** El ultimo turno que se nombro ("sigue Sofia..."): desde ahi cuenta "el que le sigue". */
    focusIndex: number | null;
    /** Sede de los turnos (null: todas, o la clinica tiene una sola). */
    location: string | null;
  } | null;
  updatedAt: string;
};

/** Una linea para leer en voz alta, con la pieza que hay que resaltar mientras tanto. */
export type VoiceSpeakLine = { text: string; tooth?: number; step?: number };

export type VoiceOutcome = "done" | "confirm" | "clarify" | "error" | "ignored";

export type VoiceResult = {
  outcome: VoiceOutcome;
  /** Texto para mostrar y leer. */
  reply: string;
  pending: VoiceCommand | null;
  options: { label: string; command: VoiceCommand }[] | null;
  patientId: string | null;
  /** Lectura secuencial (odontograma pieza por pieza, pasos de una explicacion). */
  speak: VoiceSpeakLine[];
  scene: VoiceScene;
};

/* ------------------------------------------------------------------ */
/* Firma desde el celular del paciente                                 */
/* ------------------------------------------------------------------ */

/** Lo que ve el paciente al abrir el QR: solo el documento, nada mas de la clinica. */
export type PublicConsentDto = {
  title: string;
  body: string;
  footer: string | null;
  clinicName: string;
  patientName: string;
  professionalName: string | null;
  expiresAt: string;
  status: "pendiente" | "firmado" | "anulado" | "vencido";
};
