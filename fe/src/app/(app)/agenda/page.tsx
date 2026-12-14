import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { AgendaShell, type GroupBy } from "@/components/agenda/agenda-shell";
import { rangeFor, type AgendaMode } from "@/lib/agenda";
import { getActiveLocation, getChairs, getClinic, getLocations, getPractices, getProfessionals } from "@/server/clinic";
import { getAgendaAppointments } from "@/server/appointments";
import { requirePermission } from "@/server/permissions";

export const metadata: Metadata = { title: "Agenda" };

const MODES: AgendaMode[] = ["dia", "semana", "mes"];

export default async function AgendaPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePermission("agenda");
  const raw = await searchParams;
  const pick = (key: string) => (typeof raw[key] === "string" ? (raw[key] as string) : undefined);

  const mode: AgendaMode = MODES.includes(pick("view") as AgendaMode) ? (pick("view") as AgendaMode) : "dia";
  const dateParam = pick("date");
  const date = dateParam && !Number.isNaN(Date.parse(dateParam)) ? new Date(`${dateParam}T12:00:00`) : new Date();
  const groupBy: GroupBy = pick("agrupar") === "profesional" ? "profesional" : "sillon";

  const professionalId = pick("profesional");
  const practiceId = pick("practica");

  const [clinic, locations, activeLocation, professionals, practices] = await Promise.all([
    getClinic(),
    getLocations(),
    getActiveLocation(),
    getProfessionals(),
    getPractices(),
  ]);

  const chairs = await getChairs();
  const { from, to } = rangeFor(mode, date);

  const appointments = await getAgendaAppointments({
    from,
    to,
    // Todas las vistas respetan la sede activa del selector del encabezado.
    locationId: activeLocation?.id ?? undefined,
    professionalId,
    practiceId,
  });

  const locationChairs = chairs.filter((chair) => chair.locationId === activeLocation?.id);

  const columns =
    groupBy === "sillon"
      ? locationChairs.map((chair) => ({ id: chair.id, name: chair.name, color: chair.color }))
      : professionals
          .filter((professional) => !professionalId || professional.id === professionalId)
          // Un profesional sin sedes asignadas atiende en todas.
          .filter(
            (professional) =>
              professional.locationIds.length === 0 ||
              !activeLocation ||
              professional.locationIds.includes(activeLocation.id),
          )
          .map((professional) => ({
            id: professional.id,
            name: `${professional.lastName}, ${professional.firstName}`,
            color: professional.color,
          }));

  const startHour = clinic.settings.agendaStartHour ?? 8;
  const endHour = clinic.settings.agendaEndHour ?? 20;

  return (
    <>
      <PageHeader
        title="Agenda"
        description={
          activeLocation
            ? `${activeLocation.name} · ${appointments.length} turnos en el periodo`
            : "Configura al menos una sede para empezar a agendar."
        }
      />

      <AgendaShell
        mode={mode}
        date={date}
        groupBy={groupBy}
        appointments={appointments}
        columns={columns}
        startHour={startHour}
        endHour={endHour}
        filters={{ professionalId, practiceId }}
        options={{
          locations: locations.map((l) => ({ id: l.id, name: l.name })),
          professionals: professionals.map((p) => ({
            id: p.id,
            firstName: p.firstName,
            lastName: p.lastName,
            color: p.color,
          })),
          chairs: chairs.map((c) => ({ id: c.id, name: c.name, locationId: c.locationId })),
          practices: practices.map((p) => ({
            id: p.id,
            name: p.name,
            category: p.category,
            defaultDurationMin: p.defaultDurationMin,
          })),
        }}
      />
    </>
  );
}
