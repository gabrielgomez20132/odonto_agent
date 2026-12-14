import { z } from "zod";
import { uuid } from "./common";

/**
 * Dias de la semana con el mismo numero que usa JavaScript (`getDay()`):
 * 0 es domingo. La lista arranca en lunes porque asi se lee una agenda.
 */
export const WEEKDAYS = [
  { value: 1, label: "Lunes", short: "Lun" },
  { value: 2, label: "Martes", short: "Mar" },
  { value: 3, label: "Miercoles", short: "Mie" },
  { value: 4, label: "Jueves", short: "Jue" },
  { value: 5, label: "Viernes", short: "Vie" },
  { value: 6, label: "Sabado", short: "Sab" },
  { value: 0, label: "Domingo", short: "Dom" },
] as const;

export const WEEKDAY_LABEL: Record<number, string> = Object.fromEntries(
  WEEKDAYS.map((day) => [day.value, day.label]),
);

/** "09:00". La base guarda `time`, que vuelve como "09:00:00". */
const timeOfDay = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Poné una hora como 09:00");

/* ------------------------------------------------------------------ */
/* Horarios de atencion                                                */
/* ------------------------------------------------------------------ */

export const workingHourSchema = z
  .object({
    locationId: uuid,
    weekday: z.coerce.number().int().min(0).max(6),
    startTime: timeOfDay,
    endTime: timeOfDay,
    isActive: z.boolean().default(true),
  })
  .refine((values) => values.endTime > values.startTime, {
    path: ["endTime"],
    message: "La hora de fin tiene que ser posterior a la de inicio",
  });

export type WorkingHourValues = z.output<typeof workingHourSchema>;

/** La pantalla manda la semana entera de un profesional, no fila por fila. */
export const workingHoursSchema = z.object({
  hours: z.array(workingHourSchema).max(80),
});

export type WorkingHoursValues = z.output<typeof workingHoursSchema>;

export type WorkingHourDto = {
  id: string;
  locationId: string;
  locationName: string;
  weekday: number;
  startTime: string;
  endTime: string;
  isActive: boolean;
};

export type ProfessionalScheduleDto = {
  professionalId: string;
  professionalName: string;
  color: string;
  /** Sedes donde atiende. Vacio significa todas. */
  locationIds: string[];
  hours: WorkingHourDto[];
};

/* ------------------------------------------------------------------ */
/* Bloqueos                                                            */
/* ------------------------------------------------------------------ */

const isoDateTime = z
  .string()
  .trim()
  .refine((value) => !Number.isNaN(Date.parse(value)), "Fecha invalida");

export const scheduleBlockSchema = z
  .object({
    /** Sin sede, el bloqueo tapa todo el consultorio. */
    locationId: uuid.nullish(),
    /** Sin profesional, tapa a todos los del alcance. */
    professionalId: uuid.nullish(),
    chairId: uuid.nullish(),
    reason: z.string().trim().min(2, "Poné el motivo").max(160),
    notes: z.string().trim().max(500).optional(),
    startsAt: isoDateTime,
    endsAt: isoDateTime,
  })
  .refine((values) => Date.parse(values.endsAt) > Date.parse(values.startsAt), {
    path: ["endsAt"],
    message: "El final tiene que ser posterior al inicio",
  });

export type ScheduleBlockValues = z.output<typeof scheduleBlockSchema>;

export const scheduleBlockUpdateSchema = scheduleBlockSchema;

export type ScheduleBlockDto = {
  id: string;
  locationId: string | null;
  locationName: string | null;
  professionalId: string | null;
  professionalName: string | null;
  chairId: string | null;
  chairName: string | null;
  reason: string;
  notes: string | null;
  startsAt: string;
  endsAt: string;
  /** Turnos ya agendados que caen adentro del bloqueo. */
  appointmentsInRange: number;
  /** Calculado en el servidor: asi todas las pantallas ven lo mismo. */
  isPast: boolean;
};

export type SchedulePageDto = {
  professionals: ProfessionalScheduleDto[];
  locations: { id: string; name: string }[];
  chairs: { id: string; locationId: string; name: string }[];
  blocks: ScheduleBlockDto[];
};

/* ------------------------------------------------------------------ */
/* Lo que devuelve el chequeo al agendar                               */
/* ------------------------------------------------------------------ */

export type AvailabilityIssue = {
  /** `fuera-de-horario` o `bloqueado`. */
  kind: "fuera-de-horario" | "bloqueado";
  message: string;
};

/* ------------------------------------------------------------------ */
/* Huecos libres                                                       */
/* ------------------------------------------------------------------ */

export const slotQuerySchema = z.object({
  locationId: uuid.optional(),
  professionalId: uuid.optional(),
  /** Cuanto dura lo que se va a hacer. */
  durationMin: z.coerce.number().int().min(5).max(240).default(30),
  /** Desde cuando buscar, yyyy-MM-dd. Por defecto, hoy. */
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  /** Cuantos dias mirar hacia adelante. */
  days: z.coerce.number().int().min(1).max(60).default(14),
  /** Cuantos huecos devolver como maximo. */
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

export type SlotQuery = z.output<typeof slotQuerySchema>;

export type SlotDto = {
  /** Inicio en ISO. */
  startsAt: string;
  endsAt: string;
  professionalId: string;
  professionalName: string;
  locationId: string;
  locationName: string;
  chairId: string | null;
};
