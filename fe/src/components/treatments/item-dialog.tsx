"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import {
  SURFACE_LABEL,
  toothSurfaces,
  type PlanItemDto,
  type ToothSurface,
} from "@odonto/be/contract";
import { Button } from "@/components/ui/button";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import { addPlanItem, suggestPrice, updatePlanItem } from "@/server/actions/treatments";

export type PracticeOption = {
  id: string;
  name: string;
  code: string;
  category: string;
  requiresTooth: boolean;
  requiresSurfaces: boolean;
  basePrice: string;
};

export type ItemDialogState =
  | { mode: "closed" }
  | { mode: "create"; planId: string }
  | { mode: "edit"; item: PlanItemDto };

export function ItemDialog({
  patientId,
  state,
  practices,
  insurancePlanId,
  onOpenChange,
}: {
  patientId: string;
  state: ItemDialogState;
  practices: PracticeOption[];
  insurancePlanId?: string | null;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={state.mode !== "closed"} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{state.mode === "edit" ? "Editar practica" : "Agregar practica"}</DialogTitle>
          <DialogDescription>
            El precio se propone segun la cobertura del paciente; podes cambiarlo.
          </DialogDescription>
        </DialogHeader>

        {state.mode !== "closed" && (
          <ItemForm
            key={state.mode === "edit" ? state.item.id : `new-${state.planId}`}
            patientId={patientId}
            state={state}
            practices={practices}
            insurancePlanId={insurancePlanId}
            onDone={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ItemForm({
  patientId,
  state,
  practices,
  insurancePlanId,
  onDone,
}: {
  patientId: string;
  state: Exclude<ItemDialogState, { mode: "closed" }>;
  practices: PracticeOption[];
  insurancePlanId?: string | null;
  onDone: () => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const existing = state.mode === "edit" ? state.item : null;

  const [practiceId, setPracticeId] = useState(existing?.practiceId ?? practices[0]?.id ?? "");
  const [toothNumber, setToothNumber] = useState(existing?.toothNumber?.toString() ?? "");
  const [surfaces, setSurfaces] = useState<ToothSurface[]>(
    (existing?.surfaces as ToothSurface[] | null) ?? [],
  );
  const [quantity, setQuantity] = useState(String(existing?.quantity ?? 1));
  const [unitPrice, setUnitPrice] = useState(String(existing?.unitPrice ?? 0));
  const [coveredAmount, setCoveredAmount] = useState(String(existing?.coveredAmount ?? 0));
  const [patientAmount, setPatientAmount] = useState(String(existing?.patientAmount ?? 0));
  const [notes, setNotes] = useState(existing?.notes ?? "");
  const [source, setSource] = useState<string | null>(null);

  const practice = practices.find((p) => p.id === practiceId);

  // Al elegir una practica nueva se pide el precio sugerido. En edicion no se
  // toca: el precio que quedo pactado con el paciente manda.
  useEffect(() => {
    if (existing || !practiceId) return;

    let cancelled = false;
    suggestPrice(patientId, practiceId, insurancePlanId ?? undefined).then((suggestion) => {
      if (cancelled || !suggestion) return;
      setUnitPrice(String(suggestion.unitPrice));
      setCoveredAmount(String(suggestion.coveredAmount));
      setPatientAmount(String(suggestion.patientAmount));
      setSource(suggestion.source);
    });

    return () => {
      cancelled = true;
    };
  }, [practiceId, patientId, insurancePlanId, existing]);

  const qty = Number(quantity) || 1;
  const lineTotal = (Number(unitPrice) || 0) * qty;

  function toggleSurface(surface: ToothSurface) {
    setSurfaces((current) =>
      current.includes(surface) ? current.filter((s) => s !== surface) : [...current, surface],
    );
  }

  function submit() {
    const payload = {
      practiceId,
      toothNumber: toothNumber ? Number(toothNumber) : null,
      surfaces: surfaces.length ? surfaces : undefined,
      quantity: qty,
      unitPrice: Number(unitPrice) || 0,
      coveredAmount: Number(coveredAmount) || 0,
      patientAmount: Number(patientAmount) || 0,
      notes: notes.trim() || undefined,
    };

    startTransition(async () => {
      const result = existing
        ? await updatePlanItem(patientId, existing.id, payload)
        : await addPlanItem(patientId, state.mode === "create" ? state.planId : "", payload);

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(existing ? "Practica actualizada." : "Practica agregada al plan.");
      onDone();
      router.refresh();
    });
  }

  return (
    <>
      <div className="grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor="practice">Practica</Label>
          <Select value={practiceId} onValueChange={setPracticeId}>
            <SelectTrigger id="practice">
              <SelectValue placeholder="Elegi una practica" />
            </SelectTrigger>
            <SelectContent>
              {practices.map((option) => (
                <SelectItem key={option.id} value={option.id}>
                  {option.code} · {option.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {source && (
            <p className="text-muted-foreground text-xs">
              {source === "plan"
                ? "Precio pactado con la obra social del paciente."
                : "Precio de lista del nomenclador."}
            </p>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="grid gap-2">
            <Label htmlFor="tooth">
              Pieza {practice?.requiresTooth && <span className="text-destructive">*</span>}
            </Label>
            <Input
              id="tooth"
              inputMode="numeric"
              value={toothNumber}
              onChange={(e) => setToothNumber(e.target.value.replace(/\D/g, "").slice(0, 2))}
              placeholder="16"
            />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="quantity">Cantidad</Label>
            <Input
              id="quantity"
              inputMode="numeric"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value.replace(/\D/g, ""))}
            />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="unit">Precio unitario</Label>
            <Input
              id="unit"
              inputMode="decimal"
              value={unitPrice}
              onChange={(e) => setUnitPrice(e.target.value.replace(/[^\d.]/g, ""))}
            />
          </div>
        </div>

        {practice?.requiresSurfaces && (
          <div className="grid gap-2">
            <Label>Caras</Label>
            <div className="flex flex-wrap gap-1.5">
              {toothSurfaces.map((surface) => {
                const active = surfaces.includes(surface);
                return (
                  <button
                    key={surface}
                    type="button"
                    onClick={() => toggleSurface(surface)}
                    aria-pressed={active}
                    className={cn(
                      "rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
                      active
                        ? "border-primary bg-primary text-primary-foreground"
                        : "hover:bg-accent hover:text-accent-foreground",
                    )}
                  >
                    {SURFACE_LABEL[surface]}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="covered">Cubre la obra social</Label>
            <Input
              id="covered"
              inputMode="decimal"
              value={coveredAmount}
              onChange={(e) => setCoveredAmount(e.target.value.replace(/[^\d.]/g, ""))}
            />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="patient">Paga el paciente</Label>
            <Input
              id="patient"
              inputMode="decimal"
              value={patientAmount}
              onChange={(e) => setPatientAmount(e.target.value.replace(/[^\d.]/g, ""))}
            />
          </div>
        </div>

        <div className="text-muted-foreground flex justify-between rounded-lg border px-3 py-2 text-sm">
          <span>Total de la linea</span>
          <span className="text-foreground font-medium tabular-nums">{formatCurrency(lineTotal)}</span>
        </div>

        <div className="grid gap-2">
          <Label htmlFor="item-notes">Notas</Label>
          <Textarea id="item-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={isPending}>
          Cancelar
        </Button>
        <Button type="button" onClick={submit} disabled={isPending || !practiceId}>
          {isPending && <Loader2 className="animate-spin" />}
          Guardar
        </Button>
      </DialogFooter>
    </>
  );
}
