"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CalendarOff, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import type { ScheduleBlockDto, SchedulePageDto } from "@odonto/be/contract";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { formatDateTime } from "@/lib/format";
import {
  createScheduleBlock,
  deleteScheduleBlock,
  updateScheduleBlock,
} from "@/server/actions/schedule";

const TODAS = "todas";

/** Un `datetime-local` quiere "2026-09-12T09:00", sin zona ni segundos. */
function paraInput(iso: string) {
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function ScheduleBlocksManager({ page }: { page: SchedulePageDto }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [editing, setEditing] = useState<ScheduleBlockDto | "nuevo" | null>(null);

  const vigentes = page.blocks.filter((block) => !block.isPast);
  const pasados = page.blocks.filter((block) => block.isPast);

  function remove(block: ScheduleBlockDto) {
    startTransition(async () => {
      const result = await deleteScheduleBlock(block.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Bloqueo sacado.");
      router.refresh();
    });
  }

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Bloqueos de agenda</CardTitle>
          <CardDescription>
            Vacaciones, feriados, congresos, el sillon en mantenimiento. La agenda avisa antes de
            agendar ahi.
          </CardDescription>
          <CardAction>
            <Button size="sm" onClick={() => setEditing("nuevo")}>
              <Plus /> Nuevo bloqueo
            </Button>
          </CardAction>
        </CardHeader>

        <CardContent className="grid gap-3">
          {page.blocks.length === 0 && (
            <p className="text-muted-foreground rounded-lg border border-dashed px-4 py-10 text-center text-sm">
              No hay bloqueos cargados.
            </p>
          )}

          {[...vigentes, ...pasados].map((block) => {
            const paso = block.isPast;
            return (
              <article key={block.id} className={`rounded-lg border p-4 ${paso ? "opacity-60" : ""}`}>
                <header className="flex flex-wrap items-center gap-2">
                  <CalendarOff className="text-muted-foreground size-4" />
                  <span className="font-medium">{block.reason}</span>
                  {paso && <Badge variant="secondary">Ya paso</Badge>}
                  {block.appointmentsInRange > 0 && (
                    <Badge variant="warning">
                      {block.appointmentsInRange}{" "}
                      {block.appointmentsInRange === 1 ? "turno adentro" : "turnos adentro"}
                    </Badge>
                  )}
                </header>

                <p className="text-muted-foreground mt-1 text-sm">
                  {formatDateTime(block.startsAt)} a {formatDateTime(block.endsAt)}
                </p>

                <p className="text-muted-foreground mt-1 text-xs">
                  {block.professionalName ?? "Todos los profesionales"} ·{" "}
                  {block.locationName ?? "Todas las sedes"}
                  {block.chairName ? ` · ${block.chairName}` : ""}
                </p>

                {block.notes && <p className="mt-2 text-sm">{block.notes}</p>}

                <div className="mt-3 flex flex-wrap gap-1">
                  <Button size="sm" variant="ghost" onClick={() => setEditing(block)}>
                    <Pencil /> Editar
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive"
                    disabled={isPending}
                    onClick={() => remove(block)}
                  >
                    <Trash2 /> Sacar
                  </Button>
                </div>
              </article>
            );
          })}
        </CardContent>
      </Card>

      <BlockDialog block={editing} page={page} onOpenChange={() => setEditing(null)} />
    </>
  );
}

function BlockDialog({
  block,
  page,
  onOpenChange,
}: {
  block: ScheduleBlockDto | "nuevo" | null;
  page: SchedulePageDto;
  onOpenChange: (open: boolean) => void;
}) {
  const isNew = block === "nuevo";

  return (
    <Dialog open={block !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{isNew ? "Nuevo bloqueo" : "Editar bloqueo"}</DialogTitle>
          <DialogDescription>
            Los turnos que ya estan agendados adentro del bloqueo no se tocan: te los contamos para
            que los reprogrames.
          </DialogDescription>
        </DialogHeader>

        {block !== null && (
          <BlockForm
            block={isNew ? null : block}
            page={page}
            onDone={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function BlockForm({
  block,
  page,
  onDone,
}: {
  block: ScheduleBlockDto | null;
  page: SchedulePageDto;
  onDone: () => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const hoy = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  const hoyTexto = `${hoy.getFullYear()}-${pad(hoy.getMonth() + 1)}-${pad(hoy.getDate())}`;

  const [reason, setReason] = useState(block?.reason ?? "");
  const [notes, setNotes] = useState(block?.notes ?? "");
  const [locationId, setLocationId] = useState(block?.locationId ?? TODAS);
  const [professionalId, setProfessionalId] = useState(block?.professionalId ?? TODAS);
  const [chairId, setChairId] = useState(block?.chairId ?? TODAS);
  const [todoElDia, setTodoElDia] = useState(!block);
  const [desde, setDesde] = useState(
    block ? paraInput(block.startsAt) : `${hoyTexto}T09:00`,
  );
  const [hasta, setHasta] = useState(block ? paraInput(block.endsAt) : `${hoyTexto}T20:00`);

  const sillones = page.chairs.filter(
    (chair) => locationId === TODAS || chair.locationId === locationId,
  );

  function submit() {
    startTransition(async () => {
      // "Todo el dia" toma las fechas y las estira de punta a punta.
      const inicio = todoElDia ? `${desde.slice(0, 10)}T00:00` : desde;
      const fin = todoElDia ? `${hasta.slice(0, 10)}T23:59` : hasta;

      const values = {
        reason: reason.trim(),
        notes: notes.trim() || undefined,
        locationId: locationId === TODAS ? null : locationId,
        professionalId: professionalId === TODAS ? null : professionalId,
        chairId: chairId === TODAS ? null : chairId,
        startsAt: new Date(inicio).toISOString(),
        endsAt: new Date(fin).toISOString(),
      };

      const result = block
        ? await updateScheduleBlock(block.id, values)
        : await createScheduleBlock(values);

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(block ? "Bloqueo guardado." : "Agenda bloqueada.");
      onDone();
      router.refresh();
    });
  }

  return (
    <>
      <div className="grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor="block-reason">Motivo</Label>
          <Input
            id="block-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Vacaciones, feriado, congreso..."
          />
        </div>

        <div className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2">
          <div className="grid gap-0.5">
            <Label htmlFor="block-all-day" className="font-normal">
              Dias completos
            </Label>
            <span className="text-muted-foreground text-xs">
              De 00:00 del primer dia a 23:59 del ultimo.
            </span>
          </div>
          <Switch id="block-all-day" checked={todoElDia} onCheckedChange={setTodoElDia} />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="block-from">Desde</Label>
            <Input
              id="block-from"
              type={todoElDia ? "date" : "datetime-local"}
              value={todoElDia ? desde.slice(0, 10) : desde}
              onChange={(e) =>
                setDesde(todoElDia ? `${e.target.value}T00:00` : e.target.value)
              }
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="block-to">Hasta</Label>
            <Input
              id="block-to"
              type={todoElDia ? "date" : "datetime-local"}
              value={todoElDia ? hasta.slice(0, 10) : hasta}
              onChange={(e) => setHasta(todoElDia ? `${e.target.value}T23:59` : e.target.value)}
            />
          </div>
        </div>

        <div className="grid gap-2">
          <Label htmlFor="block-professional">A quien afecta</Label>
          <Select value={professionalId} onValueChange={setProfessionalId}>
            <SelectTrigger id="block-professional" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={TODAS}>Todos los profesionales</SelectItem>
              {page.professionals.map((professional) => (
                <SelectItem key={professional.professionalId} value={professional.professionalId}>
                  {professional.professionalName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="block-location">Sede</Label>
            <Select
              value={locationId}
              onValueChange={(value) => {
                setLocationId(value);
                setChairId(TODAS);
              }}
            >
              <SelectTrigger id="block-location" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={TODAS}>Todas las sedes</SelectItem>
                {page.locations.map((location) => (
                  <SelectItem key={location.id} value={location.id}>
                    {location.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="block-chair">Sillon</Label>
            <Select value={chairId} onValueChange={setChairId}>
              <SelectTrigger id="block-chair" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={TODAS}>Todos los sillones</SelectItem>
                {sillones.map((chair) => (
                  <SelectItem key={chair.id} value={chair.id}>
                    {chair.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="grid gap-2">
          <Label htmlFor="block-notes">Nota</Label>
          <Textarea
            id="block-notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Opcional"
          />
        </div>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={isPending}>
          Cancelar
        </Button>
        <Button type="button" onClick={submit} disabled={isPending || reason.trim().length < 2}>
          {isPending && <Loader2 className="animate-spin" />}
          Guardar
        </Button>
      </DialogFooter>
    </>
  );
}
