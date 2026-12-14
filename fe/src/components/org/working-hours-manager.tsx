"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Copy, Loader2, Plus, Trash2 } from "lucide-react";
import { WEEKDAYS, type ProfessionalScheduleDto, type SchedulePageDto } from "@odonto/be/contract";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { setWorkingHours } from "@/server/actions/schedule";

type Tramo = { locationId: string; weekday: number; startTime: string; endTime: string };

/**
 * La semana de cada profesional. Se guarda entera de una, asi que lo que ves
 * en pantalla es exactamente lo que queda guardado.
 */
export function WorkingHoursManager({ page }: { page: SchedulePageDto }) {
  const [selected, setSelected] = useState(page.professionals[0]?.professionalId ?? "");
  const professional = page.professionals.find((p) => p.professionalId === selected);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Horarios de atencion</CardTitle>
        <CardDescription>
          Cuando atiende cada profesional. Al agendar fuera de estos tramos, la agenda avisa.
        </CardDescription>
        <CardAction>
          <Select value={selected} onValueChange={setSelected}>
            <SelectTrigger className="w-56" aria-label="Profesional">
              <SelectValue placeholder="Elegi un profesional" />
            </SelectTrigger>
            <SelectContent>
              {page.professionals.map((option) => (
                <SelectItem key={option.professionalId} value={option.professionalId}>
                  {option.professionalName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CardAction>
      </CardHeader>

      <CardContent>
        {!professional && (
          <p className="text-muted-foreground rounded-lg border border-dashed px-4 py-10 text-center text-sm">
            Cargá primero un profesional.
          </p>
        )}

        {professional && (
          <WeekEditor
            key={professional.professionalId}
            professional={professional}
            locations={page.locations}
          />
        )}
      </CardContent>
    </Card>
  );
}

function WeekEditor({
  professional,
  locations,
}: {
  professional: ProfessionalScheduleDto;
  locations: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [tramos, setTramos] = useState<Tramo[]>(
    professional.hours.map((hour) => ({
      locationId: hour.locationId,
      weekday: hour.weekday,
      startTime: hour.startTime,
      endTime: hour.endTime,
    })),
  );

  const sedePorDefecto =
    professional.locationIds[0] ?? locations[0]?.id ?? "";

  function agregar(weekday: number) {
    const delDia = tramos.filter((tramo) => tramo.weekday === weekday);
    const ultimo = delDia[delDia.length - 1];
    setTramos((actuales) => [
      ...actuales,
      {
        locationId: ultimo?.locationId ?? sedePorDefecto,
        weekday,
        startTime: ultimo ? ultimo.endTime : "09:00",
        endTime: ultimo ? "20:00" : "13:00",
      },
    ]);
  }

  function editar(index: number, patch: Partial<Tramo>) {
    setTramos((actuales) =>
      actuales.map((tramo, i) => (i === index ? { ...tramo, ...patch } : tramo)),
    );
  }

  function quitar(index: number) {
    setTramos((actuales) => actuales.filter((_, i) => i !== index));
  }

  /** Lunes suele repetirse toda la semana: copiarlo ahorra veinte clics. */
  function copiarALaSemana(weekday: number) {
    const delDia = tramos.filter((tramo) => tramo.weekday === weekday);
    if (delDia.length === 0) return;

    setTramos([
      ...tramos.filter((tramo) => tramo.weekday === weekday || tramo.weekday === 0 || tramo.weekday === 6),
      ...[1, 2, 3, 4, 5]
        .filter((day) => day !== weekday)
        .flatMap((day) => delDia.map((tramo) => ({ ...tramo, weekday: day }))),
    ]);
    toast.success("Copiado al resto de la semana. Acordate de guardar.");
  }

  function guardar() {
    startTransition(async () => {
      const result = await setWorkingHours(professional.professionalId, {
        hours: tramos.map((tramo) => ({ ...tramo, isActive: true })),
      });

      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Horarios guardados.");
      router.refresh();
    });
  }

  const conIndice = tramos.map((tramo, index) => ({ tramo, index }));

  return (
    <div className="grid gap-3">
      {WEEKDAYS.map((day) => {
        const delDia = conIndice.filter((entry) => entry.tramo.weekday === day.value);

        return (
          <div key={day.value} className="grid gap-2 rounded-lg border p-3">
            <div className="flex items-center gap-2">
              <span className="w-24 text-sm font-medium">{day.label}</span>
              {delDia.length === 0 && (
                <Badge variant="secondary" className="text-[10px]">
                  No atiende
                </Badge>
              )}
              <div className="ml-auto flex gap-1">
                {delDia.length > 0 && day.value >= 1 && day.value <= 5 && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => copiarALaSemana(day.value)}
                    title="Copiar a lunes-viernes"
                  >
                    <Copy /> A la semana
                  </Button>
                )}
                <Button size="sm" variant="ghost" onClick={() => agregar(day.value)}>
                  <Plus /> Tramo
                </Button>
              </div>
            </div>

            {delDia.map(({ tramo, index }) => (
              <div key={index} className="flex flex-wrap items-end gap-2">
                <div className="grid gap-1">
                  <Label htmlFor={`desde-${index}`} className="text-xs font-normal">
                    Desde
                  </Label>
                  <Input
                    id={`desde-${index}`}
                    type="time"
                    className="w-28"
                    value={tramo.startTime}
                    onChange={(e) => editar(index, { startTime: e.target.value })}
                  />
                </div>
                <div className="grid gap-1">
                  <Label htmlFor={`hasta-${index}`} className="text-xs font-normal">
                    Hasta
                  </Label>
                  <Input
                    id={`hasta-${index}`}
                    type="time"
                    className="w-28"
                    value={tramo.endTime}
                    onChange={(e) => editar(index, { endTime: e.target.value })}
                  />
                </div>
                <div className="grid min-w-40 flex-1 gap-1">
                  <Label className="text-xs font-normal">Sede</Label>
                  <Select
                    value={tramo.locationId}
                    onValueChange={(value) => editar(index, { locationId: value })}
                  >
                    <SelectTrigger className="w-full" aria-label={`Sede del tramo ${index + 1}`}>
                      <SelectValue placeholder="Elegi la sede" />
                    </SelectTrigger>
                    <SelectContent>
                      {locations.map((location) => (
                        <SelectItem key={location.id} value={location.id}>
                          {location.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Button
                  size="icon"
                  variant="ghost"
                  className="text-destructive"
                  aria-label="Quitar tramo"
                  onClick={() => quitar(index)}
                >
                  <Trash2 />
                </Button>
              </div>
            ))}
          </div>
        );
      })}

      <div className="flex items-center gap-3">
        <Button onClick={guardar} disabled={isPending}>
          {isPending && <Loader2 className="animate-spin" />}
          Guardar horarios
        </Button>
        <span className="text-muted-foreground text-xs">
          Si no cargás ningun tramo, la agenda no valida el horario de esta persona.
        </span>
      </div>
    </div>
  );
}
