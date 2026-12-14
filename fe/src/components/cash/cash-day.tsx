"use client";

import { useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Lock, LockOpen, Printer } from "lucide-react";
import { PAYMENT_METHOD_LABEL, type CashClosureDto, type CashDayDto } from "@odonto/be/contract";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { formatCurrency, formatDate, formatTime } from "@/lib/format";
import { closeCash, reopenCash } from "@/server/actions/cash";

const TODAS = "todas";

export function CashDay({ day, canReopen }: { day: CashDayDto; canReopen: boolean }) {
  const router = useRouter();
  const params = useSearchParams();

  function navegar(patch: Record<string, string | null>) {
    const next = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries(patch)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    router.push(`/caja?${next.toString()}`);
  }

  return (
    <div className="grid gap-6">
      <Card className="print:hidden">
        <CardContent className="flex flex-wrap items-end gap-4">
          <div className="grid gap-2">
            <Label htmlFor="caja-fecha">Dia</Label>
            <Input
              id="caja-fecha"
              type="date"
              className="w-44"
              value={day.date}
              onChange={(e) => navegar({ date: e.target.value })}
            />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="caja-sede">Sede</Label>
            <Select
              value={day.locationId ?? TODAS}
              onValueChange={(value) => navegar({ locationId: value === TODAS ? null : value })}
            >
              <SelectTrigger id="caja-sede" className="w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={TODAS}>Todas las sedes</SelectItem>
                {day.locations.map((location) => (
                  <SelectItem key={location.id} value={location.id}>
                    {location.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Button variant="outline" className="ml-auto" onClick={() => window.print()}>
            <Printer /> Imprimir
          </Button>
        </CardContent>
      </Card>

      <div className="hidden print:block">
        <h2 className="text-lg font-semibold">
          Caja del {formatDate(day.date)} · {day.locationName ?? "Todas las sedes"}
        </h2>
      </div>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Total label="Cobrado" value={day.collected} hint={`${day.movements.length} movimientos`} />
        <Total label="Devoluciones" value={-day.refunded} hint="Lo que volvio al paciente" />
        <Total
          label="Neto del dia"
          value={day.net}
          hint={`${day.appointmentsDone} turnos atendidos`}
          strong
        />
        <Total label="Efectivo" value={day.cash} hint="Es lo que se cuenta en el cajon" />
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_22rem]">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Movimientos</CardTitle>
            <CardDescription>
              En orden de carga. Cada uno dice quien lo registro, que es lo primero que se pregunta
              cuando la caja no cierra.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {day.movements.length === 0 ? (
              <p className="text-muted-foreground rounded-lg border border-dashed px-4 py-10 text-center text-sm">
                No hubo movimientos ese dia.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <Table className="min-w-[46rem]">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-16">Hora</TableHead>
                      <TableHead>Paciente</TableHead>
                      <TableHead>Medio</TableHead>
                      <TableHead>Sede</TableHead>
                      <TableHead>Cargo</TableHead>
                      <TableHead className="text-right">Importe</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {day.movements.map((movement) => (
                      <TableRow key={movement.id}>
                        <TableCell className="tabular-nums">
                          {formatTime(movement.createdAt)}
                        </TableCell>
                        <TableCell>
                          <Link href={`/pacientes/${movement.patientId}`} className="hover:underline">
                            {movement.patientName}
                          </Link>
                          {movement.reference && (
                            <span className="text-muted-foreground block text-xs">
                              {movement.reference}
                            </span>
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline">{PAYMENT_METHOD_LABEL[movement.method]}</Badge>
                        </TableCell>
                        <TableCell className="text-muted-foreground text-sm">
                          {movement.locationName ?? "Sin sede"}
                        </TableCell>
                        <TableCell className="text-muted-foreground text-sm">
                          {movement.createdByName ?? "-"}
                        </TableCell>
                        <TableCell
                          className={`text-right font-medium tabular-nums ${
                            movement.isRefund ? "text-destructive" : ""
                          }`}
                        >
                          {movement.isRefund ? "-" : ""}
                          {formatCurrency(movement.amount)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        <div className="grid content-start gap-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Por medio de pago</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-2">
              {day.byMethod.length === 0 && (
                <p className="text-muted-foreground text-sm">Sin cobros ese dia.</p>
              )}
              {day.byMethod.map((entry) => (
                <div
                  key={entry.method}
                  className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2"
                >
                  <span className="text-sm">{PAYMENT_METHOD_LABEL[entry.method]}</span>
                  <span className="flex items-center gap-2">
                    <span className="text-muted-foreground text-xs">{entry.count}</span>
                    <span className="font-medium tabular-nums">{formatCurrency(entry.amount)}</span>
                  </span>
                </div>
              ))}
            </CardContent>
          </Card>

          <ClosureCard day={day} canReopen={canReopen} />

          {day.recentClosures.length > 0 && (
            <Card className="print:hidden">
              <CardHeader>
                <CardTitle className="text-base">Ultimos cierres</CardTitle>
                <CardDescription>Diferencia entre lo contado y lo esperado.</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-2">
                {day.recentClosures.map((closure) => (
                  <div
                    key={closure.id}
                    className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm"
                  >
                    <span>{formatDate(closure.closedOn)}</span>
                    <span className="text-muted-foreground min-w-0 flex-1 truncate text-xs">
                      {closure.locationName}
                    </span>
                    <Diferencia value={closure.difference} />
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

function Total({
  label,
  value,
  hint,
  strong,
}: {
  label: string;
  value: number;
  hint: string;
  strong?: boolean;
}) {
  return (
    <Card>
      <CardContent className="grid gap-1">
        <span className="text-muted-foreground text-xs">{label}</span>
        <span
          className={`tabular-nums ${strong ? "text-2xl font-semibold" : "text-xl font-medium"}`}
        >
          {formatCurrency(value)}
        </span>
        <span className="text-muted-foreground text-xs">{hint}</span>
      </CardContent>
    </Card>
  );
}

function Diferencia({ value }: { value: number }) {
  if (value === 0) return <Badge variant="outline">Cuadra</Badge>;

  return (
    <Badge variant={value > 0 ? "secondary" : "destructive"}>
      {value > 0 ? "Sobra " : "Falta "}
      {formatCurrency(Math.abs(value))}
    </Badge>
  );
}

function ClosureCard({ day, canReopen }: { day: CashDayDto; canReopen: boolean }) {
  if (!day.locationId) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Cierre de caja</CardTitle>
          <CardDescription>
            La caja se cierra por sede: elegi una arriba para poder cerrarla.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return day.closure ? (
    <ClosedCard closure={day.closure} canReopen={canReopen} />
  ) : (
    <CloseForm day={day} />
  );
}

function ClosedCard({ closure, canReopen }: { closure: CashClosureDto; canReopen: boolean }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function reabrir() {
    startTransition(async () => {
      const result = await reopenCash(closure.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Caja reabierta.");
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Lock className="size-4" /> Caja cerrada
        </CardTitle>
        <CardDescription>
          La cerro {closure.closedByName ?? "alguien"} el {formatDate(closure.closedAt)} a las{" "}
          {formatTime(closure.closedAt)}.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-2 text-sm">
        <div className="flex justify-between gap-2">
          <span className="text-muted-foreground">Esperado en efectivo</span>
          <span className="tabular-nums">{formatCurrency(closure.expectedCash)}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-muted-foreground">Contado</span>
          <span className="tabular-nums">{formatCurrency(closure.countedCash)}</span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-muted-foreground">Diferencia</span>
          <Diferencia value={closure.difference} />
        </div>
        {closure.notes && <p className="text-muted-foreground mt-1">{closure.notes}</p>}

        {canReopen && (
          <Button
            variant="outline"
            size="sm"
            className="mt-2 w-fit print:hidden"
            onClick={reabrir}
            disabled={isPending}
          >
            <LockOpen /> Reabrir
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

function CloseForm({ day }: { day: CashDayDto }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [counted, setCounted] = useState("");
  const [notes, setNotes] = useState("");

  const contado = Number(counted.replace(",", "."));
  const diferencia = Number.isNaN(contado) ? 0 : Number((contado - day.cash).toFixed(2));

  function submit() {
    startTransition(async () => {
      const result = await closeCash({
        locationId: day.locationId,
        date: day.date,
        countedCash: contado,
        notes: notes.trim() || undefined,
      });

      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Caja cerrada.");
      router.refresh();
    });
  }

  return (
    <Card className="print:hidden">
      <CardHeader>
        <CardTitle className="text-base">Cerrar la caja</CardTitle>
        <CardDescription>
          Conta el efectivo del cajon y anotalo. Si no coincide con lo esperado, queda registrada la
          diferencia.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <div className="flex justify-between gap-2 text-sm">
          <span className="text-muted-foreground">Esperado en efectivo</span>
          <span className="font-medium tabular-nums">{formatCurrency(day.cash)}</span>
        </div>

        <div className="grid gap-2">
          <Label htmlFor="caja-contado">Efectivo contado</Label>
          <Input
            id="caja-contado"
            inputMode="decimal"
            placeholder="0"
            value={counted}
            onChange={(e) => setCounted(e.target.value.replace(/[^\d.,]/g, ""))}
          />
        </div>

        {counted !== "" && !Number.isNaN(contado) && (
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="text-muted-foreground">Diferencia</span>
            <Diferencia value={diferencia} />
          </div>
        )}

        <div className="grid gap-2">
          <Label htmlFor="caja-notas">Nota</Label>
          <Textarea
            id="caja-notas"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Opcional: por que no cuadra, quien retiro, etc."
          />
        </div>

        <Button onClick={submit} disabled={isPending || counted === "" || Number.isNaN(contado)}>
          <Lock /> Cerrar caja del dia
        </Button>
      </CardContent>
    </Card>
  );
}
