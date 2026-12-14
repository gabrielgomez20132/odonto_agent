import type { Metadata } from "next";
import Link from "next/link";
import {
  CalendarCheck,
  CalendarDays,
  CircleDollarSign,
  Lock,
  Repeat,
  TrendingUp,
  UserPlus,
  UserX,
} from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { ActivityChart } from "@/components/panel/activity-chart";
import { StatCard } from "@/components/panel/stat-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrency, formatNumber, formatPercent, formatTime } from "@/lib/format";
import { STATUS_LABEL, type AppointmentStatus } from "@/lib/validations/appointment";
import {
  getMonthMetrics,
  getMonthlyActivity,
  getProductionByProfessional,
  getRecurrence,
  getTodayAgenda,
  getTodaySummary,
  getTopPractices,
} from "@/server/analytics";
import { getActiveLocation, getClinic } from "@/server/clinic";
import { requireUser } from "@/server/session";
import { canAccess } from "@/server/permissions";

export const metadata: Metadata = { title: "Panel" };

export default async function PanelPage() {
  const [user, clinic, location] = await Promise.all([requireUser(), getClinic(), getActiveLocation()]);

  const isAdmin = await canAccess("reportes");
  const hasAnalytics = clinic.plan === "profesional";

  const [today, agenda, month] = await Promise.all([
    getTodaySummary(location?.id),
    getTodayAgenda(location?.id),
    // Los numeros del mes incluyen produccion, asi que la API los da solo a
    // administracion: quien no llega, ni los pide.
    isAdmin ? getMonthMetrics() : Promise.resolve(null),
  ]);

  const [byProfessional, activity, topPractices, recurrence] =
    isAdmin && hasAnalytics
      ? await Promise.all([getProductionByProfessional(), getMonthlyActivity(), getTopPractices(), getRecurrence()])
      : [[], [], [], { unicos: 0, recurrentes: 0, fieles: 0 }];

  return (
    <>
      <PageHeader
        title={`Hola, ${user.name.split(" ")[0]}`}
        description={location ? `Actividad de ${location.name}` : "Actividad del consultorio"}
        actions={
          <Button asChild>
            <Link href="/agenda">
              <CalendarDays /> Ver agenda
            </Link>
          </Button>
        }
      />

      <div className="grid gap-6">
        {/* Hoy */}
        <section
          className={`grid gap-3 sm:grid-cols-2 ${month ? "xl:grid-cols-4" : "xl:grid-cols-3"}`}
        >
          <StatCard
            label="Turnos de hoy"
            value={formatNumber(today.total)}
            hint={`${today.confirmados} confirmados · ${today.enSala} en sala`}
            icon={CalendarDays}
          />
          <StatCard
            label="Atendidos hoy"
            value={formatNumber(today.completados)}
            hint={`${today.cancelados} cancelados`}
            icon={CalendarCheck}
            tone="positive"
          />
          <StatCard
            label="Ausentes hoy"
            value={formatNumber(today.ausentes)}
            hint="Pacientes que no vinieron"
            icon={UserX}
            tone={today.ausentes > 0 ? "warning" : "default"}
          />
          {month && (
            <StatCard
              label="Pacientes nuevos del mes"
              value={formatNumber(month.newPatients)}
              hint={`${formatNumber(month.appointments)} turnos en el mes`}
              icon={UserPlus}
            />
          )}
        </section>

        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="grid min-w-0 content-start gap-6">
            {month && (
              <section className="grid gap-3 sm:grid-cols-3">
                <StatCard
                  label="Produccion del mes"
                  value={formatCurrency(month.production)}
                  hint={`${formatNumber(month.practicesDone)} practicas realizadas`}
                  icon={CircleDollarSign}
                  tone="positive"
                />
                <StatCard
                  label="Turnos completados"
                  value={formatNumber(month.completed)}
                  hint="En el mes en curso"
                  icon={TrendingUp}
                />
                <StatCard
                  label="Ausentismo"
                  value={formatPercent(month.noShowRate, 1)}
                  hint="Turnos marcados como ausente"
                  icon={UserX}
                  tone={month.noShowRate > 10 ? "danger" : "default"}
                />
              </section>
            )}

            {isAdmin && !hasAnalytics && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Lock className="size-4" /> Analiticas del consultorio
                  </CardTitle>
                  <CardDescription>
                    La produccion por odontologo, la evolucion mensual y las metricas de recurrencia estan disponibles en
                    el plan Profesional.
                  </CardDescription>
                </CardHeader>
              </Card>
            )}

            {isAdmin && hasAnalytics && (
              <>
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Actividad de los ultimos meses</CardTitle>
                    <CardDescription>Turnos atendidos frente a los que se perdieron.</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <ActivityChart data={activity} />
                  </CardContent>
                </Card>

                <div className="grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">Produccion por odontologo</CardTitle>
                      <CardDescription>Mes en curso.</CardDescription>
                    </CardHeader>
                    <CardContent className="grid gap-3">
                      {byProfessional.length === 0 && (
                        <p className="text-muted-foreground text-sm">Todavia no hay practicas registradas este mes.</p>
                      )}
                      {byProfessional.map((professional) => {
                        const max = Math.max(1, ...byProfessional.map((p) => p.amount));
                        return (
                          <div key={professional.id} className="grid gap-1">
                            <div className="flex items-baseline justify-between gap-2 text-sm">
                              <span className="flex min-w-0 items-center gap-2">
                                <span
                                  className="size-2 shrink-0 rounded-full"
                                  style={{ backgroundColor: professional.color }}
                                />
                                <span className="truncate">{professional.name}</span>
                              </span>
                              <span className="shrink-0 font-medium tabular-nums">
                                {formatCurrency(professional.amount)}
                              </span>
                            </div>
                            <div className="bg-muted h-1.5 overflow-hidden rounded-full">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${(professional.amount / max) * 100}%`,
                                  backgroundColor: professional.color,
                                }}
                              />
                            </div>
                            <span className="text-muted-foreground text-xs">
                              {formatNumber(professional.practices)} practicas
                            </span>
                          </div>
                        );
                      })}
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">Practicas mas realizadas</CardTitle>
                      <CardDescription>Ultimos 6 meses.</CardDescription>
                    </CardHeader>
                    <CardContent className="grid gap-2">
                      {topPractices.length === 0 && (
                        <p className="text-muted-foreground text-sm">Sin practicas registradas.</p>
                      )}
                      {topPractices.map((practice) => (
                        <div key={practice.name} className="flex items-start justify-between gap-3 text-sm">
                          <span className="min-w-0 flex-1 leading-snug">{practice.name}</span>
                          <span className="flex shrink-0 items-center gap-2">
                            <Badge variant="secondary">{formatNumber(practice.total)}</Badge>
                            <span className="text-muted-foreground tabular-nums">{formatCurrency(practice.amount)}</span>
                          </span>
                        </div>
                      ))}
                    </CardContent>
                  </Card>
                </div>

                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <Repeat className="size-4" /> Recurrencia de pacientes
                    </CardTitle>
                    <CardDescription>Cuantas veces vuelve cada paciente al consultorio.</CardDescription>
                  </CardHeader>
                  <CardContent className="grid gap-3 sm:grid-cols-3">
                    <Recurrence label="Vinieron una vez" value={recurrence.unicos} />
                    <Recurrence label="Entre 2 y 4 visitas" value={recurrence.recurrentes} />
                    <Recurrence label="5 visitas o mas" value={recurrence.fieles} />
                  </CardContent>
                </Card>
              </>
            )}
          </div>

          {/* Agenda del dia */}
          <Card className="h-fit">
            <CardHeader>
              <CardTitle className="text-base">Turnos de hoy</CardTitle>
              <CardDescription>{location?.name ?? "Todas las sedes"}</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-2">
              {agenda.length === 0 && <p className="text-muted-foreground text-sm">No hay turnos agendados para hoy.</p>}

              {agenda.map((appointment) => (
                <Link
                  key={appointment.id}
                  href={`/pacientes/${appointment.patientId}`}
                  className="hover:bg-accent grid gap-0.5 rounded-lg border px-3 py-2 transition-colors"
                >
                  <span className="flex items-center gap-2 text-sm">
                    <span className="font-medium tabular-nums">{formatTime(appointment.startsAt)}</span>
                    <span className="size-2 rounded-full" style={{ backgroundColor: appointment.color }} />
                    <span className="min-w-0 flex-1 truncate">{appointment.patientName}</span>
                  </span>
                  <span className="text-muted-foreground flex items-center gap-2 text-xs">
                    <span className="truncate">{appointment.practice}</span>
                    <Badge variant="outline" className="ml-auto shrink-0 text-[10px]">
                      {STATUS_LABEL[appointment.status as AppointmentStatus] ?? appointment.status}
                    </Badge>
                  </span>
                </Link>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}

function Recurrence({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border px-3 py-2">
      <span className="text-2xl font-semibold tabular-nums">{formatNumber(value)}</span>
      <span className="text-muted-foreground block text-xs">{label}</span>
    </div>
  );
}
