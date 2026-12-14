import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, Plus, Users } from "lucide-react";
import { PageHeader, EmptyState } from "@/components/page-header";
import { PatientsFilters } from "@/components/patients/patients-filters";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { age, formatDate, formatNumber, formatRelativeDay } from "@/lib/format";
import { patientFiltersSchema } from "@/lib/validations/patient";
import { listPatients } from "@/server/patients";
import { requirePermission } from "@/server/permissions";

export const metadata: Metadata = { title: "Pacientes" };

export default async function PatientsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePermission("pacientes");
  const raw = await searchParams;
  const filters = patientFiltersSchema.parse({
    q: typeof raw.q === "string" ? raw.q : undefined,
    page: typeof raw.page === "string" ? raw.page : 1,
    orderBy: typeof raw.orderBy === "string" ? raw.orderBy : "lastName",
    order: typeof raw.order === "string" ? raw.order : "asc",
  });

  const { items, total, page, pageCount } = await listPatients(filters);

  return (
    <>
      <PageHeader
        title="Pacientes"
        description={`${formatNumber(total)} ${total === 1 ? "paciente" : "pacientes"} en el consultorio.`}
        actions={
          <Button asChild>
            <Link href="/pacientes/nuevo">
              <Plus /> Nuevo paciente
            </Link>
          </Button>
        }
      />

      <div className="grid gap-4">
        <PatientsFilters defaultQuery={filters.q ?? ""} defaultOrder={filters.orderBy} />

        {items.length === 0 ? (
          <EmptyState
            icon={Users}
            title={filters.q ? "Sin resultados" : "Todavia no hay pacientes"}
            description={
              filters.q
                ? "Probá con otro apellido, documento o número de historia clínica."
                : "Creá el primer paciente para empezar a cargar su historia clínica."
            }
            action={
              !filters.q && (
                <Button asChild size="sm">
                  <Link href="/pacientes/nuevo">
                    <Plus /> Nuevo paciente
                  </Link>
                </Button>
              )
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
                  <TableHead>Cobertura</TableHead>
                  <TableHead>Contacto</TableHead>
                  <TableHead>Ultima visita</TableHead>
                  <TableHead>Proximo turno</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((patient) => {
                  const years = age(patient.birthDate);
                  return (
                    <TableRow key={patient.id} className="cursor-pointer">
                      <TableCell>
                        <Link href={`/pacientes/${patient.id}`} className="grid gap-0.5">
                          <span className="flex items-center gap-2 font-medium">
                            {patient.lastName}, {patient.firstName}
                            {patient.alerts > 0 && (
                              <span title={`${patient.alerts} alerta(s) medica(s)`}>
                                <AlertTriangle className="text-destructive size-3.5" />
                              </span>
                            )}
                          </span>
                          <span className="text-muted-foreground text-xs">HC {patient.recordNumber ?? "-"}</span>
                        </Link>
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {patient.docNumber ? `${patient.docType} ${patient.docNumber}` : "-"}
                      </TableCell>
                      <TableCell className="text-muted-foreground">{years !== null ? `${years} anos` : "-"}</TableCell>
                      <TableCell>
                        {patient.coverage ? (
                          <Badge variant="secondary">{patient.coverage}</Badge>
                        ) : (
                          <span className="text-muted-foreground">Particular</span>
                        )}
                      </TableCell>
                      <TableCell className="text-muted-foreground">{patient.mobile ?? patient.phone ?? "-"}</TableCell>
                      <TableCell className="text-muted-foreground">
                        {patient.lastVisit ? formatDate(patient.lastVisit) : "-"}
                      </TableCell>
                      <TableCell>
                        {patient.nextVisit ? (
                          <Badge variant="outline">{formatRelativeDay(patient.nextVisit)}</Badge>
                        ) : (
                          <span className="text-muted-foreground">-</span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Card>
        )}

        {pageCount > 1 && (
          <div className="flex items-center justify-between">
            <p className="text-muted-foreground text-sm">
              Pagina {page} de {pageCount}
            </p>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" asChild disabled={page <= 1}>
                <Link href={buildPageHref(raw, page - 1)}>Anterior</Link>
              </Button>
              <Button variant="outline" size="sm" asChild disabled={page >= pageCount}>
                <Link href={buildPageHref(raw, page + 1)}>Siguiente</Link>
              </Button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}

function buildPageHref(raw: Record<string, string | string[] | undefined>, page: number): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === "string" && key !== "page") search.set(key, value);
  }
  search.set("page", String(Math.max(1, page)));
  return `/pacientes?${search.toString()}`;
}
