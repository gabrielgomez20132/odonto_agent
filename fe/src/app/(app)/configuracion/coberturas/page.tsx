import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ListOrdered } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { CoveragesManager } from "@/components/catalog/coverages-manager";
import { Button } from "@/components/ui/button";
import { getInsurers } from "@/server/catalog";
import { requirePermission } from "@/server/permissions";

export const metadata: Metadata = { title: "Coberturas" };

export default async function CoberturasPage() {
  await requirePermission("configuracion");
  const insurers = await getInsurers(true);

  return (
    <>
      <PageHeader
        title="Obras sociales y aranceles"
        description="Lo que reconoce cada plan y cuanto queda de coseguro para el paciente."
        actions={
          <>
            <Button variant="outline" asChild>
              <Link href="/configuracion/nomenclador">
                <ListOrdered /> Nomenclador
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

      <CoveragesManager insurers={insurers} />
    </>
  );
}
