import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { TemplatesManager } from "@/components/consents/templates-manager";
import { Button } from "@/components/ui/button";
import { getConsentTemplates } from "@/server/consents";
import { requireRole } from "@/server/session";

export const metadata: Metadata = { title: "Consentimientos" };

export default async function ConsentTemplatesPage() {
  await requireRole("admin");
  const templates = await getConsentTemplates(true);

  return (
    <>
      <PageHeader
        title="Consentimientos informados"
        description="El texto que firma el paciente en pantalla antes de cada tratamiento."
        actions={
          <Button variant="outline" asChild>
            <Link href="/configuracion">
              <ArrowLeft /> Volver
            </Link>
          </Button>
        }
      />

      <TemplatesManager templates={templates} />
    </>
  );
}
