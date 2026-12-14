"use client";

import { useCallback, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { format } from "date-fns";
import { CalendarDays, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { rangeLabel, shift, toDateParam, type AgendaMode } from "@/lib/agenda";
import type { AppointmentStatus } from "@/lib/validations/appointment";
import type { AgendaAppointment } from "@/server/appointments";
import { AppointmentDialog, type DialogOptions, type DialogState } from "./appointment-dialog";
import { DayView, type Column } from "./day-view";
import { MonthView } from "./month-view";
import { WeekView } from "./week-view";

export type GroupBy = "sillon" | "profesional";

export function AgendaShell({
  mode,
  date,
  groupBy,
  appointments,
  columns,
  options,
  startHour,
  endHour,
  filters,
}: {
  mode: AgendaMode;
  date: Date;
  groupBy: GroupBy;
  appointments: AgendaAppointment[];
  columns: Column[];
  options: DialogOptions;
  startHour: number;
  endHour: number;
  filters: { professionalId?: string; practiceId?: string };
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [dialog, setDialog] = useState<DialogState>({ mode: "closed" });

  const push = useCallback(
    (next: Record<string, string | undefined>) => {
      const search = new URLSearchParams(params.toString());
      for (const [key, value] of Object.entries(next)) {
        if (!value || value === "todos") search.delete(key);
        else search.set(key, value);
      }
      router.push(`${pathname}?${search.toString()}`);
    },
    [params, pathname, router],
  );

  const openCreate = useCallback(
    ({ date: day, time, columnId }: { date: Date; time: string; columnId: string }) => {
      const chair = options.chairs.find((c) => c.id === columnId);
      const professional = options.professionals.find((p) => p.id === columnId);

      setDialog({
        mode: "create",
        defaults: {
          date: toDateParam(day),
          time,
          chairId: chair?.id ?? "sin-sillon",
          professionalId: professional?.id ?? filters.professionalId ?? options.professionals[0]?.id ?? "",
          locationId: chair?.locationId ?? options.locations[0]?.id ?? "",
        },
      });
    },
    [options, filters.professionalId],
  );

  const openEdit = useCallback((appointment: AgendaAppointment) => {
    setDialog({
      mode: "edit",
      patientLabel: appointment.patientName,
      values: {
        id: appointment.id,
        patientId: appointment.patientId,
        professionalId: appointment.professionalId,
        locationId: appointment.locationId,
        chairId: appointment.chairId ?? "sin-sillon",
        practiceId: appointment.practiceId ?? "sin-practica",
        date: format(appointment.startsAt, "yyyy-MM-dd"),
        time: format(appointment.startsAt, "HH:mm"),
        durationMin: appointment.durationMin,
        status: appointment.status as AppointmentStatus,
        reason: appointment.reason ?? "",
        notes: appointment.notes ?? "",
        isFirstVisit: appointment.isFirstVisit,
        sendReminder: appointment.sendReminder,
        isOverbook: appointment.isOverbook,
      },
    });
  }, []);

  return (
    <div className="grid gap-4">
      {/* Barra de control */}
      <div className="flex flex-wrap items-center gap-2">
        <Tabs value={mode} onValueChange={(value) => push({ view: value })}>
          <TabsList>
            <TabsTrigger value="dia">Dia</TabsTrigger>
            <TabsTrigger value="semana">Semana</TabsTrigger>
            <TabsTrigger value="mes">Mes</TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon-sm" onClick={() => push({ date: toDateParam(shift(mode, date, -1)) })}>
            <ChevronLeft />
            <span className="sr-only">Anterior</span>
          </Button>
          <Button variant="outline" size="sm" onClick={() => push({ date: toDateParam(new Date()) })}>
            Hoy
          </Button>
          <Button variant="outline" size="icon-sm" onClick={() => push({ date: toDateParam(shift(mode, date, 1)) })}>
            <ChevronRight />
            <span className="sr-only">Siguiente</span>
          </Button>
        </div>

        <span className="text-sm font-medium capitalize">{rangeLabel(mode, date)}</span>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Select value={filters.professionalId ?? "todos"} onValueChange={(value) => push({ profesional: value })}>
            <SelectTrigger size="sm" className="w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos los profesionales</SelectItem>
              {options.professionals.map((professional) => (
                <SelectItem key={professional.id} value={professional.id}>
                  {professional.lastName}, {professional.firstName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={filters.practiceId ?? "todos"} onValueChange={(value) => push({ practica: value })}>
            <SelectTrigger size="sm" className="w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todas las practicas</SelectItem>
              {options.practices.map((practice) => (
                <SelectItem key={practice.id} value={practice.id}>
                  {practice.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {mode === "dia" && (
            <Select value={groupBy} onValueChange={(value) => push({ agrupar: value })}>
              <SelectTrigger size="sm" className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="sillon">Por sillon</SelectItem>
                <SelectItem value="profesional">Por profesional</SelectItem>
              </SelectContent>
            </Select>
          )}

          <Button size="sm" onClick={() => openCreate({ date, time: "09:00", columnId: "sin-asignar" })}>
            <Plus /> Nuevo turno
          </Button>
        </div>
      </div>

      {appointments.length === 0 && mode !== "mes" && (
        <div className="text-muted-foreground flex items-center gap-2 rounded-lg border border-dashed px-4 py-3 text-sm">
          <CalendarDays className="size-4" />
          No hay turnos para este {mode === "dia" ? "dia" : "periodo"} con los filtros actuales.
        </div>
      )}

      {mode === "dia" && (
        <DayView
          date={date}
          columns={columns}
          appointments={appointments}
          startHour={startHour}
          endHour={endHour}
          columnKey={groupBy === "sillon" ? "chairId" : "professionalId"}
          onSelect={openEdit}
          onCreate={openCreate}
        />
      )}

      {mode === "semana" && <WeekView date={date} appointments={appointments} onSelect={openEdit} onCreate={openCreate} />}

      {mode === "mes" && (
        <MonthView
          date={date}
          appointments={appointments}
          onSelectDay={(day) => push({ view: "dia", date: toDateParam(day) })}
        />
      )}

      <AppointmentDialog
        state={dialog}
        onOpenChange={(open) => !open && setDialog({ mode: "closed" })}
        options={options}
      />
    </div>
  );
}
