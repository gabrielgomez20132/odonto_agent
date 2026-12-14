"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Ban, Eye, FileSignature, FileText, Loader2, Plus, Trash2 } from "lucide-react";
import {
  CONSENT_STATUS_LABEL,
  SIGNER_RELATION_LABEL,
  type ConsentDto,
  type ConsentSummaryDto,
  type ConsentTemplateDto,
  type TreatmentPlanSummaryDto,
} from "@odonto/be/contract";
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
import { Textarea } from "@/components/ui/textarea";
import { formatDateTime } from "@/lib/format";
import { deleteConsent, fetchConsent, revokeConsent } from "@/server/actions/consents";
import { ConsentDialog } from "./consent-dialog";
import { SignDialog } from "./sign-dialog";
import { SignaturePreview } from "./signature-pad";

const STATUS_VARIANT = {
  pendiente: "warning",
  firmado: "success",
  anulado: "destructive",
} as const;

/**
 * Consentimientos del paciente: emitir, firmar en pantalla, ver el PDF
 * archivado y anular. Lo firmado no se edita ni se borra nunca.
 */
export function ConsentsPanel({
  patientId,
  consents,
  templates,
  plans,
}: {
  patientId: string;
  consents: ConsentSummaryDto[];
  templates: ConsentTemplateDto[];
  plans: TreatmentPlanSummaryDto[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [creating, setCreating] = useState(false);
  const [signing, setSigning] = useState<ConsentDto | null>(null);
  const [viewing, setViewing] = useState<ConsentDto | null>(null);
  const [revoking, setRevoking] = useState<ConsentSummaryDto | null>(null);

  function open(consent: ConsentSummaryDto, mode: "firmar" | "ver") {
    startTransition(async () => {
      const result = await fetchConsent(consent.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      if (mode === "firmar") setSigning(result.data);
      else setViewing(result.data);
    });
  }

  function remove(consent: ConsentSummaryDto) {
    startTransition(async () => {
      const result = await deleteConsent(patientId, consent.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Consentimiento borrado.");
      router.refresh();
    });
  }

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Consentimientos</CardTitle>
          <CardDescription>
            El paciente firma en pantalla y el PDF queda archivado en su historia.
          </CardDescription>
          <CardAction>
            <Button size="sm" onClick={() => setCreating(true)}>
              <Plus /> Emitir
            </Button>
          </CardAction>
        </CardHeader>

        <CardContent className="grid gap-3">
          {consents.length === 0 && (
            <p className="text-muted-foreground rounded-lg border border-dashed px-4 py-10 text-center text-sm">
              Todavia no se emitio ningun consentimiento para este paciente.
            </p>
          )}

          {consents.map((consent) => (
            <article key={consent.id} className="rounded-lg border p-4">
              <header className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{consent.title}</span>
                <Badge variant={STATUS_VARIANT[consent.status]}>{CONSENT_STATUS_LABEL[consent.status]}</Badge>
                {consent.templateCode && (
                  <Badge variant="outline" className="text-[10px]">
                    {consent.templateCode}
                    {consent.templateVersion ? ` v${consent.templateVersion}` : ""}
                  </Badge>
                )}
                <time className="text-muted-foreground ml-auto text-xs">
                  {formatDateTime(consent.signedAt ?? consent.createdAt)}
                </time>
              </header>

              <p className="text-muted-foreground mt-1 text-sm">
                {consent.status === "firmado"
                  ? `Firmado por ${consent.signerName} (${consent.signerDocument})`
                  : consent.status === "anulado"
                    ? `Anulado: ${consent.revokeReason}`
                    : "Pendiente de firma"}
                {consent.treatmentPlanName ? ` · ${consent.treatmentPlanName}` : ""}
              </p>

              <div className="mt-3 flex flex-wrap gap-2">
                {consent.status === "pendiente" && (
                  <Button size="sm" onClick={() => open(consent, "firmar")} disabled={isPending}>
                    <FileSignature /> Firmar
                  </Button>
                )}
                {consent.status !== "pendiente" && (
                  <>
                    <Button size="sm" variant="outline" onClick={() => open(consent, "ver")} disabled={isPending}>
                      <Eye /> Ver
                    </Button>
                    <Button size="sm" variant="outline" asChild>
                      <a href={`/api/consentimientos/${consent.id}/pdf`} target="_blank" rel="noreferrer">
                        <FileText /> PDF
                      </a>
                    </Button>
                  </>
                )}
                {consent.status !== "anulado" && (
                  <Button size="sm" variant="ghost" onClick={() => setRevoking(consent)} disabled={isPending}>
                    <Ban /> Anular
                  </Button>
                )}
                {consent.status === "pendiente" && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive"
                    onClick={() => remove(consent)}
                    disabled={isPending}
                  >
                    <Trash2 /> Borrar
                  </Button>
                )}
              </div>
            </article>
          ))}
        </CardContent>
      </Card>

      <ConsentDialog
        patientId={patientId}
        templates={templates}
        plans={plans}
        open={creating}
        onOpenChange={setCreating}
        onCreated={setSigning}
      />

      <SignDialog consent={signing} onOpenChange={() => setSigning(null)} />

      <ViewDialog consent={viewing} onOpenChange={() => setViewing(null)} />

      <RevokeDialog
        patientId={patientId}
        consent={revoking}
        onOpenChange={() => setRevoking(null)}
      />
    </>
  );
}

/** El consentimiento tal cual se firmo, con la firma y el sello de tiempo. */
function ViewDialog({
  consent,
  onOpenChange,
}: {
  consent: ConsentDto | null;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={consent !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{consent?.title}</DialogTitle>
          <DialogDescription>
            {consent?.signedAt
              ? `Firmado el ${formatDateTime(consent.signedAt)}${consent.signedIp ? ` desde ${consent.signedIp}` : ""}`
              : "Sin firmar"}
          </DialogDescription>
        </DialogHeader>

        {consent && (
          <div className="grid gap-4 text-sm">
            <div className="grid gap-3">
              {consent.body.split(/\n{2,}/).map((block, index) => (
                <p key={index} className="whitespace-pre-line">
                  {block}
                </p>
              ))}
            </div>

            {consent.footer && (
              <p className="text-muted-foreground border-t pt-3 text-xs italic">{consent.footer}</p>
            )}

            {consent.signature && (
              <div className="grid gap-1 border-t pt-4">
                <SignaturePreview strokes={consent.signature} />
                <span className="font-medium">
                  {consent.signerName} — {consent.signerDocument}
                </span>
                <span className="text-muted-foreground text-xs">
                  {SIGNER_RELATION_LABEL[consent.signerRelation as keyof typeof SIGNER_RELATION_LABEL] ??
                    consent.signerRelation}
                </span>
              </div>
            )}

            {consent.revokedAt && (
              <p className="text-destructive border-t pt-3 text-xs">
                Anulado el {formatDateTime(consent.revokedAt)}: {consent.revokeReason}
              </p>
            )}
          </div>
        )}

        <DialogFooter>
          {consent?.status === "firmado" && (
            <Button variant="outline" asChild>
              <a href={`/api/consentimientos/${consent.id}/pdf`} target="_blank" rel="noreferrer">
                <FileText /> Abrir PDF
              </a>
            </Button>
          )}
          <Button onClick={() => onOpenChange(false)}>Cerrar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RevokeDialog({
  patientId,
  consent,
  onOpenChange,
}: {
  patientId: string;
  consent: ConsentSummaryDto | null;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={consent !== null} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Anular consentimiento</DialogTitle>
          <DialogDescription>
            El documento firmado sigue archivado: es la prueba de lo que se firmo. Queda marcado como
            anulado con el motivo.
          </DialogDescription>
        </DialogHeader>

        {consent && (
          <RevokeForm patientId={patientId} consentId={consent.id} onDone={() => onOpenChange(false)} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function RevokeForm({
  patientId,
  consentId,
  onDone,
}: {
  patientId: string;
  consentId: string;
  onDone: () => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [reason, setReason] = useState("");

  function submit() {
    startTransition(async () => {
      const result = await revokeConsent(patientId, consentId, { reason: reason.trim() });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Consentimiento anulado.");
      onDone();
      router.refresh();
    });
  }

  return (
    <>
      <Textarea
        rows={3}
        autoFocus
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Por que se anula"
      />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={isPending}>
          Cancelar
        </Button>
        <Button
          type="button"
          variant="destructive"
          onClick={submit}
          disabled={isPending || reason.trim().length < 4}
        >
          {isPending && <Loader2 className="animate-spin" />}
          Anular
        </Button>
      </DialogFooter>
    </>
  );
}
