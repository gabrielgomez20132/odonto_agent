import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { PracticesManager } from "@/components/catalog/practices-manager";
import { Button } from "@/components/ui/button";
import { getPractices } from "@/server/catalog";
import { requirePermission } from "@/server/permissions";

export const metadata: Metadata = { title: "Nomenclador" };

export default async function NomencladorPage() {
  await requirePermission("configuracion");
  const practices = await getPractices({ includeInactive: true });

  return (
    <>
      <PageHeader
        title="Nomenclador"
        description="Las practicas que ofrece el consultorio, con su duracion y su arancel."
        actions={
          <>
            <Button variant="outline" asChild>
              <Link href="/configuracion/coberturas">
                <ShieldCheck /> Coberturas
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/configuracion">
                <ArrowLeft /> Volver
              </Link>
            </Button>
          </>
        }
      />

      <PracticesManager practices={practices} />
    </>
  );
}
