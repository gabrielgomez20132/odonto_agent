import type { Metadata } from "next";
import { CircleAlert, CircleCheck } from "lucide-react";
import { getPublicConsent } from "@/server/public-consent";
import { PhoneSignForm } from "./phone-sign-form";

export const metadata: Metadata = { title: "Firmar consentimiento", robots: { index: false, follow: false } };

function Notice({ tone, title, text }: { tone: "ok" | "warn"; title: string; text: string }) {
  const Icon = tone === "ok" ? CircleCheck : CircleAlert;
  return (
    <div className="mx-auto flex min-h-svh max-w-md flex-col items-center justify-center gap-3 p-6 text-center">
      <Icon className={tone === "ok" ? "size-14 text-emerald-600" : "size-14 text-amber-600"} />
      <h1 className="text-xl font-semibold">{title}</h1>
      <p className="text-muted-foreground text-sm">{text}</p>
    </div>
  );
}

/**
 * Pagina publica que abre el paciente al escanear el QR. No tiene menu ni
 * sesion: solo el documento y el recuadro de firma.
 */
export default async function SignFromPhonePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const consent = await getPublicConsent(token);

  if (!consent) {
    return (
      <Notice
        tone="warn"
        title="Este enlace no es válido"
        text="Puede que ya se haya usado o que se haya escrito mal. Pedile al consultorio que genere uno nuevo."
      />
    );
  }

  if (consent.status === "firmado") {
    return <Notice tone="ok" title="Ya firmaste este consentimiento" text={`Quedó archivado en tu historia en ${consent.clinicName}. Gracias.`} />;
  }
  if (consent.status === "vencido") {
    return <Notice tone="warn" title="El enlace venció" text="Por seguridad el código dura pocos minutos. Pedile al consultorio que genere uno nuevo." />;
  }
  if (consent.status === "anulado") {
    return <Notice tone="warn" title="Este consentimiento fue anulado" text="Consultá en el consultorio." />;
  }

  return <PhoneSignForm token={token} consent={consent} />;
}
