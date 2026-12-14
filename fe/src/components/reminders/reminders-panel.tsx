"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AlertTriangle,
  Ban,
  Loader2,
  MessageSquareText,
  Pencil,
  Plus,
  RotateCcw,
  Send,
  Trash2,
} from "lucide-react";
import {
  REMINDER_CHANNEL_LABEL,
  REMINDER_REPLY_LABEL,
  REMINDER_STATUS_LABEL,
  type ReminderDto,
  type ReminderStatusDto,
  type ReminderTemplateDto,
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime, formatDuration } from "@/lib/format";
import {
  cancelReminder,
  deleteReminderTemplate,
  retryReminder,
  sendRemindersNow,
} from "@/server/actions/reminders";
import { TemplateDialog } from "./template-dialog";
import { TestDialog } from "./test-dialog";

const STATUS_VARIANT = {
  pendiente: "warning",
  enviado: "default",
  entregado: "success",
  leido: "success",
  respondido: "success",
  fallido: "destructive",
  cancelado: "outline",
} as const;

/**
 * Recordatorios: plantillas, estado del envio y la cola.
 *
 * Los mensajes se encolan solos al agendar y los manda un worker; lo que se ve
 * acá es qué salió, qué falta y qué contestó el paciente.
 */
export function RemindersPanel({
  status,
  templates,
  queue,
}: {
  status: ReminderStatusDto;
  templates: ReminderTemplateDto[];
  queue: ReminderDto[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [editing, setEditing] = useState<ReminderTemplateDto | "nueva" | null>(null);
  const [testing, setTesting] = useState(false);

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
              El servidor no tiene credenciales de WhatsApp cargadas, asi que los mensajes no salen:
              se registran en el log y en la cola para poder probar el circuito completo. Cargá{" "}
              <code>WHATSAPP_PHONE_NUMBER_ID</code>, <code>WHATSAPP_TOKEN</code> y{" "}
              <code>REMINDERS_DRIVER=whatsapp</code> para activarlo de verdad.
            </p>
          </AlertDescription>
        </Alert>
      )}

      {!simulated && !status.webhookSecured && (
        <Alert variant="destructive">
          <AlertTriangle />
          <AlertTitle>El webhook esta sin proteger</AlertTitle>
          <AlertDescription>
            <p>
              Sin <code>WHATSAPP_APP_SECRET</code> no podemos validar la firma de Meta, asi que el
              webhook rechaza todo: no vas a recibir ni los estados de entrega ni las respuestas de
              los pacientes.
            </p>
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-4">
        <Stat label="En cola" value={status.pending} />
        <Stat label="Enviados" value={status.sent} />
        <Stat label="Fallidos" value={status.failed} tone={status.failed > 0 ? "bad" : undefined} />
        <Stat
          label="Sin celular"
          value={status.withoutPhone}
          hint="Pacientes con turno futuro a los que no les llega nada."
          tone={status.withoutPhone > 0 ? "warn" : undefined}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Plantillas</CardTitle>
          <CardDescription>
            Cada plantilla activa encola un mensaje por turno. El texto se arma con los datos del
            turno al momento de agendarlo.
          </CardDescription>
          <CardAction>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => setTesting(true)}>
                <MessageSquareText /> Probar envio
              </Button>
              <Button size="sm" onClick={() => setEditing("nueva")}>
                <Plus /> Nueva
              </Button>
            </div>
          </CardAction>
        </CardHeader>

        <CardContent className="grid gap-3">
          {templates.length === 0 && (
            <p className="text-muted-foreground rounded-lg border border-dashed px-4 py-10 text-center text-sm">
              Todavia no hay plantillas: sin ellas no se encola ningun recordatorio.
            </p>
          )}

          {templates.map((template) => (
            <article key={template.id} className="rounded-lg border p-4">
              <header className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{template.name}</span>
                <Badge variant="secondary">{REMINDER_CHANNEL_LABEL[template.channel]}</Badge>
                <Badge variant="outline">{formatDuration(template.offsetMinutes)} antes</Badge>
                {template.allowsReply && <Badge variant="outline">Acepta respuesta</Badge>}
                {!template.isActive && <Badge variant="secondary">Inactiva</Badge>}
                <span className="text-muted-foreground ml-auto text-xs">
                  {template.usageCount === 0 ? "Sin usar" : `${template.usageCount} encolados`}
                </span>
              </header>

              <p className="text-muted-foreground mt-2 text-sm">{template.body}</p>

              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                {template.providerTemplate ? (
                  <Badge variant="outline" className="font-mono text-[10px]">
                    {template.providerTemplate} · {template.providerLanguage}
                  </Badge>
                ) : (
                  <span className="text-warning-foreground">
                    Sin plantilla aprobada en WhatsApp: fuera de las 24 h el mensaje no sale.
                  </span>
                )}
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => setEditing(template)}>
                  <Pencil /> Editar
                </Button>
                {template.usageCount === 0 && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive"
                    disabled={isPending}
                    onClick={() => run(() => deleteReminderTemplate(template.id), "Plantilla borrada.")}
                  >
                    <Trash2 /> Borrar
                  </Button>
                )}
              </div>
            </article>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Cola de envio</CardTitle>
          <CardDescription>
            Se encolan solos al agendar y salen a la hora que corresponde. Lo que falla se reintenta
            con espera creciente.
          </CardDescription>
          <CardAction>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={isPending}
                onClick={() =>
                  startTransition(async () => {
                    const result = await retryReminder();
                    if (!result.ok) {
                      toast.error(result.error);
                      return;
                    }
                    toast.success(
                      result.data.queued === 0
                        ? "No habia nada fallido."
                        : `${result.data.queued} recordatorios vuelven a la cola.`,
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
                    const result = await sendRemindersNow();
                    if (!result.ok) {
                      toast.error(result.error);
                      return;
                    }
                    toast.success(
                      result.data.processed === 0
                        ? "No habia nada vencido para enviar."
                        : `${result.data.sent} enviados, ${result.data.failed} con error.`,
                    );
                    router.refresh();
                  })
                }
              >
                {isPending ? <Loader2 className="animate-spin" /> : <Send />}
                Enviar ahora
              </Button>
            </div>
          </CardAction>
        </CardHeader>

        <CardContent>
          {queue.length === 0 ? (
            <p className="text-muted-foreground rounded-lg border border-dashed px-4 py-10 text-center text-sm">
              La cola esta vacia. Se llena sola al agendar turnos futuros con pacientes que tengan
              celular cargado.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table className="min-w-[52rem]">
                <TableHeader>
                  <TableRow>
                    <TableHead>Paciente</TableHead>
                    <TableHead className="w-40">Destino</TableHead>
                    <TableHead className="w-40">Sale</TableHead>
                    <TableHead className="w-36">Estado</TableHead>
                    <TableHead className="w-28" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {queue.map((reminder) => (
                    <TableRow key={reminder.id}>
                      <TableCell>
                        <div className="grid gap-0.5">
                          <span className="font-medium">{reminder.patientName}</span>
                          <span className="text-muted-foreground text-xs">
                            {reminder.templateName ?? "Sin plantilla"}
                            {reminder.appointmentAt
                              ? ` · turno ${formatDateTime(reminder.appointmentAt)}`
                              : ""}
                          </span>
                          {reminder.lastError && (
                            <span className="text-destructive text-xs">{reminder.lastError}</span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-muted-foreground text-xs">
                        {reminder.destination}
                      </TableCell>
                      <TableCell className="text-muted-foreground text-xs">
                        {formatDateTime(reminder.scheduledFor)}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1">
                          <Badge variant={STATUS_VARIANT[reminder.status]}>
                            {REMINDER_STATUS_LABEL[reminder.status]}
                          </Badge>
                          {reminder.reply && (
                            <span className="text-muted-foreground text-xs">
                              {REMINDER_REPLY_LABEL[reminder.reply]}
                            </span>
                          )}
                          {reminder.attempts > 0 && !reminder.reply && (
                            <span className="text-muted-foreground text-xs">
                              {reminder.attempts} int.
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-1">
                          {reminder.status === "pendiente" && (
                            <Button
                              size="icon"
                              variant="ghost"
                              aria-label={`Dar de baja el recordatorio de ${reminder.patientName}`}
                              disabled={isPending}
                              onClick={() =>
                                run(() => cancelReminder(reminder.id), "Recordatorio dado de baja.")
                              }
                            >
                              <Ban />
                            </Button>
                          )}
                          {(reminder.status === "fallido" || reminder.status === "cancelado") && (
                            <Button
                              size="icon"
                              variant="ghost"
                              aria-label={`Reencolar el recordatorio de ${reminder.patientName}`}
                              disabled={isPending}
                              onClick={() =>
                                run(() => retryReminder(reminder.id), "Vuelve a la cola.")
                              }
                            >
                              <RotateCcw />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <TemplateDialog template={editing} onOpenChange={() => setEditing(null)} />
      <TestDialog templates={templates} open={testing} onOpenChange={setTesting} />
    </div>
  );
}

function Stat({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: number;
  hint?: string;
  tone?: "warn" | "bad";
}) {
  return (
    <div className="bg-card rounded-xl border p-4">
      <span className="text-muted-foreground text-xs">{label}</span>
      <p
        className={
          tone === "bad"
            ? "text-destructive text-2xl font-semibold tabular-nums"
            : tone === "warn"
              ? "text-warning-foreground text-2xl font-semibold tabular-nums"
              : "text-2xl font-semibold tabular-nums"
        }
      >
        {value}
      </p>
      {hint && <span className="text-muted-foreground text-xs">{hint}</span>}
    </div>
  );
}
