import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { PatientForm } from "@/components/patients/patient-form";
import { displayName } from "@/lib/format";
import { getPatient } from "@/server/patients";
import { requirePermission } from "@/server/permissions";

export const metadata: Metadata = { title: "Editar paciente" };

export default async function EditPatientPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("pacientes", "editar");
  const { id } = await params;
  const patient = await getPatient(id);
  if (!patient) notFound();

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={`Editar ${displayName(patient)}`} description={`Historia clinica N° ${patient.recordNumber ?? "-"}`} />
      <PatientForm
        patientId={patient.id}
        defaultValues={{
          firstName: patient.firstName,
          lastName: patient.lastName,
          docType: patient.docType,
          docNumber: patient.docNumber ?? "",
          birthDate: patient.birthDate ?? "",
          gender: patient.gender,
          phone: patient.phone ?? "",
          mobile: patient.mobile ?? "",
          email: patient.email ?? "",
          address: patient.address ?? "",
          city: patient.city ?? "",
          province: patient.province ?? "",
          postalCode: patient.postalCode ?? "",
          occupation: patient.occupation ?? "",
          referredBy: patient.referredBy ?? "",
          emergencyContactName: patient.emergencyContactName ?? "",
          emergencyContactPhone: patient.emergencyContactPhone ?? "",
          notes: patient.notes ?? "",
          remindersOptIn: patient.remindersOptIn,
        }}
      />
    </div>
  );
}
