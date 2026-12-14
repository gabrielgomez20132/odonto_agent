"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import {
  TOOTH_STATUS_LABEL,
  toothStatuses,
  type ToothStateDto,
  type ToothStatus,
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
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { saveToothState } from "@/server/actions/odontogram";
import { isPrimaryTooth } from "./tooth-geometry";

/** Estado general de la pieza: lo que aplica al diente entero, no a una cara. */
export function ToothStateDialog({
  patientId,
  tooth,
  current,
  onOpenChange,
}: {
  patientId: string;
  tooth: number | null;
  current?: ToothStateDto;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={tooth !== null} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Estado de la pieza {tooth}</DialogTitle>
          <DialogDescription>
            Para cargar caries u obturaciones, hace clic sobre la cara del diente.
          </DialogDescription>
        </DialogHeader>

        {/* La key remonta el formulario al cambiar de pieza. */}
        {tooth !== null && (
          <ToothStateForm
            key={tooth}
            patientId={patientId}
            tooth={tooth}
            current={current}
            onDone={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ToothStateForm({
  patientId,
  tooth,
  current,
  onDone,
}: {
  patientId: string;
  tooth: number;
  current?: ToothStateDto;
  onDone: () => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [status, setStatus] = useState<ToothStatus>(current?.status ?? "presente");
  const [mobility, setMobility] = useState(String(current?.mobility ?? 0));
  const [notes, setNotes] = useState(current?.notes ?? "");

  function submit() {
    startTransition(async () => {
      const result = await saveToothState(patientId, tooth, {
        status,
        dentition: isPrimaryTooth(tooth) ? "temporaria" : "permanente",
        mobility: Number(mobility),
        notes: notes.trim() || undefined,
      });

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(`Pieza ${tooth} actualizada.`);
      onDone();
      router.refresh();
    });
  }

  return (
    <>
      <div className="grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor="status">Estado</Label>
            <Select value={status} onValueChange={(v) => setStatus(v as ToothStatus)}>
              <SelectTrigger id="status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {toothStatuses.map((option) => (
                  <SelectItem key={option} value={option}>
                    {TOOTH_STATUS_LABEL[option]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="mobility">Movilidad (Miller)</Label>
            <Select value={mobility} onValueChange={setMobility}>
              <SelectTrigger id="mobility">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="0">Sin movilidad</SelectItem>
                <SelectItem value="1">Grado 1</SelectItem>
                <SelectItem value="2">Grado 2</SelectItem>
                <SelectItem value="3">Grado 3</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="tooth-notes">Notas</Label>
            <Textarea id="tooth-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
        </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={isPending}>
          Cancelar
        </Button>
        <Button type="button" onClick={submit} disabled={isPending}>
          {isPending && <Loader2 className="animate-spin" />}
          Guardar
        </Button>
      </DialogFooter>
    </>
  );
}
