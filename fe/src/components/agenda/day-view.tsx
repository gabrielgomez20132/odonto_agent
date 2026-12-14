"use client";

import { useMemo } from "react";
import { AppointmentCard, densityForHeight } from "./appointment-card";
import { PIXELS_PER_MINUTE, hourLabels, minutesFromMidnight } from "@/lib/agenda";
import { cn } from "@/lib/utils";
import type { AgendaAppointment } from "@/server/appointments";

export type Column = { id: string; name: string; color?: string };

/**
 * Vista diaria: una columna por sillon (o por profesional) y los turnos
 * posicionados sobre una grilla horaria. Los que se pisan se reparten el ancho.
 */
export function DayView({
  date,
  columns,
  appointments,
  startHour: openHour,
  endHour: closeHour,
  columnKey,
  onSelect,
  onCreate,
}: {
  date: Date;
  columns: Column[];
  appointments: AgendaAppointment[];
  startHour: number;
  endHour: number;
  columnKey: "chairId" | "professionalId";
  onSelect: (appointment: AgendaAppointment) => void;
  onCreate: (params: { date: Date; time: string; columnId: string }) => void;
}) {
  // La grilla se estira si hay turnos fuera del horario de atencion: si no,
  // quedan con posicion negativa y se dibujan encima del encabezado.
  const { startHour, endHour } = useMemo(
    () => visibleRange(appointments, openHour, closeHour),
    [appointments, openHour, closeHour],
  );
  const hours = hourLabels(startHour, endHour);
  const gridHeight = (endHour - startHour) * 60 * PIXELS_PER_MINUTE;

  const byColumn = useMemo(() => {
    const map = new Map<string, AgendaAppointment[]>();
    for (const column of columns) map.set(column.id, []);
    map.set("sin-asignar", []);

    for (const appointment of appointments) {
      const key = (appointment[columnKey] as string | null) ?? "sin-asignar";
      const bucket = map.get(key) ?? map.get("sin-asignar")!;
      bucket.push(appointment);
    }
    return map;
  }, [appointments, columns, columnKey]);

  const visibleColumns: Column[] = [...columns];
  if ((byColumn.get("sin-asignar")?.length ?? 0) > 0) {
    visibleColumns.push({ id: "sin-asignar", name: "Sin asignar" });
  }

  if (visibleColumns.length === 0) {
    return (
      <p className="text-muted-foreground rounded-lg border border-dashed px-4 py-12 text-center text-sm">
        No hay sillones cargados en esta sede. Agregalos desde Configuracion.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto rounded-lg border">
      <div className="min-w-max">
        {/* Encabezado de columnas */}
        <div className="bg-muted sticky top-0 z-20 flex border-b">
          <div className="w-16 shrink-0 border-r" />
          {visibleColumns.map((column) => (
            <div key={column.id} className="min-w-44 flex-1 border-r px-3 py-2 last:border-r-0">
              <span className="flex items-center gap-2 text-sm font-medium">
                {column.color && (
                  <span className="size-2 rounded-full" style={{ backgroundColor: column.color }} aria-hidden />
                )}
                {column.name}
              </span>
              <span className="text-muted-foreground text-xs">
                {byColumn.get(column.id)?.length ?? 0} turnos
              </span>
            </div>
          ))}
        </div>

        {/* Grilla */}
        <div className="relative flex" style={{ height: gridHeight }}>
          {/* Horas */}
          <div className="w-16 shrink-0 border-r">
            {hours.slice(0, -1).map((hour) => (
              <div
                key={hour}
                className="text-muted-foreground border-b px-2 pt-1 text-right text-xs tabular-nums"
                style={{ height: 60 * PIXELS_PER_MINUTE }}
              >
                {String(hour).padStart(2, "0")}:00
              </div>
            ))}
          </div>

          {visibleColumns.map((column) => {
            const items = byColumn.get(column.id) ?? [];
            const laid = layout(items);

            return (
              <div key={column.id} className="relative min-w-44 flex-1 border-r last:border-r-0">
                {/* Franjas horarias clicables para crear un turno */}
                {hours.slice(0, -1).map((hour) => (
                  <div key={hour} className="border-b" style={{ height: 60 * PIXELS_PER_MINUTE }}>
                    {[0, 30].map((minute) => (
                      <button
                        key={minute}
                        type="button"
                        onClick={() =>
                          onCreate({
                            date,
                            time: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
                            columnId: column.id,
                          })
                        }
                        className="hover:bg-accent/50 block w-full transition-colors"
                        style={{ height: 30 * PIXELS_PER_MINUTE }}
                        aria-label={`Crear turno a las ${hour}:${String(minute).padStart(2, "0")}`}
                      />
                    ))}
                  </div>
                ))}

                {/* Turnos */}
                {laid.map(({ appointment, lane, lanes }) => {
                  const top = (minutesFromMidnight(appointment.startsAt) - startHour * 60) * PIXELS_PER_MINUTE;
                  const height = Math.max(appointment.durationMin * PIXELS_PER_MINUTE - 2, 24);
                  const width = 100 / lanes;

                  return (
                    <AppointmentCard
                      key={appointment.id}
                      appointment={appointment}
                      onSelect={onSelect}
                      density={densityForHeight(height)}
                      className={cn("absolute shadow-sm")}
                      style={{
                        top,
                        height,
                        left: `calc(${lane * width}% + 2px)`,
                        width: `calc(${width}% - 4px)`,
                      }}
                    />
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/**
 * Horas que tiene que mostrar la grilla: el horario de atencion, ampliado para
 * que entre cualquier turno que empiece antes o termine despues.
 */
function visibleRange(appointments: AgendaAppointment[], openHour: number, closeHour: number) {
  let startHour = openHour;
  let endHour = closeHour;
  for (const appointment of appointments) {
    const start = minutesFromMidnight(appointment.startsAt);
    const end = start + appointment.durationMin;
    startHour = Math.min(startHour, Math.floor(start / 60));
    endHour = Math.max(endHour, Math.min(24, Math.ceil(end / 60)));
  }
  return { startHour, endHour };
}

/**
 * Reparte en carriles los turnos que se superponen, para que ninguno tape a otro.
 */
function layout(items: AgendaAppointment[]) {
  const sorted = [...items].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const result: { appointment: AgendaAppointment; lane: number; lanes: number }[] = [];

  let cluster: AgendaAppointment[] = [];
  let clusterEnd = 0;

  function flush() {
    if (cluster.length === 0) return;
    const laneEnds: number[] = [];
    const assigned = cluster.map((appointment) => {
      let lane = laneEnds.findIndex((end) => end <= appointment.startsAt.getTime());
      if (lane === -1) {
        lane = laneEnds.length;
        laneEnds.push(0);
      }
      laneEnds[lane] = appointment.endsAt.getTime();
      return { appointment, lane };
    });

    for (const entry of assigned) {
      result.push({ ...entry, lanes: laneEnds.length });
    }
    cluster = [];
  }

  for (const appointment of sorted) {
    if (cluster.length > 0 && appointment.startsAt.getTime() >= clusterEnd) {
      flush();
      clusterEnd = 0;
    }
    cluster.push(appointment);
    clusterEnd = Math.max(clusterEnd, appointment.endsAt.getTime());
  }
  flush();

  return result;
}
