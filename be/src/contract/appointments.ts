import { z } from "zod";
import { uuid } from "./common";

export const appointmentStatuses = [
  "programado",
  "confirmado",
  "en_sala",
  "en_atencion",
  "completado",
  "cancelado",
  "ausente",
] as const;

export type AppointmentStatus = (typeof appointmentStatuses)[number];

export const STATUS_LABEL: Record<AppointmentStatus, string> = {
  programado: "Programado",
  confirmado: "Confirmado",
  en_sala: "En sala",
  en_atencion: "En atencion",
  completado: "Completado",
  cancelado: "Cancelado",
  ausente: "Ausente",
};

/** Estados en los que el turno ocupa el sillon y hay que chequear solapamiento. */
export const ACTIVE_STATUSES: AppointmentStatus[] = [
  "programado",
  "confirmado",
  "en_sala",
  "en_atencion",
];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Campo opcional que en el formulario viaja como el centinela ("sin-sillon")
 * en vez de vacio, porque un <Select> no acepta value="".
 */
const optionalId = (sentinel: string) =>
  z
    .string()
    .optional()
    .transform((v) => (v === "" || v === sentinel ? undefined : v))
    .refine((v) => v === undefined || UUID_RE.test(v), "Identificador invalido");

export const appointmentSchema = z
  .object({
    id: uuid.optional(),
    patientId: uuid.describe("Elegi un paciente"),
    professionalId: uuid.describe("Elegi un profesional"),
    locationId: uuid.describe("Elegi una sede"),
    chairId: optionalId("sin-sillon"),
    practiceId: optionalId("sin-practica"),
    /** Fecha en formato yyyy-MM-dd. */
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Elegi la fecha"),
    /** Hora en formato HH:mm. */
    time: z.string().regex(/^\d{2}:\d{2}$/, "Hora invalida"),
    durationMin: z.coerce.number().int().min(5, "Minimo 5 minutos").max(480),
    status: z.enum(appointmentStatuses).default("programado"),
    reason: z.string().trim().max(240).optional(),
    notes: z.string().trim().max(2000).optional(),
    isFirstVisit: z.boolean().default(false),
    /** Mandar el recordatorio por WhatsApp de este turno. */
    sendReminder: z.boolean().default(true),
    /** Sobreturno: se guarda aunque el horario este ocupado. */
    isOverbook: z.boolean().default(false),
    /** Guardar aunque se superponga con otro turno. */
    force: z.boolean().default(false),
  })
  .refine((v) => !Number.isNaN(Date.parse(`${v.date}T${v.time}:00`)), {
    message: "Fecha u hora invalida",
    path: ["date"],
  });

export type AppointmentInput = z.input<typeof appointmentSchema>;
export type AppointmentValues = z.output<typeof appointmentSchema>;

export const appointmentStatusSchema = z.object({
  status: z.enum(appointmentStatuses),
  reason: z.string().trim().max(240).optional(),
});

export const agendaQuerySchema = z.object({
  /** Rango a consultar, en ISO. */
  from: z.string().datetime({ offset: true }),
  to: z.string().datetime({ offset: true }),
  locationId: uuid.optional(),
  professionalId: uuid.optional(),
  chairId: uuid.optional(),
  practiceId: uuid.optional(),
});

export type AgendaQuery = z.output<typeof agendaQuerySchema>;

export type AppointmentDto = {
  id: string;
  startsAt: string;
  endsAt: string;
  durationMin: number;
  status: AppointmentStatus;
  reason: string | null;
  notes: string | null;
  isFirstVisit: boolean;
  sendReminder: boolean;
  isOverbook: boolean;
  patientId: string;
  patientName: string;
  patientMobile: string | null;
  patientAlerts: number;
  professionalId: string;
  professionalName: string;
  professionalColor: string;
  chairId: string | null;
  chairName: string | null;
  practiceId: string | null;
  practiceName: string | null;
  practiceColor: string | null;
  locationId: string;
  locationName: string;
};

/** Respuesta al intentar guardar un turno que se pisa con otro. */
export type AppointmentConflictDto = {
  conflicts: { id: string; patientName: string; startsAt: string; endsAt: string }[];
};
