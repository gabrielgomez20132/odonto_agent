"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, FileText, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import {
  ITEM_STATUS_LABEL,
  PLAN_STATUS_LABEL,
  planStatuses,
  type PlanStatus,
  type TreatmentPlanDto,
  type TreatmentPlanSummaryDto,
} from "@odonto/be/contract";
import { EmptyState } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCurrency, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { createPlan, deletePlan, deletePlanItem, updatePlan, updatePlanItem } from "@/server/actions/treatments";
import { ItemDialog, type ItemDialogState, type PracticeOption } from "./item-dialog";

/**
 * Presupuesto del paciente: los planes, sus practicas y el paso de
 * "planificada" a "realizada", que es lo que genera el cargo en la cuenta.
 */
export function TreatmentsPanel({
  patientId,
  plans,
  selectedPlan,
  practices,
}: {
  patientId: string;
  plans: TreatmentPlanSummaryDto[];
  selectedPlan: TreatmentPlanDto | null;
  practices: PracticeOption[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [dialog, setDialog] = useState<ItemDialogState>({ mode: "closed" });
  const [busy, setBusy] = useState<string | null>(null);

  function newPlan() {
    startTransition(async () => {
      const result = await createPlan(patientId, { name: "Plan de tratamiento" });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Plan creado.");
      router.push(`/pacientes/${patientId}?tab=tratamientos&plan=${result.data.id}`);
      router.refresh();
    });
  }

  function changeStatus(planId: string, status: PlanStatus) {
    startTransition(async () => {
      const result = await updatePlan(patientId, planId, { status });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`Plan marcado como ${PLAN_STATUS_LABEL[status].toLowerCase()}.`);
      router.refresh();
    });
  }

  function markDone(itemId: string) {
    setBusy(itemId);
    startTransition(async () => {
      const result = await updatePlanItem(patientId, itemId, { status: "realizado" });
      setBusy(null);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Practica realizada. Se cargo a la cuenta del paciente.");
      router.refresh();
    });
  }

  function removeItem(itemId: string) {
    setBusy(itemId);
    startTransition(async () => {
      const result = await deletePlanItem(patientId, itemId);
      setBusy(null);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Practica borrada.");
      router.refresh();
    });
  }

  function removePlan(planId: string) {
    startTransition(async () => {
      const result = await deletePlan(patientId, planId);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Plan borrado.");
      router.push(`/pacientes/${patientId}?tab=tratamientos`);
      router.refresh();
    });
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {plans.map((plan) => (
            <a
              key={plan.id}
              href={`/pacientes/${patientId}?tab=tratamientos&plan=${plan.id}`}
              className={cn(
                "hover:bg-accent grid gap-0.5 rounded-lg border px-3 py-2 text-sm transition-colors",
                selectedPlan?.id === plan.id && "border-primary bg-primary/5",
              )}
            >
              <span className="flex items-center gap-2 font-medium">
                {plan.name}
                <Badge variant={plan.status === "completado" ? "success" : "secondary"}>
                  {PLAN_STATUS_LABEL[plan.status]}
                </Badge>
              </span>
              <span className="text-muted-foreground text-xs">
                {plan.doneCount}/{plan.itemsCount} practicas · {formatCurrency(plan.patientAmount)}
              </span>
            </a>
          ))}
        </div>

        <Button size="sm" onClick={newPlan} disabled={isPending}>
          {isPending ? <Loader2 className="animate-spin" /> : <Plus />}
          Nuevo plan
        </Button>
      </div>

      {!selectedPlan ? (
        <EmptyState
          icon={FileText}
          title="Todavia no hay presupuestos"
          description="Un plan agrupa las practicas que se le van a hacer al paciente, con su precio y su cobertura. Al marcarlas como realizadas se cargan a su cuenta."
          action={
            <Button size="sm" onClick={newPlan} disabled={isPending}>
              <Plus /> Crear el primero
            </Button>
          }
        />
      ) : (
        <Card className="py-0">
          <CardHeader className="flex flex-wrap items-start justify-between gap-3 pt-6">
            <div className="grid gap-1">
              <CardTitle className="text-base">{selectedPlan.name}</CardTitle>
              <CardDescription>
                {selectedPlan.professionalName ?? "Sin profesional"}
                {selectedPlan.insurancePlanName && ` · ${selectedPlan.insurancePlanName}`}
                {selectedPlan.acceptedAt && ` · aceptado el ${formatDate(selectedPlan.acceptedAt)}`}
              </CardDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={selectedPlan.status}
                onValueChange={(value) => changeStatus(selectedPlan.id, value as PlanStatus)}
              >
                <SelectTrigger size="sm" className="w-48">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {planStatuses.map((status) => (
                    <SelectItem key={status} value={status}>
                      {PLAN_STATUS_LABEL[status]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Button size="sm" onClick={() => setDialog({ mode: "create", planId: selectedPlan.id })}>
                <Plus /> Agregar practica
              </Button>

              {selectedPlan.doneCount === 0 && (
                <Button
                  size="icon-sm"
                  variant="ghost"
                  className="text-destructive"
                  onClick={() => removePlan(selectedPlan.id)}
                  disabled={isPending}
                >
                  <Trash2 />
                  <span className="sr-only">Borrar plan</span>
                </Button>
              )}
            </div>
          </CardHeader>

          <CardContent className="px-0 pb-0">
            {selectedPlan.items.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="El plan esta vacio"
                  description="Agrega las practicas del nomenclador que se le van a hacer al paciente."
                />
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Practica</TableHead>
                    <TableHead>Pieza</TableHead>
                    <TableHead className="text-right">Precio</TableHead>
                    <TableHead className="text-right">Cubre O.S.</TableHead>
                    <TableHead className="text-right">Paga paciente</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead className="text-right">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {selectedPlan.items.map((item) => (
                    <TableRow key={item.id} className={cn(item.status === "cancelado" && "opacity-50")}>
                      <TableCell>
                        <span className="font-medium">{item.practiceName}</span>
                        <span className="text-muted-foreground block text-xs">
                          {item.practiceCode}
                          {item.quantity > 1 && ` · x${item.quantity}`}
                        </span>
                      </TableCell>
                      <TableCell className="tabular-nums">{item.toothNumber ?? "-"}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatCurrency(item.unitPrice * item.quantity)}
                      </TableCell>
                      <TableCell className="text-muted-foreground text-right tabular-nums">
                        {formatCurrency(item.coveredAmount)}
                      </TableCell>
                      <TableCell className="text-right font-medium tabular-nums">
                        {formatCurrency(item.patientAmount)}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            item.status === "realizado"
                              ? "success"
                              : item.status === "cancelado"
                                ? "outline"
                                : "secondary"
                          }
                        >
                          {ITEM_STATUS_LABEL[item.status]}
                        </Badge>
                        {item.performedAt && (
                          <span className="text-muted-foreground block text-xs">
                            {formatDate(item.performedAt)}
                          </span>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-1">
                          {item.status !== "realizado" && item.status !== "cancelado" && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => markDone(item.id)}
                              disabled={isPending && busy === item.id}
                            >
                              {isPending && busy === item.id ? (
                                <Loader2 className="animate-spin" />
                              ) : (
                                <Check />
                              )}
                              Realizada
                            </Button>
                          )}
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            onClick={() => setDialog({ mode: "edit", item })}
                          >
                            <Pencil />
                            <span className="sr-only">Editar</span>
                          </Button>
                          {item.status !== "realizado" && (
                            <Button
                              size="icon-sm"
                              variant="ghost"
                              className="text-destructive"
                              onClick={() => removeItem(item.id)}
                              disabled={isPending && busy === item.id}
                            >
                              <Trash2 />
                              <span className="sr-only">Borrar</span>
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}

            <div className="grid gap-2 border-t px-6 py-4 sm:grid-cols-4">
              <Total label="Total del plan" value={selectedPlan.totalAmount} />
              <Total label="Cubre la obra social" value={selectedPlan.coveredAmount} muted />
              <Total label="A cargo del paciente" value={selectedPlan.patientAmount} strong />
              <Total label="Ya realizado" value={selectedPlan.doneAmount} />
            </div>
          </CardContent>
        </Card>
      )}

      <ItemDialog
        patientId={patientId}
        state={dialog}
        practices={practices}
        insurancePlanId={selectedPlan?.insurancePlanId}
        onOpenChange={(open) => !open && setDialog({ mode: "closed" })}
      />
    </div>
  );
}

function Total({
  label,
  value,
  muted,
  strong,
}: {
  label: string;
  value: number;
  muted?: boolean;
  strong?: boolean;
}) {
  return (
    <div className="grid gap-0.5">
      <span className="text-muted-foreground text-xs">{label}</span>
      <span
        className={cn(
          "text-lg font-semibold tabular-nums",
          muted && "text-muted-foreground",
          strong && "text-primary",
        )}
      >
        {formatCurrency(value)}
      </span>
    </div>
  );
}
