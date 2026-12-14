"use client";

import { AlertTriangle, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatTime } from "@/lib/format";
import { STATUS_LABEL, STATUS_STYLE, type AppointmentStatus } from "@/lib/validations/appointment";
import type { AgendaAppointment } from "@/server/appointments";

/** Cuanta informacion entra segun la altura del bloque en la grilla. */
export type Density = "xs" | "sm" | "full";

export function densityForHeight(height: number): Density {
  if (height < 40) return "xs";
  if (height < 74) return "sm";
  return "full";
}

/** Bloque de turno en la grilla: paciente, hora y practica sin desbordar. */
export function AppointmentCard({
  appointment,
  onSelect,
  density = "full",
  style,
  className,
}: {
  appointment: AgendaAppointment;
  onSelect: (appointment: AgendaAppointment) => void;
  density?: Density;
  style?: React.CSSProperties;
  className?: string;
}) {
  const status = appointment.status as AppointmentStatus;
  const flags = (
    <>
      {appointment.isOverbook && (
        <span className="shrink-0 rounded bg-orange-500 px-1 text-[9px] font-bold tracking-wide text-white uppercase" title="Sobreturno">
          ST
        </span>
      )}
      {appointment.isFirstVisit && <Sparkles className="size-3 shrink-0 text-amber-500" />}
      {appointment.patientAlerts > 0 && <AlertTriangle className="text-destructive size-3 shrink-0" />}
    </>
  );

  return (
    <button
      type="button"
      onClick={() => onSelect(appointment)}
      style={style}
      title={`${formatTime(appointment.startsAt)} · ${appointment.patientName} · ${
        appointment.practiceName ?? appointment.reason ?? "Sin practica"
      } · ${appointment.professionalName} · ${STATUS_LABEL[status]}${appointment.isOverbook ? " · Sobreturno" : ""}`}
      className={cn(
        "hover:ring-ring/50 flex w-full flex-col overflow-hidden rounded-md border border-l-4 px-2 py-1 text-left text-xs leading-tight transition hover:ring-2",
        STATUS_STYLE[status],
        appointment.isOverbook && "border-dashed",
        className,
      )}
    >
      {density === "xs" ? (
        <span className="flex items-center gap-1 truncate">
          <span className="font-medium tabular-nums">{formatTime(appointment.startsAt)}</span>
          {flags}
          <span className="truncate">{appointment.patientName}</span>
        </span>
      ) : (
        <>
          <span className="flex items-center gap-1">
            <span className="font-medium tabular-nums">{formatTime(appointment.startsAt)}</span>
            {flags}
          </span>
          <span className="truncate font-medium">{appointment.patientName}</span>

          {density === "full" && (
            <>
              <span className="text-muted-foreground truncate">
                {appointment.practiceName ?? appointment.reason ?? "Sin practica"}
              </span>
              <span className="mt-auto flex items-center gap-1 pt-0.5">
                <span
                  className="size-2 shrink-0 rounded-full"
                  style={{ backgroundColor: appointment.professionalColor }}
                  aria-hidden
                />
                <span className="text-muted-foreground truncate">{appointment.professionalName}</span>
              </span>
            </>
          )}
        </>
      )}
    </button>
  );
}
