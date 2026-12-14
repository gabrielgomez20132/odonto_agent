import type { Metadata } from "next";
import { fileKinds, type FileKind } from "@odonto/be/contract";
import { PageHeader } from "@/components/page-header";
import { Gallery } from "@/components/files/gallery";
import { getGallery } from "@/server/files";
import { getPatient } from "@/server/patients";
import { requireUser } from "@/server/session";
import { requirePermission } from "@/server/permissions";

export const metadata: Metadata = { title: "Imagenes" };

function one(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}

export default async function ImagesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePermission("imagenes");
  await requireUser();
  const raw = await searchParams;

  const kindParam = one(raw.tipo);
  const filters = {
    patientId: one(raw.paciente),
    kind: (fileKinds as readonly string[]).includes(kindParam ?? "")
      ? (kindParam as FileKind)
      : undefined,
    from: one(raw.desde),
    to: one(raw.hasta),
  };

  const [gallery, patient] = await Promise.all([
    getGallery(filters),
    filters.patientId ? getPatient(filters.patientId).catch(() => null) : Promise.resolve(null),
  ]);

  return (
    <>
      <PageHeader
        title="Imagenes y radiografias"
        description="Estudios organizados por paciente, tipo y fecha, accesibles desde cualquier dispositivo."
      />

      <Gallery
        gallery={gallery}
        filters={filters}
        patientLabel={patient ? `${patient.lastName}, ${patient.firstName}` : null}
      />
    </>
  );
}
