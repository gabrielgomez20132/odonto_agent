"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import type { ConsentDto, ConsentTemplateDto, TreatmentPlanSummaryDto } from "@odonto/be/contract";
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
import { createConsent } from "@/server/actions/consents";

const FREE_TEXT = "__libre__";
const NO_PLAN = "__sin_plan__";

/**
 * Emite el consentimiento. El texto se resuelve en el servidor (los {{datos}}
 * del paciente, del profesional y del plan) y queda congelado en el documento.
 */
export function ConsentDialog({
  patientId,
  templates,
  plans,
  open,
  onOpenChange,
  onCreated,
}: {
  patientId: string;
  templates: ConsentTemplateDto[];
  plans: TreatmentPlanSummaryDto[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (consent: ConsentDto) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Emitir consentimiento</DialogTitle>
          <DialogDescription>
            Se prepara el texto con los datos del paciente. Despues lo firma en pantalla.
          </DialogDescription>
        </DialogHeader>

        {open && (
          <ConsentForm
            patientId={patientId}
            templates={templates}
            plans={plans}
            onDone={onOpenChange}
            onCreated={onCreated}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ConsentForm({
  patientId,
  templates,
  plans,
  onDone,
  onCreated,
}: {
  patientId: string;
  templates: ConsentTemplateDto[];
  plans: TreatmentPlanSummaryDto[];
  onDone: (open: boolean) => void;
  onCreated: (consent: ConsentDto) => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [templateId, setTemplateId] = useState(templates[0]?.id ?? FREE_TEXT);
  const [planId, setPlanId] = useState(NO_PLAN);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [notes, setNotes] = useState("");

  const isFreeText = templateId === FREE_TEXT;

  function submit() {
    startTransition(async () => {
      const result = await createConsent(patientId, {
        templateId: isFreeText ? undefined : templateId,
        treatmentPlanId: planId === NO_PLAN ? undefined : planId,
        title: isFreeText ? title.trim() : undefined,
        body: isFreeText ? body.trim() : undefined,
        notes: notes.trim() || undefined,
      });

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success("Consentimiento listo para firmar.");
      onDone(false);
      onCreated(result.data);
      router.refresh();
    });
  }

  return (
    <>
      <div className="grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor="template">Plantilla</Label>
          <Select value={templateId} onValueChange={setTemplateId}>
            <SelectTrigger id="template">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {templates.map((template) => (
                <SelectItem key={template.id} value={template.id}>
                  {template.title}
                </SelectItem>
              ))}
              <SelectItem value={FREE_TEXT}>Escribir un texto propio</SelectItem>
            </SelectContent>
          </Select>
          {!isFreeText && (
            <p className="text-muted-foreground text-xs">
              Version {templates.find((t) => t.id === templateId)?.version ?? 1} de la plantilla. El texto
              queda guardado tal cual se lo mostras al paciente.
            </p>
          )}
        </div>

        {isFreeText && (
          <>
            <div className="grid gap-2">
              <Label htmlFor="consent-title">Titulo</Label>
              <Input
                id="consent-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Consentimiento para..."
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="consent-body">Texto</Label>
              <Textarea
                id="consent-body"
                rows={8}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Podés usar {{paciente}}, {{documento}}, {{profesional}}, {{fecha}}..."
              />
            </div>
          </>
        )}

        {plans.length > 0 && (
          <div className="grid gap-2">
            <Label htmlFor="consent-plan">Plan de tratamiento</Label>
            <Select value={planId} onValueChange={setPlanId}>
              <SelectTrigger id="consent-plan">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_PLAN}>Sin plan asociado</SelectItem>
                {plans.map((plan) => (
                  <SelectItem key={plan.id} value={plan.id}>
                    {plan.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-muted-foreground text-xs">
              Si lo asociás, el texto lista las practicas y el importe a cargo del paciente.
            </p>
          </div>
        )}

        <div className="grid gap-2">
          <Label htmlFor="consent-notes">Notas internas</Label>
          <Textarea
            id="consent-notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="No se imprime en el documento."
          />
        </div>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={() => onDone(false)} disabled={isPending}>
          Cancelar
        </Button>
        <Button
          type="button"
          onClick={submit}
          disabled={isPending || (isFreeText && (title.trim().length < 4 || body.trim().length < 20))}
        >
          {isPending && <Loader2 className="animate-spin" />}
          Preparar para firmar
        </Button>
      </DialogFooter>
    </>
  );
}
