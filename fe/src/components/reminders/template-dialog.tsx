"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import {
  REMINDER_CHANNEL_LABEL,
  REMINDER_VARIABLES,
  reminderChannels,
  type ReminderChannel,
  type ReminderTemplateDto,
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { createReminderTemplate, updateReminderTemplate } from "@/server/actions/reminders";

/** Cuanto antes del turno sale el aviso. */
const OFFSETS = [
  { value: "10080", label: "1 semana antes" },
  { value: "4320", label: "3 dias antes" },
  { value: "2880", label: "2 dias antes" },
  { value: "1440", label: "1 dia antes" },
  { value: "360", label: "6 horas antes" },
  { value: "180", label: "3 horas antes" },
  { value: "60", label: "1 hora antes" },
];

export function TemplateDialog({
  template,
  onOpenChange,
}: {
  template: ReminderTemplateDto | "nueva" | null;
  onOpenChange: (open: boolean) => void;
}) {
  const isNew = template === "nueva";

  return (
    <Dialog open={template !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{isNew ? "Nueva plantilla" : "Editar plantilla"}</DialogTitle>
          <DialogDescription>
            El mensaje se arma con los datos del turno al momento de encolarlo.
          </DialogDescription>
        </DialogHeader>

        {template !== null && (
          <TemplateForm template={isNew ? null : template} onDone={() => onOpenChange(false)} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function TemplateForm({
  template,
  onDone,
}: {
  template: ReminderTemplateDto | null;
  onDone: () => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [name, setName] = useState(template?.name ?? "");
  const [channel, setChannel] = useState<ReminderChannel>(template?.channel ?? "whatsapp");
  const [offset, setOffset] = useState(String(template?.offsetMinutes ?? 1440));
  const [body, setBody] = useState(template?.body ?? "");
  const [allowsReply, setAllowsReply] = useState(template?.allowsReply ?? true);
  const [providerTemplate, setProviderTemplate] = useState(template?.providerTemplate ?? "");
  const [providerLanguage, setProviderLanguage] = useState(template?.providerLanguage ?? "es_AR");
  const [providerVariables, setProviderVariables] = useState(
    (template?.providerVariables ?? ["paciente", "fecha", "hora"]).join(", "),
  );
  const [isActive, setIsActive] = useState(template?.isActive ?? true);

  function submit() {
    startTransition(async () => {
      const values = {
        name: name.trim(),
        channel,
        body: body.trim(),
        offsetMinutes: Number(offset) || 1440,
        allowsReply,
        providerTemplate: providerTemplate.trim() || undefined,
        providerLanguage: providerLanguage.trim() || "es_AR",
        providerVariables: providerVariables
          .split(",")
          .map((value) => value.trim())
          .filter(Boolean),
        isActive,
      };

      const result = template
        ? await updateReminderTemplate(template.id, values)
        : await createReminderTemplate(values);

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(template ? "Plantilla guardada." : "Plantilla creada.");
      onDone();
      router.refresh();
    });
  }

  return (
    <>
      <div className="grid gap-4">
        <div className="grid gap-4 sm:grid-cols-[1fr_10rem_12rem]">
          <div className="grid gap-2">
            <Label htmlFor="template-name">Nombre</Label>
            <Input
              id="template-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Recordatorio 1 dia antes"
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="template-channel">Canal</Label>
            <Select value={channel} onValueChange={(v) => setChannel(v as ReminderChannel)}>
              <SelectTrigger id="template-channel">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {reminderChannels.map((option) => (
                  <SelectItem key={option} value={option}>
                    {REMINDER_CHANNEL_LABEL[option]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="template-offset">Cuando sale</Label>
            <Select value={offset} onValueChange={setOffset}>
              <SelectTrigger id="template-offset">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {OFFSETS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="grid gap-2">
          <Label htmlFor="template-body">Mensaje</Label>
          <Textarea
            id="template-body"
            rows={4}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Hola {{paciente}}! Te esperamos el {{fecha}} a las {{hora}}."
          />
          <div className="flex flex-wrap gap-1.5">
            {REMINDER_VARIABLES.map((variable) => (
              <button
                key={variable.token}
                type="button"
                title={variable.label}
                className="bg-muted hover:bg-accent rounded px-2 py-1 font-mono text-[11px]"
                onClick={() => setBody((current) => `${current}${variable.token}`)}
              >
                {variable.token}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2">
          <div className="grid gap-0.5">
            <Label htmlFor="template-reply" className="font-normal">
              El paciente puede responder
            </Label>
            <span className="text-muted-foreground text-xs">
              Un &quot;si&quot; confirma el turno y un &quot;no&quot; lo cancela solo.
            </span>
          </div>
          <Switch id="template-reply" checked={allowsReply} onCheckedChange={setAllowsReply} />
        </div>

        <fieldset className="grid gap-4 rounded-lg border p-4">
          <legend className="px-1 text-sm font-medium">Plantilla aprobada en WhatsApp</legend>
          <p className="text-muted-foreground -mt-2 text-xs">
            WhatsApp no deja mandar texto libre a alguien que no escribió en las ultimas 24 horas,
            asi que un recordatorio de turno tiene que salir como plantilla aprobada. Cargá acá el
            nombre que le pusiste en Meta y el orden de sus variables.
          </p>

          <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
            <div className="grid gap-2">
              <Label htmlFor="provider-template">Nombre en Meta</Label>
              <Input
                id="provider-template"
                value={providerTemplate}
                onChange={(e) => setProviderTemplate(e.target.value)}
                placeholder="recordatorio_turno_48h"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="provider-language">Idioma</Label>
              <Input
                id="provider-language"
                value={providerLanguage}
                onChange={(e) => setProviderLanguage(e.target.value)}
              />
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="provider-variables">Orden de las variables</Label>
            <Input
              id="provider-variables"
              value={providerVariables}
              onChange={(e) => setProviderVariables(e.target.value)}
              placeholder="paciente, fecha, hora"
            />
            <span className="text-muted-foreground text-xs">
              Separadas por coma, en el mismo orden que los {"{{1}}"}, {"{{2}}"}... de Meta.
            </span>
          </div>
        </fieldset>

        <div className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2">
          <div className="grid gap-0.5">
            <Label htmlFor="template-active" className="font-normal">
              Activa
            </Label>
            <span className="text-muted-foreground text-xs">
              Si la apagás, deja de encolarse en los turnos nuevos.
            </span>
          </div>
          <Switch id="template-active" checked={isActive} onCheckedChange={setIsActive} />
        </div>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={isPending}>
          Cancelar
        </Button>
        <Button
          type="button"
          onClick={submit}
          disabled={isPending || name.trim().length < 3 || body.trim().length < 10}
        >
          {isPending && <Loader2 className="animate-spin" />}
          Guardar
        </Button>
      </DialogFooter>
    </>
  );
}
