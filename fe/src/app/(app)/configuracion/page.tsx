import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, CalendarSync, FileSignature, KeyRound, ListOrdered, ShieldCheck, Users } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { ClinicCard } from "@/components/org/clinic-card";
import { LocationsManager } from "@/components/org/locations-manager";
import { ProfessionalsManager } from "@/components/org/professionals-manager";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ROLE_LABELS } from "@odonto/be/contract";
import { formatCurrency } from "@/lib/format";
import { getCalendarStatus } from "@/server/calendar";
import { getInsurers, getPractices } from "@/server/catalog";
import { getConsentTemplates } from "@/server/consents";
import { getOrgSettings } from "@/server/org";
import { getSchedule } from "@/server/schedule";
import { getUsers } from "@/server/users";
import { hasRole } from "@/server/session";
import { requirePermission } from "@/server/permissions";

export const metadata: Metadata = { title: "Configuracion" };

export default async function SettingsPage() {
  const me = await requirePermission("configuracion");
  // Usuarios y permisos quedan para administracion aunque otro rol tenga
  // acceso a la configuracion: si no, podria darse mas permisos a si mismo.
  const isAdmin = hasRole(me, "admin");

  const [org, practices, consentTemplates, insurers, calendar, usuarios, agenda] = await Promise.all([
    getOrgSettings(),
    getPractices({ includeInactive: true }),
    getConsentTemplates(true),
    getInsurers(true),
    getCalendarStatus(),
    isAdmin ? getUsers() : Promise.resolve({ users: [] as Awaited<ReturnType<typeof getUsers>>["users"] }),
    getSchedule(),
  ]);

  const conAcceso = usuarios.users.filter((user) => user.isActive);
  const conHorario = agenda.professionals.filter((professional) => professional.hours.length > 0);
  const bloqueosVigentes = agenda.blocks.filter((block) => !block.isPast);

  const activePractices = practices.filter((practice) => practice.isActive);

  return (
    <>
      <PageHeader
        title="Configuracion"
        description={`${org.clinic.name} · plan ${org.clinic.plan}`}
      />

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <ClinicCard clinic={org.clinic} />

        <LocationsManager locations={org.locations} />

        <ProfessionalsManager professionals={org.professionals} locations={org.locations} />

        {isAdmin && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Roles y permisos</CardTitle>
            <CardDescription>
              Qué puede ver y editar cada rol: agenda, pacientes, caja, configuración y el resto de las secciones.
            </CardDescription>
            <CardAction>
              <Button size="sm" variant="outline" asChild>
                <Link href="/configuracion/permisos">
                  <KeyRound /> Configurar
                </Link>
              </Button>
            </CardAction>
          </CardHeader>
        </Card>
        )}

        {isAdmin && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Usuarios</CardTitle>
            <CardDescription>
              {conAcceso.length} {conAcceso.length === 1 ? "persona entra" : "personas entran"} al
              sistema{usuarios.users.length > conAcceso.length
                ? `, ${usuarios.users.length - conAcceso.length} sin acceso`
                : ""}
              .
            </CardDescription>
            <CardAction>
              <Button size="sm" variant="outline" asChild>
                <Link href="/configuracion/usuarios">
                  <Users /> Administrar
                </Link>
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="grid gap-2">
            {usuarios.users.slice(0, 5).map((user) => (
              <div key={user.id} className="flex items-center gap-2 rounded-lg border px-3 py-2">
                <span className="min-w-0 flex-1 truncate text-sm font-medium">
                  {user.name ?? user.email}
                </span>
                <Badge variant={user.isActive ? "outline" : "secondary"}>
                  {ROLE_LABELS[user.role]}
                </Badge>
              </div>
            ))}
            {usuarios.users.length > 5 && (
              <p className="text-muted-foreground text-xs">
                y {usuarios.users.length - 5} usuarios mas.
              </p>
            )}
          </CardContent>
        </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Horarios y bloqueos</CardTitle>
            <CardDescription>
              {conHorario.length} de {agenda.professionals.length} profesionales con horario cargado
              {bloqueosVigentes.length > 0
                ? `, ${bloqueosVigentes.length} ${bloqueosVigentes.length === 1 ? "bloqueo vigente" : "bloqueos vigentes"}`
                : ""}
              .
            </CardDescription>
            <CardAction>
              <Button size="sm" variant="outline" asChild>
                <Link href="/configuracion/horarios">
                  <CalendarClock /> Editar
                </Link>
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="grid gap-2">
            {agenda.professionals.slice(0, 5).map((professional) => (
              <div
                key={professional.professionalId}
                className="flex items-center gap-2 rounded-lg border px-3 py-2"
              >
                <span
                  className="size-2 shrink-0 rounded-full"
                  style={{ backgroundColor: professional.color }}
                  aria-hidden
                />
                <span className="min-w-0 flex-1 truncate text-sm font-medium">
                  {professional.professionalName}
                </span>
                <span className="text-muted-foreground text-xs">
                  {professional.hours.length === 0
                    ? "Sin horario"
                    : `${professional.hours.length} tramos`}
                </span>
              </div>
            ))}
            {agenda.professionals.length === 0 && (
              <p className="text-muted-foreground text-sm">Todavia no hay profesionales cargados.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Nomenclador</CardTitle>
            <CardDescription>
              {activePractices.length} practicas activas de {practices.length}. Es el arancel del
              consultorio.
            </CardDescription>
            <CardAction>
              <Button size="sm" variant="outline" asChild>
                <Link href="/configuracion/nomenclador">
                  <ListOrdered /> Editar
                </Link>
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="grid gap-2">
            {activePractices.slice(0, 5).map((practice) => (
              <div key={practice.id} className="flex items-center gap-2 rounded-lg border px-3 py-2">
                <span
                  className="size-2 shrink-0 rounded-full"
                  style={{ backgroundColor: practice.color }}
                  aria-hidden
                />
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{practice.name}</span>
                <span className="text-muted-foreground text-xs tabular-nums">
                  {formatCurrency(practice.basePrice)}
                </span>
              </div>
            ))}
            {activePractices.length > 5 && (
              <p className="text-muted-foreground text-xs">
                y {activePractices.length - 5} practicas mas.
              </p>
            )}
            {practices.length === 0 && (
              <p className="text-muted-foreground text-sm">Todavia no hay practicas cargadas.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Obras sociales y aranceles</CardTitle>
            <CardDescription>
              {insurers.length} obras sociales con{" "}
              {insurers.reduce((total, insurer) => total + insurer.plans.length, 0)} planes.
            </CardDescription>
            <CardAction>
              <Button size="sm" variant="outline" asChild>
                <Link href="/configuracion/coberturas">
                  <ShieldCheck /> Editar
                </Link>
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="grid gap-2">
            {insurers.slice(0, 5).map((insurer) => (
              <div key={insurer.id} className="flex items-center gap-2 rounded-lg border px-3 py-2">
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{insurer.name}</span>
                <span className="text-muted-foreground text-xs">
                  {insurer.plans.length} {insurer.plans.length === 1 ? "plan" : "planes"}
                </span>
                <Badge variant="outline">{insurer.patientsCount} pac.</Badge>
              </div>
            ))}
            {insurers.length === 0 && (
              <p className="text-muted-foreground text-sm">Todavia no hay obras sociales cargadas.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Consentimientos informados</CardTitle>
            <CardDescription>
              {consentTemplates.length} plantillas cargadas. El paciente las firma en pantalla.
            </CardDescription>
            <CardAction>
              <Button size="sm" variant="outline" asChild>
                <Link href="/configuracion/consentimientos">
                  <FileSignature /> Editar
                </Link>
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="grid gap-2">
            {consentTemplates.map((template) => (
              <div key={template.id} className="flex items-center gap-2 rounded-lg border px-3 py-2">
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{template.title}</span>
                <Badge variant={template.isActive ? "outline" : "secondary"}>
                  {template.code} v{template.version}
                </Badge>
              </div>
            ))}
            {consentTemplates.length === 0 && (
              <p className="text-muted-foreground text-sm">Todavia no hay plantillas cargadas.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Calendario</CardTitle>
            <CardDescription>
              {calendar.accounts.length === 0
                ? "Ningun profesional conecto su calendario todavia."
                : `${calendar.accounts.length} ${calendar.accounts.length === 1 ? "calendario conectado" : "calendarios conectados"}.`}{" "}
              Los turnos se publican en un solo sentido.
            </CardDescription>
            <CardAction>
              <Button size="sm" variant="outline" asChild>
                <Link href="/configuracion/calendario">
                  <CalendarSync /> Conectar
                </Link>
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="grid gap-2">
            {calendar.accounts.map((account) => (
              <div key={account.id} className="flex items-center gap-2 rounded-lg border px-3 py-2">
                <span className="min-w-0 flex-1 truncate text-sm font-medium">
                  {account.professionalName}
                </span>
                {account.pending > 0 && <Badge variant="warning">{account.pending} en cola</Badge>}
                <Badge variant={account.syncEnabled ? "outline" : "secondary"}>
                  {account.syncEnabled ? "Activo" : "En pausa"}
                </Badge>
              </div>
            ))}
            {calendar.accounts.length === 0 && (
              <p className="text-muted-foreground text-sm">
                Cada profesional conecta el suyo desde esta pantalla.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
