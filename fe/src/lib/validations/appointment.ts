import type { AppointmentStatus } from "@odonto/be/contract";

export {
  appointmentStatuses,
  appointmentSchema,
  appointmentStatusSchema,
  agendaQuerySchema,
  ACTIVE_STATUSES,
  STATUS_LABEL,
  type AppointmentStatus,
  type AppointmentInput,
  type AppointmentValues,
  type AgendaQuery,
} from "@odonto/be/contract";

/**
 * Como se pinta cada estado en la grilla. Vive en fe/ porque son clases de
 * Tailwind: la API no tiene por que saber de colores.
 */
export const STATUS_STYLE: Record<AppointmentStatus, string> = {
  programado: "border-l-slate-400 bg-slate-50 dark:bg-slate-900/40",
  confirmado: "border-l-sky-500 bg-sky-50 dark:bg-sky-950/40",
  en_sala: "border-l-amber-500 bg-amber-50 dark:bg-amber-950/40",
  en_atencion: "border-l-violet-500 bg-violet-50 dark:bg-violet-950/40",
  completado: "border-l-emerald-500 bg-emerald-50 dark:bg-emerald-950/40",
  cancelado: "border-l-rose-400 bg-rose-50 line-through opacity-70 dark:bg-rose-950/30",
  ausente: "border-l-rose-600 bg-rose-100 dark:bg-rose-950/50",
};
