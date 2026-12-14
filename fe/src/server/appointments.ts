import "server-only";
import type { AgendaQuery, AppointmentDto } from "@odonto/be/contract";
import { api } from "./api";

/**
 * Turno tal como lo consumen los componentes de la agenda: igual al DTO pero
 * con fechas ya convertidas a Date, que es lo que espera date-fns.
 */
export type AgendaAppointment = Omit<AppointmentDto, "startsAt" | "endsAt"> & {
  startsAt: Date;
  endsAt: Date;
};

export type AgendaFilters = {
  from: Date;
  to: Date;
  locationId?: string;
  professionalId?: string;
  chairId?: string;
  practiceId?: string;
};

export async function getAgendaAppointments(filters: AgendaFilters): Promise<AgendaAppointment[]> {
  const query: Record<string, string | undefined> = {
    from: filters.from.toISOString(),
    to: filters.to.toISOString(),
    locationId: filters.locationId,
    professionalId: filters.professionalId,
    chairId: filters.chairId,
    practiceId: filters.practiceId,
  };

  const rows = await api.get<AppointmentDto[]>("/appointments", { query });

  return rows.map((row) => ({
    ...row,
    startsAt: new Date(row.startsAt),
    endsAt: new Date(row.endsAt),
  }));
}

export type { AgendaQuery };
