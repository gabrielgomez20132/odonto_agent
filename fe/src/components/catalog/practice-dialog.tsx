"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import type { PracticeDetailDto } from "@odonto/be/contract";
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
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { createPractice, updatePractice } from "@/server/actions/catalog";

/** Alta y edicion de una practica del nomenclador. */
export function PracticeDialog({
  practice,
  categories,
  onOpenChange,
}: {
  practice: PracticeDetailDto | "nueva" | null;
  categories: string[];
  onOpenChange: (open: boolean) => void;
}) {
  const isNew = practice === "nueva";

  return (
    <Dialog open={practice !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{isNew ? "Nueva practica" : "Editar practica"}</DialogTitle>
          <DialogDescription>
            El arancel de acá es el del consultorio. Lo que reconoce cada obra social se carga en
            Coberturas.
          </DialogDescription>
        </DialogHeader>

        {practice !== null && (
          <PracticeForm
            practice={isNew ? null : practice}
            categories={categories}
            onDone={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function PracticeForm({
  practice,
  categories,
  onDone,
}: {
  practice: PracticeDetailDto | null;
  categories: string[];
  onDone: () => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [code, setCode] = useState(practice?.code ?? "");
  const [name, setName] = useState(practice?.name ?? "");
  const [category, setCategory] = useState(practice?.category ?? "General");
  const [description, setDescription] = useState(practice?.description ?? "");
  const [duration, setDuration] = useState(String(practice?.defaultDurationMin ?? 30));
  const [basePrice, setBasePrice] = useState(practice ? String(practice.basePrice) : "");
  const [requiresTooth, setRequiresTooth] = useState(practice?.requiresTooth ?? false);
  const [requiresSurfaces, setRequiresSurfaces] = useState(practice?.requiresSurfaces ?? false);
  const [color, setColor] = useState(practice?.color ?? "#0ea5e9");
  const [isActive, setIsActive] = useState(practice?.isActive ?? true);

  function submit() {
    startTransition(async () => {
      const values = {
        code: code.trim(),
        name: name.trim(),
        category: category.trim() || "General",
        description: description.trim() || undefined,
        defaultDurationMin: Number(duration) || 30,
        basePrice: basePrice.trim() || 0,
        // Si pide caras, es porque se carga sobre una pieza.
        requiresTooth: requiresTooth || requiresSurfaces,
        requiresSurfaces,
        color,
        isActive,
      };

      const result = practice
        ? await updatePractice(practice.id, values)
        : await createPractice(values);

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(practice ? "Practica guardada." : "Practica creada.");
      onDone();
      router.refresh();
    });
  }

  return (
    <>
      <div className="grid gap-4">
        <div className="grid gap-4 sm:grid-cols-[8rem_1fr]">
          <div className="grid gap-2">
            <Label htmlFor="practice-code">Codigo</Label>
            <Input
              id="practice-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="01.01"
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="practice-name">Practica</Label>
            <Input id="practice-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="grid gap-2">
            <Label htmlFor="practice-category">Categoria</Label>
            <Input
              id="practice-category"
              list="practice-categories"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            />
            <datalist id="practice-categories">
              {categories.map((option) => (
                <option key={option} value={option} />
              ))}
            </datalist>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="practice-duration">Duracion (min)</Label>
            <Input
              id="practice-duration"
              inputMode="numeric"
              value={duration}
              onChange={(e) => setDuration(e.target.value.replace(/[^\d]/g, ""))}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="practice-price">Arancel</Label>
            <Input
              id="practice-price"
              inputMode="decimal"
              value={basePrice}
              onChange={(e) => setBasePrice(e.target.value)}
              placeholder="0"
            />
          </div>
        </div>

        <div className="grid gap-2">
          <Label htmlFor="practice-description">Descripcion</Label>
          <Textarea
            id="practice-description"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Toggle
            id="requires-tooth"
            label="Se carga sobre una pieza"
            hint="Pide el numero de diente al presupuestarla."
            checked={requiresTooth || requiresSurfaces}
            disabled={requiresSurfaces}
            onChange={setRequiresTooth}
          />
          <Toggle
            id="requires-surfaces"
            label="Pide las caras"
            hint="Para obturaciones y selladores."
            checked={requiresSurfaces}
            onChange={(value) => {
              setRequiresSurfaces(value);
              if (value) setRequiresTooth(true);
            }}
          />
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <Label htmlFor="practice-color" className="font-normal">
              Color en la agenda
            </Label>
            <input
              id="practice-color"
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              className="size-9 cursor-pointer rounded border bg-transparent p-0.5"
            />
          </div>
          <div className="ml-auto flex items-center gap-2">
            <Label htmlFor="practice-active" className="font-normal">
              Disponible al cargar
            </Label>
            <Switch id="practice-active" checked={isActive} onCheckedChange={setIsActive} />
          </div>
        </div>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={isPending}>
          Cancelar
        </Button>
        <Button
          type="button"
          onClick={submit}
          disabled={isPending || code.trim() === "" || name.trim().length < 2}
        >
          {isPending && <Loader2 className="animate-spin" />}
          Guardar
        </Button>
      </DialogFooter>
    </>
  );
}

function Toggle({
  id,
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2">
      <div className="grid gap-0.5">
        <Label htmlFor={id} className="font-normal">
          {label}
        </Label>
        <span className="text-muted-foreground text-xs">{hint}</span>
      </div>
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </div>
  );
}
