import { z } from "zod";
import { uuid } from "./common";

/* ------------------------------------------------------------------ */
/* Vocabulario                                                         */
/* ------------------------------------------------------------------ */

export const reminderChannels = ["whatsapp", "sms", "email"] as const;
export type ReminderChannel = (typeof reminderChannels)[number];

export const REMINDER_CHANNEL_LABEL: Record<ReminderChannel, string> = {
  whatsapp: "WhatsApp",
  sms: "SMS",
  email: "Email",
};

export const reminderStatuses = [
  "pendiente",
  "enviado",
  "entregado",
  "leido",
  "respondido",
  "fallido",
  "cancelado",
] as const;
export type ReminderStatus = (typeof reminderStatuses)[number];

export const REMINDER_STATUS_LABEL: Record<ReminderStatus, string> = {
  pendiente: "En cola",
  enviado: "Enviado",
  entregado: "Entregado",
  leido: "Leido",
  respondido: "Respondido",
  fallido: "Fallido",
  cancelado: "Cancelado",
};

export const reminderReplies = ["confirma", "cancela", "reprograma"] as const;
export type ReminderReply = (typeof reminderReplies)[number];

export const REMINDER_REPLY_LABEL: Record<ReminderReply, string> = {
  confirma: "Confirmo el turno",
  cancela: "Cancelo el turno",
  reprograma: "Pidio reprogramar",
};

/** Variables que se reemplazan en el cuerpo del mensaje. */
export const REMINDER_VARIABLES = [
  { token: "{{paciente}}", label: "Nombre del paciente" },
  { token: "{{fecha}}", label: "Fecha del turno" },
  { token: "{{hora}}", label: "Hora del turno" },
  { token: "{{profesional}}", label: "Profesional que atiende" },
  { token: "{{sede}}", label: "Sede" },
  { token: "{{direccion}}", label: "Direccion de la sede" },
  { token: "{{clinica}}", label: "Nombre del consultorio" },
] as const;

/* ------------------------------------------------------------------ */
/* Entradas                                                            */
/* ------------------------------------------------------------------ */

export const reminderTemplateSchema = z.object({
  name: z.string().trim().min(3, "Poné un nombre").max(120),
  channel: z.enum(reminderChannels).default("whatsapp"),
  body: z.string().trim().min(10, "El mensaje es demasiado corto").max(1000),
  /** Cuanto antes del turno sale, en minutos. */
  offsetMinutes: z.coerce
    .number()
    .int()
    .min(15, "Minimo 15 minutos antes")
    .max(20_160, "Maximo dos semanas antes")
    .default(1440),
  allowsReply: z.boolean().default(true),
  /** Plantilla aprobada en WhatsApp; sin ella el mensaje no sale fuera de las 24 h. */
  providerTemplate: z.string().trim().max(120).optional(),
  providerLanguage: z.string().trim().max(10).default("es_AR"),
  providerVariables: z.array(z.string().trim().max(40)).max(10).optional(),
  isActive: z.boolean().default(true),
});

export type ReminderTemplateValues = z.output<typeof reminderTemplateSchema>;

export const reminderTemplateUpdateSchema = reminderTemplateSchema.partial();
export type ReminderTemplateUpdateValues = z.output<typeof reminderTemplateUpdateSchema>;

/** Mensaje de prueba, para ver que el proveedor este bien configurado. */
export const reminderTestSchema = z.object({
  destination: z.string().trim().min(6, "Poné un numero de celular").max(40),
  body: z.string().trim().min(5).max(1000).default("Mensaje de prueba de Odonto."),
  templateId: uuid.optional().nullable(),
});

export type ReminderTestValues = z.output<typeof reminderTestSchema>;

/* ------------------------------------------------------------------ */
/* Respuestas                                                          */
/* ------------------------------------------------------------------ */

export type ReminderTemplateDto = {
  id: string;
  name: string;
  channel: ReminderChannel;
  body: string;
  offsetMinutes: number;
  allowsReply: boolean;
  providerTemplate: string | null;
  providerLanguage: string;
  providerVariables: string[] | null;
  isActive: boolean;
  /** Cuantos recordatorios se encolaron con esta plantilla. */
  usageCount: number;
};

export type ReminderDto = {
  id: string;
  patientId: string;
  patientName: string;
  appointmentId: string;
  appointmentAt: string | null;
  templateName: string | null;
  channel: ReminderChannel;
  destination: string;
  body: string;
  status: ReminderStatus;
  scheduledFor: string;
  sentAt: string | null;
  deliveredAt: string | null;
  readAt: string | null;
  reply: ReminderReply | null;
  repliedAt: string | null;
  attempts: number;
  nextAttemptAt: string | null;
  lastError: string | null;
};

export type ReminderSendResultDto = {
  processed: number;
  sent: number;
  failed: number;
  driver: "whatsapp" | "simulado";
};

export type ReminderStatusDto = {
  /** Driver configurado en el servidor. */
  driver: "whatsapp" | "simulado";
  /** Si el servidor tiene las credenciales de WhatsApp cargadas. */
  whatsappConfigured: boolean;
  /** Si el webhook puede validar la firma de Meta. */
  webhookSecured: boolean;
  /** URL que hay que cargar en Meta para recibir estados y respuestas. */
  webhookPath: string;
  pending: number;
  sent: number;
  failed: number;
  /** Pacientes con turno futuro y sin celular cargado: no les llega nada. */
  withoutPhone: number;
};
