import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { PatientForm } from "@/components/patients/patient-form";

export const metadata: Metadata = { title: "Nuevo paciente" };

export default function NewPatientPage() {
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Nuevo paciente"
        description="Con el apellido, el nombre y el documento ya podes abrir la historia clinica; el resto se completa despues."
      />
      <PatientForm />
    </div>
  );
}
