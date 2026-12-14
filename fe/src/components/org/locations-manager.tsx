"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import type { ChairDetailDto, LocationDetailDto } from "@odonto/be/contract";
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
import {
  createChair,
  createLocation,
  deleteChair,
  deleteLocation,
  updateChair,
  updateLocation,
} from "@/server/actions/org";

type ChairTarget = { locationId: string; chair: ChairDetailDto | null };

/**
 * Sedes y sus sillones. Lo que ya tiene turnos agendados no se borra: se
 * desactiva, para que la agenda historica siga teniendo sentido.
 */
export function LocationsManager({ locations }: { locations: LocationDetailDto[] }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [editing, setEditing] = useState<LocationDetailDto | "nueva" | null>(null);
  const [chairTarget, setChairTarget] = useState<ChairTarget | null>(null);

  function run(action: () => Promise<{ ok: boolean; error?: string }>, success: string) {
    startTransition(async () => {
      const result = await action();
      if (!result.ok) {
        toast.error(result.error ?? "No pudimos completar la accion.");
        return;
      }
      toast.success(success);
      router.refresh();
    });
  }

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Sedes y sillones</CardTitle>
          <CardDescription>La agenda se organiza por sede y por sillon.</CardDescription>
          <CardAction>
            <Button size="sm" onClick={() => setEditing("nueva")}>
              <Plus /> Nueva sede
            </Button>
          </CardAction>
        </CardHeader>

        <CardContent className="grid gap-3">
          {locations.length === 0 && (
            <p className="text-muted-foreground rounded-lg border border-dashed px-4 py-10 text-center text-sm">
              Todavia no hay sedes. Sin al menos una no se pueden agendar turnos.
            </p>
          )}

          {locations.map((location) => (
            <article key={location.id} className="rounded-lg border p-4">
              <header className="flex flex-wrap items-center gap-2">
                <span
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: location.color }}
                  aria-hidden
                />
                <span className="font-medium">{location.name}</span>
                {!location.isActive && <Badge variant="secondary">Inactiva</Badge>}
                <span className="text-muted-foreground ml-auto text-xs">
                  {location.appointmentsCount === 0
                    ? "Sin turnos"
                    : `${location.appointmentsCount} turnos`}
                </span>
              </header>

              <p className="text-muted-foreground mt-1 text-sm">
                {[location.address, location.city, location.province].filter(Boolean).join(", ") ||
                  "Sin direccion cargada"}
                {location.phone ? ` · ${location.phone}` : ""}
              </p>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {location.chairs.map((chair) => (
                  <button
                    key={chair.id}
                    type="button"
                    onClick={() => setChairTarget({ locationId: location.id, chair })}
                    className="hover:bg-accent flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs transition-colors"
                  >
                    <span
                      className="size-2 rounded-full"
                      style={{ backgroundColor: chair.color }}
                      aria-hidden
                    />
                    {chair.name}
                    {!chair.isActive && <span className="opacity-60">(inactivo)</span>}
                  </button>
                ))}
                {location.chairs.length === 0 && (
                  <span className="text-muted-foreground text-xs">Sin sillones cargados.</span>
                )}
              </div>

              <div className="mt-3 flex flex-wrap gap-1">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setChairTarget({ locationId: location.id, chair: null })}
                >
                  <Plus /> Sillon
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setEditing(location)}>
                  <Pencil /> Editar
                </Button>
                {location.appointmentsCount === 0 && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive"
                    disabled={isPending}
                    onClick={() => run(() => deleteLocation(location.id), "Sede borrada.")}
                  >
                    <Trash2 /> Borrar
                  </Button>
                )}
              </div>
            </article>
          ))}
        </CardContent>
      </Card>

      <LocationDialog location={editing} onOpenChange={() => setEditing(null)} />
      <ChairDialog target={chairTarget} onOpenChange={() => setChairTarget(null)} />
    </>
  );
}

function LocationDialog({
  location,
  onOpenChange,
}: {
  location: LocationDetailDto | "nueva" | null;
  onOpenChange: (open: boolean) => void;
}) {
  const isNew = location === "nueva";

  return (
    <Dialog open={location !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{isNew ? "Nueva sede" : "Editar sede"}</DialogTitle>
          <DialogDescription>
            La direccion sale en los consentimientos y en los recordatorios.
          </DialogDescription>
        </DialogHeader>

        {location !== null && (
          <LocationForm location={isNew ? null : location} onDone={() => onOpenChange(false)} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function LocationForm({
  location,
  onDone,
}: {
  location: LocationDetailDto | null;
  onDone: () => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [name, setName] = useState(location?.name ?? "");
  const [address, setAddress] = useState(location?.address ?? "");
  const [city, setCity] = useState(location?.city ?? "");
  const [province, setProvince] = useState(location?.province ?? "");
  const [postalCode, setPostalCode] = useState(location?.postalCode ?? "");
  const [phone, setPhone] = useState(location?.phone ?? "");
  const [color, setColor] = useState(location?.color ?? "#0ea5e9");
  const [isActive, setIsActive] = useState(location?.isActive ?? true);

  function submit() {
    startTransition(async () => {
      const values = {
        name: name.trim(),
        address: address.trim() || undefined,
        city: city.trim() || undefined,
        province: province.trim() || undefined,
        postalCode: postalCode.trim() || undefined,
        phone: phone.trim() || undefined,
        timezone: location?.timezone ?? "America/Argentina/Buenos_Aires",
        color,
        isActive,
      };

      const result = location ? await updateLocation(location.id, values) : await createLocation(values);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(location ? "Sede guardada." : "Sede creada.");
      onDone();
      router.refresh();
    });
  }

  return (
    <>
      <div className="grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor="location-name">Nombre</Label>
          <Input
            id="location-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Sede Centro"
          />
        </div>

        <div className="grid gap-2">
          <Label htmlFor="location-address">Direccion</Label>
          <Input id="location-address" value={address} onChange={(e) => setAddress(e.target.value)} />
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="grid gap-2">
            <Label htmlFor="location-city">Ciudad</Label>
            <Input id="location-city" value={city} onChange={(e) => setCity(e.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="location-province">Provincia</Label>
            <Input
              id="location-province"
              value={province}
              onChange={(e) => setProvince(e.target.value)}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="location-postal">Codigo postal</Label>
            <Input
              id="location-postal"
              value={postalCode}
              onChange={(e) => setPostalCode(e.target.value)}
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="location-phone">Telefono</Label>
            <Input id="location-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="location-color">Color en la agenda</Label>
            <input
              id="location-color"
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              className="h-9 w-full cursor-pointer rounded border bg-transparent p-0.5"
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2">
          <div className="grid gap-0.5">
            <Label htmlFor="location-active" className="font-normal">
              Activa
            </Label>
            <span className="text-muted-foreground text-xs">
              Una sede inactiva no aparece al agendar.
            </span>
          </div>
          <Switch id="location-active" checked={isActive} onCheckedChange={setIsActive} />
        </div>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={isPending}>
          Cancelar
        </Button>
        <Button type="button" onClick={submit} disabled={isPending || name.trim().length < 2}>
          {isPending && <Loader2 className="animate-spin" />}
          Guardar
        </Button>
      </DialogFooter>
    </>
  );
}

function ChairDialog({
  target,
  onOpenChange,
}: {
  target: ChairTarget | null;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={target !== null} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{target?.chair ? "Editar sillon" : "Nuevo sillon"}</DialogTitle>
          <DialogDescription>
            El orden define en que columna aparece en la vista diaria.
          </DialogDescription>
        </DialogHeader>

        {target && (
          <ChairForm
            locationId={target.locationId}
            chair={target.chair}
            onDone={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ChairForm({
  locationId,
  chair,
  onDone,
}: {
  locationId: string;
  chair: ChairDetailDto | null;
  onDone: () => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [name, setName] = useState(chair?.name ?? "");
  const [color, setColor] = useState(chair?.color ?? "#94a3b8");
  const [sortOrder, setSortOrder] = useState(String(chair?.sortOrder ?? 0));
  const [isActive, setIsActive] = useState(chair?.isActive ?? true);

  function submit() {
    startTransition(async () => {
      const values = {
        name: name.trim(),
        color,
        sortOrder: Number(sortOrder) || 0,
        isActive,
      };

      const result = chair ? await updateChair(chair.id, values) : await createChair(locationId, values);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(chair ? "Sillon guardado." : "Sillon creado.");
      onDone();
      router.refresh();
    });
  }

  function remove() {
    if (!chair) return;
    startTransition(async () => {
      const result = await deleteChair(chair.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Sillon borrado.");
      onDone();
      router.refresh();
    });
  }

  return (
    <>
      <div className="grid gap-4">
        <div className="grid gap-4 sm:grid-cols-[1fr_7rem]">
          <div className="grid gap-2">
            <Label htmlFor="chair-name">Nombre</Label>
            <Input
              id="chair-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Sillon 1"
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="chair-order">Orden</Label>
            <Input
              id="chair-order"
              inputMode="numeric"
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value.replace(/[^\d]/g, ""))}
            />
          </div>
        </div>

        <div className="grid gap-2">
          <Label htmlFor="chair-color">Color</Label>
          <input
            id="chair-color"
            type="color"
            value={color}
            onChange={(e) => setColor(e.target.value)}
            className="h-9 w-full cursor-pointer rounded border bg-transparent p-0.5"
          />
        </div>

        <div className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2">
          <Label htmlFor="chair-active" className="font-normal">
            Activo
          </Label>
          <Switch id="chair-active" checked={isActive} onCheckedChange={setIsActive} />
        </div>
      </div>

      <DialogFooter className="sm:justify-between">
        {chair && chair.appointmentsCount === 0 ? (
          <Button type="button" variant="ghost" className="text-destructive" disabled={isPending} onClick={remove}>
            <Trash2 /> Borrar
          </Button>
        ) : (
          <span />
        )}
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={onDone} disabled={isPending}>
            Cancelar
          </Button>
          <Button type="button" onClick={submit} disabled={isPending || name.trim() === ""}>
            {isPending && <Loader2 className="animate-spin" />}
            Guardar
          </Button>
        </div>
      </DialogFooter>
    </>
  );
}
