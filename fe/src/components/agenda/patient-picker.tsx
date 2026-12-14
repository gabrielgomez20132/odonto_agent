"use client";

import { useEffect, useState, useTransition } from "react";
import { Check, ChevronsUpDown, Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { searchPatientsForAppointment } from "@/server/actions/appointments";

type Option = { id: string; firstName: string; lastName: string; docNumber: string | null };

/** Selector de paciente con busqueda contra el servidor. */
export function PatientPicker({
  value,
  onChange,
  initialLabel,
}: {
  value: string | undefined;
  onChange: (id: string, label: string) => void;
  initialLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");
  const [options, setOptions] = useState<Option[]>([]);
  const [label, setLabel] = useState(initialLabel ?? "");
  const [syncedLabel, setSyncedLabel] = useState(initialLabel ?? "");
  const [isPending, startTransition] = useTransition();

  // El dialogo reutiliza el componente al abrirlo con otro turno: sincronizamos
  // la etiqueta durante el render.
  if (initialLabel !== undefined && syncedLabel !== initialLabel) {
    setSyncedLabel(initialLabel);
    setLabel(initialLabel);
  }

  useEffect(() => {
    if (!open) return;
    const clean = term.trim();

    const timer = setTimeout(() => {
      if (clean.length < 2) {
        setOptions([]);
        return;
      }
      startTransition(async () => {
        setOptions(await searchPatientsForAppointment(clean));
      });
    }, 250);

    return () => clearTimeout(timer);
  }, [term, open]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className={cn("w-full justify-between font-normal", !value && "text-muted-foreground")}
        >
          {label || "Buscar paciente..."}
          <ChevronsUpDown className="size-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) p-0" align="start">
        <div className="relative border-b">
          <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <Input
            autoFocus
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            placeholder="Apellido, nombre o DNI"
            className="border-0 pl-9 shadow-none focus-visible:ring-0"
          />
          {isPending && <Loader2 className="text-muted-foreground absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin" />}
        </div>

        <ul className="max-h-64 overflow-y-auto p-1">
          {term.trim().length < 2 && (
            <li className="text-muted-foreground px-3 py-4 text-center text-sm">Escribi al menos 2 letras.</li>
          )}
          {term.trim().length >= 2 && options.length === 0 && !isPending && (
            <li className="text-muted-foreground px-3 py-4 text-center text-sm">Sin resultados.</li>
          )}
          {options.map((option) => {
            const optionLabel = `${option.lastName}, ${option.firstName}`;
            return (
              <li key={option.id}>
                <button
                  type="button"
                  onClick={() => {
                    onChange(option.id, optionLabel);
                    setLabel(optionLabel);
                    setOpen(false);
                    setTerm("");
                  }}
                  className="hover:bg-accent hover:text-accent-foreground flex w-full items-center gap-2 rounded-sm px-2 py-2 text-left text-sm"
                >
                  <Check className={cn("size-4", value === option.id ? "opacity-100" : "opacity-0")} />
                  <span className="flex-1 truncate">{optionLabel}</span>
                  {option.docNumber && <span className="text-muted-foreground text-xs">{option.docNumber}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
