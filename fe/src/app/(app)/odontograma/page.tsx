import type { Metadata } from "next";
import Link from "next/link";
import { SmilePlus } from "lucide-react";
import { PageHeader, EmptyState } from "@/components/page-header";
import { PatientsFilters } from "@/components/patients/patients-filters";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { age, formatDate } from "@/lib/format";
import { patientFiltersSchema } from "@/lib/validations/patient";
import { listPatients } from "@/server/patients";
import { requirePermission } from "@/server/permissions";

export const metadata: Metadata = { title: "Odontograma" };

export default async function OdontogramIndexPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePermission("odontograma");
  const raw = await searchParams;
  const filters = patientFiltersSchema.parse({
    q: typeof raw.q === "string" ? raw.q : undefined,
    page: typeof raw.page === "string" ? raw.page : 1,
    perPage: 15,
  });

  const { items } = await listPatients(filters);

  return (
    <>
      <PageHeader
        title="Odontograma"
        description="El estado de las piezas es propio de cada historia clinica: elegi un paciente para abrirlo."
      />

      <div className="grid gap-4">
        <PatientsFilters defaultQuery={filters.q ?? ""} defaultOrder={filters.orderBy} />

        {items.length === 0 ? (
          <EmptyState
            icon={SmilePlus}
            title="Sin pacientes"
            description="Crea un paciente para poder cargar su odontograma."
            action={
              <Button asChild size="sm">
                <Link href="/pacientes/nuevo">Nuevo paciente</Link>
              </Button>
            }
          />
        ) : (
          <Card className="py-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Paciente</TableHead>
                  <TableHead>Documento</TableHead>
                  <TableHead>Edad</TableHead>
                  <TableHead>Ultima visita</TableHead>
                  <TableHead className="text-right">Odontograma</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((patient) => {
                  const years = age(patient.birthDate);
                  return (
                    <TableRow key={patient.id}>
                      <TableCell className="font-medium">
                        {patient.lastName}, {patient.firstName}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {patient.docNumber ? `${patient.docType} ${patient.docNumber}` : "-"}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {years !== null ? `${years} anos` : "-"}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {patient.lastVisit ? formatDate(patient.lastVisit) : "-"}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button size="sm" variant="outline" asChild>
                          <Link href={`/odontograma/${patient.id}`}>
                            <SmilePlus /> Abrir
                          </Link>
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Card>
        )}
      </div>
    </>
  );
}
