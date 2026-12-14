"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Search, UserRound } from "lucide-react";
import { Input } from "@/components/ui/input";

type Result = {
  id: string;
  firstName: string;
  lastName: string;
  docNumber: string | null;
  recordNumber: string | null;
  mobile: string | null;
};

export function PatientSearch() {
  const router = useRouter();
  const [term, setTerm] = useState("");
  const [results, setResults] = useState<Result[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Debounce: no disparamos una consulta por cada tecla. Todo el trabajo pasa
  // dentro del timer, para no encadenar renders desde el cuerpo del efecto.
  useEffect(() => {
    const value = term.trim();
    const controller = new AbortController();

    const timer = setTimeout(async () => {
      if (value.length < 2) {
        setResults([]);
        setLoading(false);
        return;
      }

      setLoading(true);
      try {
        const response = await fetch(`/api/pacientes/buscar?q=${encodeURIComponent(value)}`, {
          signal: controller.signal,
        });
        if (!response.ok) return;
        const data = (await response.json()) as { items: Result[] };
        setResults(data.items);
        setOpen(true);
      } catch {
        /* peticion cancelada */
      } finally {
        setLoading(false);
      }
    }, 250);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [term]);

  useEffect(() => {
    function onClickOutside(event: MouseEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  function goTo(id: string) {
    setOpen(false);
    setTerm("");
    router.push(`/pacientes/${id}`);
  }

  return (
    <div ref={containerRef} className="relative">
      <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
      <Input
        value={term}
        onChange={(event) => setTerm(event.target.value)}
        onFocus={() => results.length > 0 && setOpen(true)}
        placeholder="Buscar paciente por nombre, DNI o historia..."
        className="pl-9"
        aria-label="Buscar paciente"
      />
      {loading && <Loader2 className="text-muted-foreground absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin" />}

      {open && results.length > 0 && (
        <ul className="bg-popover absolute top-full right-0 left-0 z-50 mt-1 max-h-80 overflow-y-auto rounded-md border p-1 shadow-md">
          {results.map((patient) => (
            <li key={patient.id}>
              <button
                type="button"
                onClick={() => goTo(patient.id)}
                className="hover:bg-accent hover:text-accent-foreground flex w-full items-center gap-3 rounded-sm px-2 py-2 text-left text-sm"
              >
                <UserRound className="text-muted-foreground size-4 shrink-0" />
                <span className="min-w-0 flex-1 truncate">
                  {patient.lastName}, {patient.firstName}
                </span>
                <span className="text-muted-foreground shrink-0 text-xs">
                  {patient.docNumber ? `DNI ${patient.docNumber}` : `HC ${patient.recordNumber ?? "-"}`}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {open && !loading && term.trim().length >= 2 && results.length === 0 && (
        <div className="bg-popover text-muted-foreground absolute top-full right-0 left-0 z-50 mt-1 rounded-md border px-3 py-4 text-center text-sm shadow-md">
          Sin resultados para &quot;{term}&quot;
        </div>
      )}
    </div>
  );
}
