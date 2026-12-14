"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Loader2, Pencil } from "lucide-react";
import {
  FINDING_LABEL,
  FINDING_STATE_LABEL,
  SURFACE_LABEL,
  findingStates,
  isPending as isPendingState,
  type FindingState,
  type ToothFindingDto,
} from "@odonto/be/contract";
import { EmptyState } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/format";
import { updateFinding } from "@/server/actions/odontogram";

/**
 * Registro cronologico de todo lo cargado sobre las piezas: lo que falta
 * hacer, lo que ya se hizo y cuando.
 */
export function FindingsHistory({
  patientId,
  findings,
  onEdit,
}: {
  patientId: string;
  findings: ToothFindingDto[];
  onEdit: (finding: ToothFindingDto) => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [filter, setFilter] = useState<FindingState | "todos" | "pendientes">("todos");
  const [busyId, setBusyId] = useState<string | null>(null);

  const visible = useMemo(() => {
    if (filter === "todos") return findings;
    if (filter === "pendientes") return findings.filter((f) => isPendingState(f.state));
    return findings.filter((f) => f.state === filter);
  }, [findings, filter]);

  function markDone(finding: ToothFindingDto) {
    setBusyId(finding.id);
    startTransition(async () => {
      const result = await updateFinding(patientId, finding.id, { state: "realizado" });
      setBusyId(null);

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(`Pieza ${finding.toothNumber}: marcada como realizada.`);
      router.refresh();
    });
  }

  const pendingCount = findings.filter((f) => isPendingState(f.state)).length;

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Select value={filter} onValueChange={(v) => setFilter(v as typeof filter)}>
          <SelectTrigger size="sm" className="w-52">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todo el historial</SelectItem>
            <SelectItem value="pendientes">Solo lo pendiente</SelectItem>
            {findingStates.map((state) => (
              <SelectItem key={state} value={state}>
                {FINDING_STATE_LABEL[state]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <span className="text-muted-foreground text-sm">
          {findings.length} registros · {pendingCount} pendientes
        </span>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          title="Sin registros"
          description="Hace clic sobre una cara del odontograma para cargar el primero."
        />
      ) : (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fecha</TableHead>
                <TableHead>Pieza</TableHead>
                <TableHead>Practica</TableHead>
                <TableHead>Caras</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead>Profesional</TableHead>
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((finding) => {
                const pending = isPendingState(finding.state);
                return (
                  <TableRow key={finding.id}>
                    <TableCell className="text-muted-foreground">{formatDate(finding.findingDate)}</TableCell>
                    <TableCell className="font-medium tabular-nums">{finding.toothNumber}</TableCell>
                    <TableCell>
                      <span className="font-medium">{FINDING_LABEL[finding.finding]}</span>
                      {finding.material && (
                        <span className="text-muted-foreground block text-xs">{finding.material}</span>
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs">
                      {finding.surfaces?.length
                        ? finding.surfaces.map((s) => SURFACE_LABEL[s]).join(", ")
                        : "-"}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          finding.state === "realizado"
                            ? "default"
                            : finding.state === "anulado"
                              ? "outline"
                              : "destructive"
                        }
                      >
                        {FINDING_STATE_LABEL[finding.state]}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs">
                      {finding.professionalName ?? "-"}
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        {pending && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => markDone(finding)}
                            disabled={isPending && busyId === finding.id}
                          >
                            {isPending && busyId === finding.id ? (
                              <Loader2 className="animate-spin" />
                            ) : (
                              <Check />
                            )}
                            Realizado
                          </Button>
                        )}
                        <Button size="icon-sm" variant="ghost" onClick={() => onEdit(finding)}>
                          <Pencil />
                          <span className="sr-only">Editar</span>
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
