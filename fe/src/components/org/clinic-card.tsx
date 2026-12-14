"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import type { OrgSettingsDto } from "@odonto/be/contract";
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
import { Switch } from "@/components/ui/switch";
import { updateClinic } from "@/server/actions/org";

/** Datos del consultorio y las preferencias que usa la grilla de la agenda. */
export function ClinicCard({ clinic }: { clinic: OrgSettingsDto["clinic"] }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [name, setName] = useState(clinic.name);
  const [taxId, setTaxId] = useState(clinic.taxId ?? "");
  const [email, setEmail] = useState(clinic.email ?? "");
  const [phone, setPhone] = useState(clinic.phone ?? "");
  const [timezone, setTimezone] = useState(clinic.timezone);
  const [slot, setSlot] = useState(String(clinic.defaultSlotMinutes));
  const [start, setStart] = useState(String(clinic.agendaStartHour));
  const [end, setEnd] = useState(String(clinic.agendaEndHour));
  const [reminders, setReminders] = useState(clinic.remindersEnabled);

  function submit() {
    startTransition(async () => {
      const result = await updateClinic({
        name: name.trim(),
        taxId: taxId.trim() || undefined,
        email: email.trim() || undefined,
        phone: phone.trim() || undefined,
        timezone: timezone.trim(),
        defaultSlotMinutes: Number(slot) || 30,
        agendaStartHour: Number(start) || 8,
        agendaEndHour: Number(end) || 20,
        remindersEnabled: reminders,
      });

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success("Datos del consultorio guardados.");
      router.refresh();
    });
  }

  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle className="text-base">Consultorio</CardTitle>
        <CardDescription>
          Estos datos salen en los consentimientos y en los recordatorios. La grilla de la agenda usa
          el horario y la duracion de turno.
        </CardDescription>
        <CardAction>
          <Button size="sm" onClick={submit} disabled={isPending || name.trim().length < 2}>
            {isPending && <Loader2 className="animate-spin" />}
            Guardar
          </Button>
        </CardAction>
      </CardHeader>

      <CardContent className="grid gap-4">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="grid gap-2 lg:col-span-2">
            <Label htmlFor="clinic-name">Nombre</Label>
            <Input id="clinic-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="clinic-tax">CUIT</Label>
            <Input id="clinic-tax" value={taxId} onChange={(e) => setTaxId(e.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="clinic-phone">Telefono</Label>
            <Input id="clinic-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <div className="grid gap-2 lg:col-span-2">
            <Label htmlFor="clinic-email">Email</Label>
            <Input
              id="clinic-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="grid gap-2 lg:col-span-2">
            <Label htmlFor="clinic-tz">Zona horaria</Label>
            <Input id="clinic-tz" value={timezone} onChange={(e) => setTimezone(e.target.value)} />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="grid gap-2">
            <Label htmlFor="clinic-slot">Duracion del turno (min)</Label>
            <Input
              id="clinic-slot"
              inputMode="numeric"
              value={slot}
              onChange={(e) => setSlot(e.target.value.replace(/[^\d]/g, ""))}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="clinic-start">La agenda abre a las</Label>
            <Input
              id="clinic-start"
              inputMode="numeric"
              value={start}
              onChange={(e) => setStart(e.target.value.replace(/[^\d]/g, ""))}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="clinic-end">y cierra a las</Label>
            <Input
              id="clinic-end"
              inputMode="numeric"
              value={end}
              onChange={(e) => setEnd(e.target.value.replace(/[^\d]/g, ""))}
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2">
          <div className="grid gap-0.5">
            <Label htmlFor="clinic-reminders" className="font-normal">
              Recordatorios automaticos
            </Label>
            <span className="text-muted-foreground text-xs">
              Si lo apagás, los turnos nuevos dejan de encolar avisos.
            </span>
          </div>
          <Switch id="clinic-reminders" checked={reminders} onCheckedChange={setReminders} />
        </div>
      </CardContent>
    </Card>
  );
}
