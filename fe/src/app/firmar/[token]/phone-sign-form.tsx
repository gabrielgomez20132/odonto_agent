"use client";

import { useState, useTransition } from "react";
import { CircleCheck, Loader2 } from "lucide-react";
import { SIGNER_RELATION_LABEL, signerRelations, type PublicConsentDto, type SignerRelation } from "@odonto/be/contract";
import { SignaturePad, type SignatureStroke } from "@/components/consents/signature-pad";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { signFromPhone } from "./actions";

export function PhoneSignForm({ token, consent }: { token: string; consent: PublicConsentDto }) {
  const [isPending, startTransition] = useTransition();
  const [signerName, setSignerName] = useState(consent.patientName.split(", ").reverse().join(" "));
  const [signerDocument, setSignerDocument] = useState("");
  const [signerRelation, setSignerRelation] = useState<SignerRelation>("paciente");
  const [signature, setSignature] = useState<SignatureStroke[]>([]);
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const points = signature.reduce((total, stroke) => total + stroke.length, 0);
  const canSign = accepted && points >= 8 && signerName.trim().length >= 3 && signerDocument.trim().length >= 4;

  function submit() {
    setError(null);
    startTransition(async () => {
      const result = await signFromPhone(token, {
        signerName: signerName.trim(),
        signerDocument: signerDocument.trim(),
        signerRelation,
        signature,
      });
      if (result.ok) setDone(true);
      else setError(result.error);
    });
  }

  if (done) {
    return (
      <div className="mx-auto flex min-h-svh max-w-md flex-col items-center justify-center gap-3 p-6 text-center">
        <CircleCheck className="size-16 text-emerald-600" />
        <h1 className="text-xl font-semibold">¡Listo, firmaste!</h1>
        <p className="text-muted-foreground text-sm">
          Tu consentimiento quedó archivado en tu historia en {consent.clinicName}. Ya podés cerrar esta página.
        </p>
      </div>
    );
  }

  return (
    <main className="mx-auto grid max-w-xl gap-5 p-4 pb-10">
      <header className="grid gap-1 pt-2">
        <p className="text-muted-foreground text-xs font-medium uppercase tracking-wide">{consent.clinicName}</p>
        <h1 className="text-xl leading-tight font-semibold">{consent.title}</h1>
        <p className="text-muted-foreground text-sm">
          Leelo con calma y firmá al final. Si tenés dudas, preguntale al profesional antes de firmar.
        </p>
      </header>

      <article className="grid gap-3 rounded-lg border p-4 text-sm leading-relaxed">
        {consent.body.split(/\n{2,}/).map((block, index) => (
          <p key={index} className="whitespace-pre-line">
            {block}
          </p>
        ))}
        {consent.footer && <p className="text-muted-foreground border-t pt-3 text-xs italic whitespace-pre-line">{consent.footer}</p>}
      </article>

      <section className="grid gap-3">
        <div className="grid gap-2">
          <Label htmlFor="name">Nombre de quien firma</Label>
          <Input id="name" value={signerName} onChange={(e) => setSignerName(e.target.value)} autoComplete="name" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-2">
            <Label htmlFor="doc">Documento</Label>
            <Input id="doc" inputMode="numeric" value={signerDocument} onChange={(e) => setSignerDocument(e.target.value)} placeholder="DNI" />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="relation">En carácter de</Label>
            <Select value={signerRelation} onValueChange={(v) => setSignerRelation(v as SignerRelation)}>
              <SelectTrigger id="relation">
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
          <Label>Tu firma</Label>
          <SignaturePad onChange={setSignature} disabled={isPending} />
        </div>

        <label className="flex items-start gap-3 rounded-lg border px-3 py-3 text-sm">
          <Checkbox checked={accepted} onCheckedChange={(v) => setAccepted(v === true)} aria-label="Confirmación de lectura" />
          <span>Leí el texto, pude hacer las preguntas que quise y presto mi consentimiento.</span>
        </label>

        {error && <p className="text-destructive text-sm">{error}</p>}

        <Button size="lg" onClick={submit} disabled={isPending || !canSign}>
          {isPending && <Loader2 className="animate-spin" />}
          Firmar
        </Button>
      </section>
    </main>
  );
}
