"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Building2, Check, ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { setActiveLocation } from "@/server/actions/preferences";
import { cn } from "@/lib/utils";

type Option = { id: string; name: string; city: string | null; color: string };

export function LocationSwitcher({ locations, activeId }: { locations: Option[]; activeId: string | null }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const active = locations.find((l) => l.id === activeId) ?? locations[0];

  if (!active) {
    return <span className="text-muted-foreground text-sm">Sin sedes cargadas</span>;
  }

  function change(id: string) {
    startTransition(async () => {
      await setActiveLocation(id);
      router.refresh();
    });
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2" disabled={isPending}>
          <span className="size-2 rounded-full" style={{ backgroundColor: active.color }} aria-hidden />
          <Building2 className="size-4 opacity-70" />
          <span className="max-w-40 truncate">{active.name}</span>
          <ChevronsUpDown className="size-3.5 opacity-50" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-60">
        <DropdownMenuLabel>Sede activa</DropdownMenuLabel>
        {locations.map((location) => (
          <DropdownMenuItem key={location.id} onSelect={() => change(location.id)} className="gap-2">
            <span className="size-2 rounded-full" style={{ backgroundColor: location.color }} aria-hidden />
            <span className="flex-1 truncate">
              {location.name}
              {location.city && <span className="text-muted-foreground"> · {location.city}</span>}
            </span>
            <Check className={cn("size-4", location.id === active.id ? "opacity-100" : "opacity-0")} />
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
