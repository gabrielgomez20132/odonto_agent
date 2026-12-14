"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AlertTriangle,
  CalendarSync,
  Link2,
  Loader2,
  RefreshCw,
  RotateCcw,
  Unlink,
} from "lucide-react";
import {
  CALENDAR_ACTION_LABEL,
  CALENDAR_PROVIDER_LABEL,
  CALENDAR_SYNC_STATUS_LABEL,
  type CalendarAccountDto,
  type CalendarEventDto,
  type CalendarStatusDto,
  type ProfessionalDto,
} from "@odonto/be/contract";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime } from "@/lib/format";
import {
  connectCalendar,
  disconnectCalendar,
  resyncCalendar,
  retryCalendarFailed,
  syncCalendarNow,
  updateCalendarAccount,
} from "@/server/actions/calendar";

const STATUS_VARIANT = {
  pendiente: "warning",
  sincronizado: "success",
  fallido: "destructive",
  cancelado: "secondary",
} as const;

/**
 * Conexion de calendarios y estado de la cola.
 *
 * La sincronizacion va en un solo sentido: del consultorio al calendario
 * personal. Lo que el profesional escriba en Google no vuelve, y eso se dice
 * en pantalla para que nadie lo use como agenda de ida y vuelta.
 */
export function CalendarManager({
  status,
  queue,
  professionals,
}: {
  status: CalendarStatusDto;
  queue: CalendarEventDto[];
  professionals: ProfessionalDto[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const connected = new Map(status.accounts.map((account) => [account.professionalId, account]));
  const simulated = status.driver === "simulado";

  function run(action: () => Promise<{ ok: boolean; error?: string }>, success: string) {
    startTransition(async () => {
      const result = await action();
      if (!result.ok) {
        toast.error(result.error ?? "No pudimos completar la accion.");
        return;
      }
      toast.success(success);
      router.refresh();
    });
  }

  return (
    <div className="grid gap-6">
      {simulated && (
        <Alert variant="warning">
          <AlertTriangle />
          <AlertTitle>Modo simulado</AlertTitle>
          <AlertDescription>
            <p>
              El servidor no tiene credenciales de Google cargadas, asi que los turnos no salen a
              ningun calendario real: se registran en la cola para poder probar el circuito
              completo. Cargá <code>GOOGLE_CLIENT_ID</code>, <code>GOOGLE_CLIENT_SECRET</code> y{" "}
              <code>CALENDAR_DRIVER=google</code> para activarlo de verdad.
            </p>
          </AlertDescription>
        </Alert>
      )}

      {!status.canStoreTokens && !simulated && (
        <Alert variant="destructive">
          <AlertTriangle />
          <AlertTitle>Falta la clave de cifrado</AlertTitle>
          <AlertDescription>
            <p>
              Sin <code>ENCRYPTION_KEY</code> no guardamos los tokens de Google, porque quedarian
              en claro en la base. Generala con <code>openssl rand -base64 48</code>.
            </p>
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Calendarios conectados</CardTitle>
          <CardDescription>
            Los turnos de cada profesional se publican en su calendario. Es en un solo sentido: lo
            que cambie afuera no vuelve a la agenda del consultorio.
          </CardDescription>
          <CardAction>
            <Badge variant="outline">{CALENDAR_PROVIDER_LABEL[status.driver]}</Badge>
          </CardAction>
        </CardHeader>

        <CardContent className="grid gap-3">
          {professionals.map((professional) => {
            const account = connected.get(professional.id);
            return (
              <article key={professional.id} className="rounded-lg border p-4">
                <header className="flex flex-wrap items-center gap-2">
                  <span
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: professional.color }}
                    aria-hidden
                  />
                  <span className="font-medium">
                    {professional.lastName}, {professional.firstName}
                  </span>
                  {account ? (
                    <Badge variant={account.syncEnabled ? "success" : "secondary"}>
                      {account.syncEnabled ? "Sincronizando" : "En pausa"}
                    </Badge>
                  ) : (
                    <Badge variant="outline">Sin conectar</Badge>
                  )}
                  {account?.accountEmail && (
                    <span className="text-muted-foreground text-xs">{account.accountEmail}</span>
                  )}
                  {account && (
                    <span className="text-muted-foreground ml-auto text-xs">
                      {account.lastSyncAt
                        ? `Ultima sincronizacion ${formatDateTime(account.lastSyncAt)}`
                        : "Todavia no sincronizo"}
                    </span>
                  )}
                </header>

                {account ? (
                  <ConnectedAccount
                    account={account}
                    isPending={isPending}
                    onRun={run}
                  />
                ) : (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {status.googleConfigured ? (
                      <Button size="sm" asChild>
                        <a href={`/api/google/calendar?profesional=${professional.id}`}>
                          <Link2 /> Conectar Google Calendar
                        </a>
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        disabled={isPending}
                        onClick={() =>
                          run(
                            () =>
                              connectCalendar({
                                professionalId: professional.id,
                                provider: "simulado",
                                calendarId: "primary",
                                accountEmail: professional.licenseNumber
                                  ? `mat-${professional.licenseNumber}@simulado.local`
                                  : undefined,
                                includePatientName: false,
                              }),
                            "Calendario conectado en modo simulado.",
                          )
                        }
                      >
                        <Link2 /> Conectar en modo simulado
                      </Button>
                    )}
                    <span className="text-muted-foreground text-xs">
                      Se publican los turnos futuros; los pasados quedan como estan.
                    </span>
                  </div>
                )}
              </article>
            );
          })}

          {professionals.length === 0 && (
            <p className="text-muted-foreground rounded-lg border border-dashed px-4 py-10 text-center text-sm">
              No hay profesionales cargados.
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Cola de sincronizacion</CardTitle>
          <CardDescription>
            Cada turno que cambia entra acá y se publica en la proxima pasada. Lo que falla se
            reintenta con espera creciente.
          </CardDescription>
          <CardAction>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={isPending}
                onClick={() =>
                  startTransition(async () => {
                    const result = await retryCalendarFailed();
                    if (!result.ok) {
                      toast.error(result.error);
                      return;
                    }
                    toast.success(
                      result.data.queued === 0
                        ? "No habia nada fallido."
                        : `${result.data.queued} turnos vuelven a la cola.`,
                    );
                    router.refresh();
                  })
                }
              >
                <RotateCcw /> Reintentar fallidos
              </Button>
              <Button
                size="sm"
                disabled={isPending}
                onClick={() =>
                  startTransition(async () => {
                    const result = await syncCalendarNow();
                    if (!result.ok) {
                      toast.error(result.error);
                      return;
                    }
                    toast.success(
                      result.data.processed === 0
                        ? "No habia nada pendiente."
                        : `${result.data.ok} turnos sincronizados, ${result.data.failed} con error.`,
                    );
                    router.refresh();
                  })
                }
              >
                {isPending ? <Loader2 className="animate-spin" /> : <CalendarSync />}
                Sincronizar ahora
              </Button>
            </div>
          </CardAction>
        </CardHeader>

        <CardContent>
          {queue.length === 0 ? (
            <p className="text-muted-foreground rounded-lg border border-dashed px-4 py-10 text-center text-sm">
              La cola esta vacia.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table className="min-w-[48rem]">
                <TableHeader>
                  <TableRow>
                    <TableHead>Turno</TableHead>
                    <TableHead className="w-44">Profesional</TableHead>
                    <TableHead className="w-36">Accion</TableHead>
                    <TableHead className="w-32">Estado</TableHead>
                    <TableHead className="w-40">Ultimo movimiento</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {queue.map((event) => (
                    <TableRow key={event.id}>
                      <TableCell>
                        <div className="grid gap-0.5">
                          <span className="font-medium">
                            {event.patientName ?? "Turno borrado"}
                          </span>
                          {event.startsAt && (
                            <span className="text-muted-foreground text-xs">
                              {formatDateTime(event.startsAt)}
                            </span>
                          )}
                          {event.lastError && (
                            <span className="text-destructive text-xs">{event.lastError}</span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-muted-foreground">{event.professionalName}</TableCell>
                      <TableCell>{CALENDAR_ACTION_LABEL[event.action]}</TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1">
                          <Badge variant={STATUS_VARIANT[event.status]}>
                            {CALENDAR_SYNC_STATUS_LABEL[event.status]}
                          </Badge>
                          {event.attempts > 0 && (
                            <span className="text-muted-foreground text-xs">
                              {event.attempts} int.
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-muted-foreground text-xs">
                        {event.syncedAt
                          ? formatDateTime(event.syncedAt)
                          : event.nextAttemptAt
                            ? `Reintenta ${formatDateTime(event.nextAttemptAt)}`
                            : "En espera"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function ConnectedAccount({
  account,
  isPending,
  onRun,
}: {
  account: CalendarAccountDto;
  isPending: boolean;
  onRun: (action: () => Promise<{ ok: boolean; error?: string }>, success: string) => void;
}) {
  return (
    <>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
        <span className="text-muted-foreground">
          Calendario <code>{account.calendarId}</code>
        </span>
        <Badge variant="outline">{account.synced} sincronizados</Badge>
        {account.pending > 0 && <Badge variant="warning">{account.pending} en cola</Badge>}
        {account.failed > 0 && <Badge variant="destructive">{account.failed} fallidos</Badge>}
        {!account.isReady && <Badge variant="destructive">Sin credenciales</Badge>}
      </div>

      {account.lastError && (
        <p className="text-destructive mt-2 text-xs">Ultimo error: {account.lastError}</p>
      )}

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2">
          <div className="grid gap-0.5">
            <Label htmlFor={`sync-${account.id}`} className="font-normal">
              Sincronizar
            </Label>
            <span className="text-muted-foreground text-xs">
              En pausa, los turnos dejan de publicarse.
            </span>
          </div>
          <Switch
            id={`sync-${account.id}`}
            checked={account.syncEnabled}
            disabled={isPending}
            onCheckedChange={(value) =>
              onRun(
                () => updateCalendarAccount(account.id, { syncEnabled: value }),
                value ? "Sincronizacion activada." : "Sincronizacion en pausa.",
              )
            }
          />
        </div>

        <div className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2">
          <div className="grid gap-0.5">
            <Label htmlFor={`name-${account.id}`} className="font-normal">
              Mandar el nombre del paciente
            </Label>
            <span className="text-muted-foreground text-xs">
              Apagado va solo con iniciales: el nombre no sale del sistema.
            </span>
          </div>
          <Switch
            id={`name-${account.id}`}
            checked={account.includePatientName}
            disabled={isPending}
            onCheckedChange={(value) =>
              onRun(
                () => updateCalendarAccount(account.id, { includePatientName: value }),
                value
                  ? "Los turnos van a incluir el nombre del paciente."
                  : "Los turnos van a mostrar solo las iniciales.",
              )
            }
          />
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={isPending}
          onClick={() => onRun(() => resyncCalendar(account.id), "Agenda futura encolada.")}
        >
          <RefreshCw /> Reenviar agenda
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="text-destructive"
          disabled={isPending}
          onClick={() =>
            onRun(
              () => disconnectCalendar(account.id),
              "Calendario desconectado y turnos borrados de afuera.",
            )
          }
        >
          <Unlink /> Desconectar
        </Button>
      </div>
    </>
  );
}
