"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import {
  SIGNER_RELATION_LABEL,
  signerRelations,
  type ConsentDto,
  type SignerRelation,
} from "@odonto/be/contract";
import { Button } from "@/components/ui/button";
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
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SignaturePad, type SignatureStroke } from "./signature-pad";
import { signConsent } from "@/server/actions/consents";

/**
 * Firma en el consultorio: el paciente lee el texto en la pantalla y firma
 * abajo. Al confirmar se arma el PDF y queda archivado en su historia con la
 * fecha, la hora y la IP desde donde se firmo.
 */
export function SignDialog({
  consent,
  onOpenChange,
}: {
  consent: ConsentDto | null;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={consent !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] gap-4 overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{consent?.title ?? "Firmar consentimiento"}</DialogTitle>
          <DialogDescription>
            Leelo con el paciente y pedile que firme en el recuadro.
          </DialogDescription>
        </DialogHeader>

        {consent && <SignForm consent={consent} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function SignForm({ consent, onDone }: { consent: ConsentDto; onDone: () => void }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [signerName, setSignerName] = useState(consent.patientName.split(", ").reverse().join(" "));
  const [signerDocument, setSignerDocument] = useState("");
  const [signerRelation, setSignerRelation] = useState<SignerRelation>("paciente");
  const [signature, setSignature] = useState<SignatureStroke[]>([]);
  const [accepted, setAccepted] = useState(false);

  const points = signature.reduce((total, stroke) => total + stroke.length, 0);
  const canSign = accepted && points >= 8 && signerName.trim().length >= 3 && signerDocument.trim().length >= 4;

  function submit() {
    startTransition(async () => {
      const result = await signConsent(consent.patientId, consent.id, {
        signerName: signerName.trim(),
        signerDocument: signerDocument.trim(),
        signerRelation,
        signature,
      });

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success("Consentimiento firmado y archivado.");
      onDone();
      router.refresh();
    });
  }

  return (
    <>
      <ScrollArea className="h-56 rounded-lg border">
        <div className="grid gap-3 p-4 text-sm">
          {consent.body.split(/\n{2,}/).map((block, index) => (
            <p key={index} className="whitespace-pre-line">
              {block}
            </p>
          ))}
          {consent.footer && (
            <p className="text-muted-foreground border-t pt-3 text-xs italic whitespace-pre-line">
              {consent.footer}
            </p>
          )}
        </div>
      </ScrollArea>

      <div className="grid gap-3 sm:grid-cols-4">
        <div className="grid gap-2 sm:col-span-2">
          <Label htmlFor="signer-name">Nombre de quien firma</Label>
          <Input id="signer-name" value={signerName} onChange={(e) => setSignerName(e.target.value)} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="signer-doc">Documento</Label>
          <Input
            id="signer-doc"
            value={signerDocument}
            onChange={(e) => setSignerDocument(e.target.value)}
            placeholder="DNI"
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="signer-relation">En caracter de</Label>
          <Select value={signerRelation} onValueChange={(v) => setSignerRelation(v as SignerRelation)}>
            <SelectTrigger id="signer-relation">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {signerRelations.map((relation) => (
                <SelectItem key={relation} value={relation}>
                  {SIGNER_RELATION_LABEL[relation]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid gap-2">
        <Label>Firma manuscrita</Label>
        <SignaturePad onChange={setSignature} disabled={isPending} />
      </div>

      <label className="flex items-start gap-3 rounded-lg border px-3 py-3 text-sm">
        <Checkbox
          checked={accepted}
          onCheckedChange={(value) => setAccepted(value === true)}
          aria-label="Confirmacion de lectura"
        />
        <span>
          El paciente leyo el texto, hizo las preguntas que quiso y presta su consentimiento. Queda
          registrada la fecha, la hora y el dispositivo desde donde se firmo.
        </span>
      </label>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={isPending}>
          Cancelar
        </Button>
        <Button type="button" onClick={submit} disabled={isPending || !canSign}>
          {isPending && <Loader2 className="animate-spin" />}
          Firmar y archivar
        </Button>
      </DialogFooter>
    </>
  );
}
