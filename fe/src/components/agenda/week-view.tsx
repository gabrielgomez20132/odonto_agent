"use client";

import { isSameDay, isToday } from "date-fns";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { AppointmentCard } from "./appointment-card";
import { cn } from "@/lib/utils";
import { daysOfWeek } from "@/lib/agenda";
import type { AgendaAppointment } from "@/server/appointments";

/** Vista semanal: siete columnas con los turnos de cada dia, en orden horario. */
export function WeekView({
  date,
  appointments,
  onSelect,
  onCreate,
}: {
  date: Date;
  appointments: AgendaAppointment[];
  onSelect: (appointment: AgendaAppointment) => void;
  onCreate: (params: { date: Date; time: string; columnId: string }) => void;
}) {
  const days = daysOfWeek(date);

  return (
    <div className="grid gap-3 md:grid-cols-7">
      {days.map((day) => {
        const items = appointments.filter((a) => isSameDay(a.startsAt, day));
        const today = isToday(day);

        return (
          <section
            key={day.toISOString()}
            className={cn("flex min-h-40 flex-col rounded-lg border", today && "border-primary/50 bg-primary/5")}
          >
            <header className="flex items-baseline justify-between border-b px-3 py-2">
              <span className="text-sm font-medium capitalize">{format(day, "EEE d", { locale: es })}</span>
              <span className="text-muted-foreground text-xs">{items.length}</span>
            </header>

            <div className="grid flex-1 content-start gap-1.5 p-2">
              {items.map((appointment) => (
                <AppointmentCard key={appointment.id} appointment={appointment} onSelect={onSelect} density="sm" />
              ))}

              <button
                type="button"
                onClick={() => onCreate({ date: day, time: "09:00", columnId: "sin-asignar" })}
                className="text-muted-foreground hover:text-foreground hover:border-foreground/30 mt-1 rounded-md border border-dashed px-2 py-1.5 text-xs transition-colors"
              >
                + Agregar
              </button>
            </div>
          </section>
        );
      })}
    </div>
  );
}
