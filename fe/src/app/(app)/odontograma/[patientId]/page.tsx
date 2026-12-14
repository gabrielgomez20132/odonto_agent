import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarPlus, Images } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { OdontogramShell } from "@/components/odontogram/odontogram-shell";
import { Button } from "@/components/ui/button";
import { age, displayName } from "@/lib/format";
import { getClinicContext } from "@/server/clinic";
import { getOdontogram, getPerioExam, getPerioExams } from "@/server/odontogram";
import { getPatient } from "@/server/patients";
import { requirePermission } from "@/server/permissions";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ patientId: string }>;
}): Promise<Metadata> {
  const { patientId } = await params;
  const patient = await getPatient(patientId);
  return { title: patient ? `Odontograma de ${displayName(patient)}` : "Odontograma" };
}

export default async function OdontogramPage({
  params,
  searchParams,
}: {
  params: Promise<{ patientId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePermission("odontograma");
  const [{ patientId }, query] = await Promise.all([params, searchParams]);

  const patient = await getPatient(patientId);
  if (!patient) notFound();

  const [odontogram, perioExams, context] = await Promise.all([
    getOdontogram(patientId),
    getPerioExams(patientId),
    getClinicContext(),
  ]);

  // El relevamiento que se muestra: el pedido por la URL o el mas reciente.
  const requested = typeof query.perio === "string" ? query.perio : undefined;
  const examId = requested ?? perioExams[0]?.id;
  const selectedExam = examId ? await getPerioExam(examId).catch(() => null) : null;

  const years = age(patient.birthDate);

  return (
    <>
      <PageHeader
        title={`Odontograma de ${displayName(patient)}`}
        description={[
          `HC ${patient.recordNumber ?? "-"}`,
          years !== null ? `${years} anos` : null,
          `${odontogram.findings.length} registros`,
        ]
          .filter(Boolean)
          .join("  ·  ")}
        actions={
          <>
            <Button variant="outline" asChild>
              <Link href={`/pacientes/${patient.id}`}>
                <ArrowLeft /> Volver a la ficha
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href={`/imagenes?paciente=${patient.id}`}>
                <Images /> Imagenes
              </Link>
            </Button>
            <Button asChild>
              <Link href={`/agenda?paciente=${patient.id}`}>
                <CalendarPlus /> Dar turno
              </Link>
            </Button>
          </>
        }
      />

      <OdontogramShell
        patientId={patient.id}
        odontogram={odontogram}
        perioExams={perioExams}
        selectedExam={selectedExam}
        practices={context.practices.map((p) => ({
          id: p.id,
          name: p.name,
          requiresTooth: p.requiresTooth,
        }))}
        professionals={context.professionals.map((p) => ({
          id: p.id,
          firstName: p.firstName,
          lastName: p.lastName,
        }))}
      />
    </>
  );
}
