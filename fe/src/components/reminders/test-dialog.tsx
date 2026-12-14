"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import type { ReminderTemplateDto } from "@odonto/be/contract";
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
import { Textarea } from "@/components/ui/textarea";
import { sendTestReminder } from "@/server/actions/reminders";

const FREE_TEXT = "__texto__";

/** Mensaje suelto para verificar que el proveedor este bien configurado. */
export function TestDialog({
  templates,
  open,
  onOpenChange,
}: {
  templates: ReminderTemplateDto[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Probar el envio</DialogTitle>
          <DialogDescription>
            Manda un mensaje suelto a tu propio celular para ver que todo este bien configurado.
          </DialogDescription>
        </DialogHeader>

        {open && <TestForm templates={templates} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function TestForm({
  templates,
  onDone,
}: {
  templates: ReminderTemplateDto[];
  onDone: () => void;
}) {
  const [isPending, startTransition] = useTransition();
  const [destination, setDestination] = useState("");
  const [templateId, setTemplateId] = useState(FREE_TEXT);
  const [body, setBody] = useState("Mensaje de prueba de Odonto.");

  function submit() {
    startTransition(async () => {
      const result = await sendTestReminder({
        destination: destination.trim(),
        body: body.trim(),
        templateId: templateId === FREE_TEXT ? undefined : templateId,
      });

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(`Mensaje aceptado por el proveedor (${result.data.providerMessageId}).`);
      onDone();
    });
  }

  return (
    <>
      <div className="grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor="test-destination">Celular</Label>
          <Input
            id="test-destination"
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
            placeholder="+54 9 11 1234-5678"
          />
          <span className="text-muted-foreground text-xs">
            Se normaliza solo: el 0 y el 15 sobran en el formato internacional.
          </span>
        </div>

        {templates.length > 0 && (
          <div className="grid gap-2">
            <Label htmlFor="test-template">Plantilla</Label>
            <Select value={templateId} onValueChange={setTemplateId}>
              <SelectTrigger id="test-template">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={FREE_TEXT}>Texto libre</SelectItem>
                {templates
                  .filter((template) => template.providerTemplate)
                  .map((template) => (
                    <SelectItem key={template.id} value={template.id}>
                      {template.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
        )}

        <div className="grid gap-2">
          <Label htmlFor="test-body">Mensaje</Label>
          <Textarea id="test-body" rows={3} value={body} onChange={(e) => setBody(e.target.value)} />
        </div>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={isPending}>
          Cancelar
        </Button>
        <Button type="button" onClick={submit} disabled={isPending || destination.trim().length < 6}>
          {isPending && <Loader2 className="animate-spin" />}
          Enviar
        </Button>
      </DialogFooter>
    </>
  );
}
