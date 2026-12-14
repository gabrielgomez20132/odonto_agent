import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { CashDay } from "@/components/cash/cash-day";
import { getCashDay } from "@/server/cash";
import { getActiveLocation } from "@/server/clinic";
import { hasRole, requireUser } from "@/server/session";
import { requirePermission } from "@/server/permissions";

export const metadata: Metadata = { title: "Caja" };

export default async function CajaPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; locationId?: string }>;
}) {
  await requirePermission("caja");
  const user = await requireUser();
  const params = await searchParams;

  // Sin sede en la URL, se arranca por la que esta activa en el encabezado:
  // es la caja que la persona tiene adelante.
  const activa = await getActiveLocation();
  const locationId = params.locationId ?? activa?.id;

  const day = await getCashDay({ date: params.date, locationId });

  return (
    <>
      <PageHeader
        title="Caja"
        description="Lo que entro en el dia, por medio de pago, y el cierre por sede."
      />
      <CashDay day={day} canReopen={hasRole(user, "admin")} />
    </>
  );
}
