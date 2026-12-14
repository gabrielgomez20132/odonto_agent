"use client";

import { format, isSameDay, isSameMonth, isToday } from "date-fns";
import { cn } from "@/lib/utils";
import { daysOfMonthGrid } from "@/lib/agenda";
import type { AgendaAppointment } from "@/server/appointments";

const WEEKDAYS = ["Lun", "Mar", "Mie", "Jue", "Vie", "Sab", "Dom"];

/**
 * Vista mensual: una grilla de semanas con los primeros turnos de cada dia.
 * Sirve para ver la carga del mes de un vistazo y saltar al dia.
 */
export function MonthView({
  date,
  appointments,
  onSelectDay,
}: {
  date: Date;
  appointments: AgendaAppointment[];
  onSelectDay: (day: Date) => void;
}) {
  const days = daysOfMonthGrid(date);

  return (
    <div className="overflow-hidden rounded-lg border">
      <div className="bg-muted/40 grid grid-cols-7 border-b">
        {WEEKDAYS.map((label) => (
          <div key={label} className="text-muted-foreground px-2 py-2 text-center text-xs font-medium">
            {label}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7">
        {days.map((day) => {
          const items = appointments.filter((a) => isSameDay(a.startsAt, day));
          const outside = !isSameMonth(day, date);
          const active = items.filter((a) => a.status !== "cancelado" && a.status !== "ausente");

          return (
            <button
              key={day.toISOString()}
              type="button"
              onClick={() => onSelectDay(day)}
              className={cn(
                "hover:bg-accent/50 min-h-24 border-r border-b p-2 text-left transition-colors last:border-r-0",
                outside && "bg-muted/30 text-muted-foreground",
                isToday(day) && "bg-primary/5",
              )}
            >
              <span className={cn("text-sm font-medium tabular-nums", isToday(day) && "text-primary")}>
                {format(day, "d")}
              </span>

              {active.length > 0 && (
                <span className="bg-primary/10 text-primary mt-1 block w-fit rounded px-1.5 py-0.5 text-[10px] font-medium">
                  {active.length} {active.length === 1 ? "turno" : "turnos"}
                </span>
              )}

              <span className="mt-1 grid gap-0.5">
                {items.slice(0, 3).map((appointment) => (
                  <span key={appointment.id} className="flex items-center gap-1 truncate text-[11px]">
                    <span
                      className="size-1.5 shrink-0 rounded-full"
                      style={{ backgroundColor: appointment.professionalColor }}
                      aria-hidden
                    />
                    <span className="truncate">
                      {format(appointment.startsAt, "HH:mm")} {appointment.patientName.split(",")[0]}
                    </span>
                  </span>
                ))}
                {items.length > 3 && (
                  <span className="text-muted-foreground text-[11px]">+{items.length - 3} mas</span>
                )}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
