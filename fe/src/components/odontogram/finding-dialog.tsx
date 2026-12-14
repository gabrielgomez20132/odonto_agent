"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Trash2 } from "lucide-react";
import {
  FINDING_LABEL,
  FINDING_STATE_LABEL,
  SURFACE_FINDINGS,
  SURFACE_LABEL,
  findingStates,
  toothFindings,
  type FindingState,
  type ToothFinding,
  type ToothFindingDto,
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
import { cn } from "@/lib/utils";
import { addFinding, deleteFinding, updateFinding } from "@/server/actions/odontogram";
import { surfacesOf } from "./tooth-geometry";

export type FindingDialogState =
  | { mode: "closed" }
  | { mode: "create"; tooth: number; surface?: ToothSurface }
  | { mode: "edit"; tooth: number; finding: ToothFindingDto };

type PracticeOption = { id: string; name: string; requiresTooth: boolean };

export function FindingDialog({
  patientId,
  state,
  practices,
  onOpenChange,
}: {
  patientId: string;
  state: FindingDialogState;
  practices: PracticeOption[];
  onOpenChange: (open: boolean) => void;
}) {
  const isEdit = state.mode === "edit";

  return (
    <Dialog open={state.mode !== "closed"} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {isEdit ? "Editar" : "Cargar"} en la pieza {state.mode === "closed" ? "" : state.tooth}
          </DialogTitle>
          <DialogDescription>
            Lo pendiente se dibuja en rojo y lo realizado en azul.
          </DialogDescription>
        </DialogHeader>

        {/* La key remonta el formulario al cambiar de pieza o de hallazgo, asi
            el estado arranca limpio sin sincronizarlo con un efecto. */}
        {state.mode !== "closed" && (
          <FindingForm
            key={state.mode === "edit" ? state.finding.id : `${state.tooth}-${state.surface ?? ""}`}
            patientId={patientId}
            state={state}
            practices={practices}
            onDone={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function FindingForm({
  patientId,
  state,
  practices,
  onDone,
}: {
  patientId: string;
  state: Exclude<FindingDialogState, { mode: "closed" }>;
  practices: PracticeOption[];
  onDone: () => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const isEdit = state.mode === "edit";
  const tooth = state.tooth;
  const existing = state.mode === "edit" ? state.finding : null;

  const [finding, setFinding] = useState<ToothFinding>(existing?.finding ?? "caries");
  const [findingState, setFindingState] = useState<FindingState>(existing?.state ?? "diagnosticado");
  const [surfaces, setSurfaces] = useState<ToothSurface[]>(
    existing?.surfaces ?? (state.mode === "create" && state.surface ? [state.surface] : []),
  );
  const [material, setMaterial] = useState(existing?.material ?? "");
  const [practiceId, setPracticeId] = useState(existing?.practiceId ?? "sin-practica");
  const [date, setDate] = useState(existing?.findingDate ?? new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState(existing?.notes ?? "");

  const needsSurfaces = SURFACE_FINDINGS.includes(finding);
  const available = tooth ? Object.values(surfacesOf(tooth)) : [];

  function toggleSurface(surface: ToothSurface) {
    setSurfaces((current) =>
      current.includes(surface) ? current.filter((s) => s !== surface) : [...current, surface],
    );
  }

  function submit() {
    const payload = {
      toothNumber: tooth,
      finding,
      state: findingState,
      surfaces: needsSurfaces ? surfaces : undefined,
      material: material.trim() || undefined,
      practiceId: practiceId === "sin-practica" ? null : practiceId,
      findingDate: date,
      notes: notes.trim() || undefined,
    };

    startTransition(async () => {
      const result = existing
        ? await updateFinding(patientId, existing.id, payload)
        : await addFinding(patientId, payload);

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(isEdit ? "Hallazgo actualizado." : `Cargado en la pieza ${tooth}.`);
      onDone();
      router.refresh();
    });
  }

  function remove() {
    if (!existing) return;
    startTransition(async () => {
      const result = await deleteFinding(patientId, existing.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Hallazgo borrado.");
      onDone();
      router.refresh();
    });
  }

  return (
    <>
      <div className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="finding">Hallazgo o practica</Label>
              <Select value={finding} onValueChange={(v) => setFinding(v as ToothFinding)}>
                <SelectTrigger id="finding">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {toothFindings.map((option) => (
                    <SelectItem key={option} value={option}>
                      {FINDING_LABEL[option]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-2">
              <Label htmlFor="state">Estado</Label>
              <Select value={findingState} onValueChange={(v) => setFindingState(v as FindingState)}>
                <SelectTrigger id="state">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {findingStates.map((option) => (
                    <SelectItem key={option} value={option}>
                      {FINDING_STATE_LABEL[option]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {needsSurfaces && (
            <div className="grid gap-2">
              <Label>Caras afectadas</Label>
              <div className="flex flex-wrap gap-1.5">
                {available.map((surface) => {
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
              {surfaces.length === 0 && (
                <p className="text-muted-foreground text-xs">
                  Si no elegis ninguna, se marca la cara oclusal o incisal.
                </p>
              )}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="date">Fecha</Label>
              <Input id="date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>

            <div className="grid gap-2">
              <Label htmlFor="material">Material</Label>
              <Input
                id="material"
                value={material}
                onChange={(e) => setMaterial(e.target.value)}
                placeholder="Composite, amalgama, ionomero..."
              />
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="practice">Practica del nomenclador</Label>
            <Select value={practiceId} onValueChange={setPracticeId}>
              <SelectTrigger id="practice">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="sin-practica">Sin asociar</SelectItem>
                {practices.map((practice) => (
                  <SelectItem key={practice.id} value={practice.id}>
                    {practice.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="notes">Notas</Label>
            <Textarea id="notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
        </div>

      <DialogFooter className="gap-2 sm:justify-between">
          {isEdit ? (
            <Button type="button" variant="ghost" className="text-destructive" onClick={remove} disabled={isPending}>
              <Trash2 /> Borrar
            </Button>
          ) : (
            <span />
          )}

          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={onDone} disabled={isPending}>
              Cancelar
            </Button>
            <Button type="button" onClick={submit} disabled={isPending}>
              {isPending && <Loader2 className="animate-spin" />}
              Guardar
            </Button>
          </div>
        </DialogFooter>
    </>
  );
}
