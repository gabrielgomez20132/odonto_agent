"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import type { LocationDetailDto, ProfessionalDetailDto } from "@odonto/be/contract";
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
import { Checkbox } from "@/components/ui/checkbox";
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
import { createProfessional, deleteProfessional, updateProfessional } from "@/server/actions/org";

/**
 * Alta y edicion de profesionales. Las sedes donde atiende cada uno filtran
 * las columnas de la agenda: si no marcás ninguna, aparece en todas.
 */
export function ProfessionalsManager({
  professionals,
  locations,
}: {
  professionals: ProfessionalDetailDto[];
  locations: LocationDetailDto[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [editing, setEditing] = useState<ProfessionalDetailDto | "nuevo" | null>(null);

  const byId = new Map(locations.map((location) => [location.id, location.name]));

  function remove(professional: ProfessionalDetailDto) {
    startTransition(async () => {
      const result = await deleteProfessional(professional.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Profesional borrado.");
      router.refresh();
    });
  }

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Profesionales</CardTitle>
          <CardDescription>Quien atiende, con que matricula y su color en la agenda.</CardDescription>
          <CardAction>
            <Button size="sm" onClick={() => setEditing("nuevo")}>
              <Plus /> Nuevo
            </Button>
          </CardAction>
        </CardHeader>

        <CardContent className="grid gap-3">
          {professionals.length === 0 && (
            <p className="text-muted-foreground rounded-lg border border-dashed px-4 py-10 text-center text-sm">
              Todavia no hay profesionales cargados.
            </p>
          )}

          {professionals.map((professional) => (
            <article key={professional.id} className="rounded-lg border p-4">
              <header className="flex flex-wrap items-center gap-2">
                <span
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: professional.color }}
                  aria-hidden
                />
                <span className="font-medium">
                  {professional.lastName}, {professional.firstName}
                </span>
                <Badge variant="outline">{professional.licenseNumber ?? "Sin matricula"}</Badge>
                {professional.hasUser && <Badge variant="secondary">Con acceso</Badge>}
                {!professional.isActive && <Badge variant="secondary">Inactivo</Badge>}
                <span className="text-muted-foreground ml-auto text-xs">
                  {professional.appointmentsCount === 0
                    ? "Sin turnos"
                    : `${professional.appointmentsCount} turnos`}
                </span>
              </header>

              <p className="text-muted-foreground mt-1 text-sm">
                {professional.specialty ?? "Odontologia general"}
                {professional.commissionPct > 0 ? ` · ${professional.commissionPct}% de comision` : ""}
              </p>

              <div className="mt-2 flex flex-wrap gap-1.5">
                {professional.locationIds.length === 0 ? (
                  <span className="text-muted-foreground text-xs">Atiende en todas las sedes.</span>
                ) : (
                  professional.locationIds.map((id) => (
                    <Badge key={id} variant="secondary" className="text-[10px]">
                      {byId.get(id) ?? "Sede"}
                    </Badge>
                  ))
                )}
              </div>

              <div className="mt-3 flex flex-wrap gap-1">
                <Button size="sm" variant="ghost" onClick={() => setEditing(professional)}>
                  <Pencil /> Editar
                </Button>
                {professional.appointmentsCount === 0 && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive"
                    disabled={isPending}
                    onClick={() => remove(professional)}
                  >
                    <Trash2 /> Borrar
                  </Button>
                )}
              </div>
            </article>
          ))}
        </CardContent>
      </Card>

      <ProfessionalDialog
        professional={editing}
        locations={locations}
        onOpenChange={() => setEditing(null)}
      />
    </>
  );
}

function ProfessionalDialog({
  professional,
  locations,
  onOpenChange,
}: {
  professional: ProfessionalDetailDto | "nuevo" | null;
  locations: LocationDetailDto[];
  onOpenChange: (open: boolean) => void;
}) {
  const isNew = professional === "nuevo";

  return (
    <Dialog open={professional !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{isNew ? "Nuevo profesional" : "Editar profesional"}</DialogTitle>
          <DialogDescription>
            Un profesional que solo se agenda no necesita usuario para entrar al sistema.
          </DialogDescription>
        </DialogHeader>

        {professional !== null && (
          <ProfessionalForm
            professional={isNew ? null : professional}
            locations={locations}
            onDone={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ProfessionalForm({
  professional,
  locations,
  onDone,
}: {
  professional: ProfessionalDetailDto | null;
  locations: LocationDetailDto[];
  onDone: () => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [firstName, setFirstName] = useState(professional?.firstName ?? "");
  const [lastName, setLastName] = useState(professional?.lastName ?? "");
  const [licenseNumber, setLicenseNumber] = useState(professional?.licenseNumber ?? "");
  const [specialty, setSpecialty] = useState(professional?.specialty ?? "");
  const [email, setEmail] = useState(professional?.email ?? "");
  const [phone, setPhone] = useState(professional?.phone ?? "");
  const [color, setColor] = useState(professional?.color ?? "#6366f1");
  const [commission, setCommission] = useState(String(professional?.commissionPct ?? 0));
  const [locationIds, setLocationIds] = useState<string[]>(professional?.locationIds ?? []);
  const [isActive, setIsActive] = useState(professional?.isActive ?? true);

  function toggleLocation(id: string, checked: boolean) {
    setLocationIds((current) =>
      checked ? [...new Set([...current, id])] : current.filter((entry) => entry !== id),
    );
  }

  function submit() {
    startTransition(async () => {
      const values = {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        licenseNumber: licenseNumber.trim() || undefined,
        specialty: specialty.trim() || undefined,
        email: email.trim() || undefined,
        phone: phone.trim() || undefined,
        color,
        commissionPct: Number(commission) || 0,
        locationIds,
        isActive,
      };

      const result = professional
        ? await updateProfessional(professional.id, values)
        : await createProfessional(values);

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(professional ? "Profesional guardado." : "Profesional dado de alta.");
      onDone();
      router.refresh();
    });
  }

  return (
    <>
      <div className="grid gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="prof-last">Apellido</Label>
            <Input id="prof-last" value={lastName} onChange={(e) => setLastName(e.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="prof-first">Nombre</Label>
            <Input id="prof-first" value={firstName} onChange={(e) => setFirstName(e.target.value)} />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="prof-license">Matricula</Label>
            <Input
              id="prof-license"
              value={licenseNumber}
              onChange={(e) => setLicenseNumber(e.target.value)}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="prof-specialty">Especialidad</Label>
            <Input
              id="prof-specialty"
              value={specialty}
              onChange={(e) => setSpecialty(e.target.value)}
              placeholder="Odontologia general"
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="prof-email">Email</Label>
            <Input
              id="prof-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="prof-phone">Telefono</Label>
            <Input id="prof-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="prof-commission">Comision (%)</Label>
            <Input
              id="prof-commission"
              inputMode="numeric"
              value={commission}
              onChange={(e) => setCommission(e.target.value.replace(/[^\d]/g, ""))}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="prof-color">Color en la agenda</Label>
            <input
              id="prof-color"
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              className="h-9 w-full cursor-pointer rounded border bg-transparent p-0.5"
            />
          </div>
        </div>

        <fieldset className="grid gap-2 rounded-lg border p-3">
          <legend className="px-1 text-sm font-medium">Sedes donde atiende</legend>
          <p className="text-muted-foreground -mt-1 text-xs">
            Si no marcás ninguna, aparece en la agenda de todas.
          </p>
          <div className="mt-1 grid gap-2">
            {locations.map((location) => (
              <label key={location.id} className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={locationIds.includes(location.id)}
                  aria-label={location.name}
                  onCheckedChange={(value) => toggleLocation(location.id, value === true)}
                />
                {location.name}
              </label>
            ))}
            {locations.length === 0 && (
              <span className="text-muted-foreground text-xs">Cargá primero una sede.</span>
            )}
          </div>
        </fieldset>

        <div className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2">
          <div className="grid gap-0.5">
            <Label htmlFor="prof-active" className="font-normal">
              Activo
            </Label>
            <span className="text-muted-foreground text-xs">
              Un profesional inactivo no aparece al agendar.
            </span>
          </div>
          <Switch id="prof-active" checked={isActive} onCheckedChange={setIsActive} />
        </div>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={isPending}>
          Cancelar
        </Button>
        <Button
          type="button"
          onClick={submit}
          disabled={isPending || firstName.trim().length < 2 || lastName.trim().length < 2}
        >
          {isPending && <Loader2 className="animate-spin" />}
          Guardar
        </Button>
      </DialogFooter>
    </>
  );
}
