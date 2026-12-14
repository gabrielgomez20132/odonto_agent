"use client";

import { useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/** Filtros del listado. Escriben en la URL para que el estado sea compartible. */
export function PatientsFilters({ defaultQuery, defaultOrder }: { defaultQuery: string; defaultOrder: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [term, setTerm] = useState(defaultQuery);
  const [syncedQuery, setSyncedQuery] = useState(defaultQuery);
  const [, startTransition] = useTransition();

  // Si la URL cambia por afuera (atras del navegador, un link), ajustamos el
  // input durante el render en vez de encadenar un efecto.
  if (syncedQuery !== defaultQuery) {
    setSyncedQuery(defaultQuery);
    setTerm(defaultQuery);
  }

  function push(next: Record<string, string | undefined>) {
    const search = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries(next)) {
      if (!value) search.delete(key);
      else search.set(key, value);
    }
    search.delete("page");
    startTransition(() => router.push(`${pathname}?${search.toString()}`));
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <form
        className="relative min-w-64 flex-1"
        onSubmit={(event) => {
          event.preventDefault();
          push({ q: term.trim() || undefined });
        }}
      >
        <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
        <Input
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          placeholder="Buscar por apellido, DNI, historia clinica o email"
          className="pl-9"
        />
        {term && (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="absolute top-1/2 right-1 -translate-y-1/2"
            onClick={() => {
              setTerm("");
              push({ q: undefined });
            }}
          >
            <X className="size-4" />
            <span className="sr-only">Limpiar</span>
          </Button>
        )}
      </form>

      <Select value={defaultOrder} onValueChange={(value) => push({ orderBy: value })}>
        <SelectTrigger className="w-52">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="lastName">Ordenar por apellido</SelectItem>
          <SelectItem value="createdAt">Mas recientes primero</SelectItem>
          <SelectItem value="recordNumber">Numero de historia</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}
