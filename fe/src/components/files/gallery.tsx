"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Download,
  FileText,
  Images,
  Loader2,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import {
  FILE_KIND_LABEL,
  type FileGalleryDto,
  type FileKind,
  type PatientFileDto,
} from "@odonto/be/contract";
import { PatientPicker } from "@/components/agenda/patient-picker";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDate, formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { deletePatientFile } from "@/server/actions/files";
import { UploadDialog, type UploadTarget } from "./upload-dialog";

/**
 * Galeria de estudios: radiografias, fotos clinicas y documentos, filtrados
 * por paciente, tipo y fecha. Los filtros viajan en la URL para que una
 * busqueda se pueda compartir o guardar.
 */
export function Gallery({
  gallery,
  filters,
  patientLabel,
}: {
  gallery: FileGalleryDto;
  filters: { patientId?: string; kind?: FileKind; from?: string; to?: string };
  patientLabel: string | null;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [viewing, setViewing] = useState<PatientFileDto | null>(null);
  const [uploading, setUploading] = useState<UploadTarget | null>(null);

  function apply(next: Partial<typeof filters> & { patientId?: string | null }) {
    const params = new URLSearchParams();
    const merged = { ...filters, ...next };
    if (merged.patientId) params.set("paciente", merged.patientId);
    if (merged.kind) params.set("tipo", merged.kind);
    if (merged.from) params.set("desde", merged.from);
    if (merged.to) params.set("hasta", merged.to);
    router.push(`/imagenes${params.size > 0 ? `?${params}` : ""}`);
  }

  function remove(file: PatientFileDto) {
    startTransition(async () => {
      const result = await deletePatientFile(file.id, file.patientId);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Estudio borrado.");
      setViewing(null);
      router.refresh();
    });
  }

  const hasFilters = Boolean(filters.patientId || filters.kind || filters.from || filters.to);

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Estudios</CardTitle>
          <CardDescription>
            {gallery.total === 0
              ? "Todavia no hay estudios cargados."
              : `${gallery.total} estudios cargados${patientLabel ? ` para ${patientLabel}` : " en el consultorio"}.`}
          </CardDescription>
          <CardAction>
            <Button
              size="sm"
              disabled={!filters.patientId}
              title={filters.patientId ? undefined : "Elegí primero el paciente"}
              onClick={() =>
                filters.patientId &&
                setUploading({
                  patientId: filters.patientId,
                  patientName: patientLabel ?? "el paciente",
                })
              }
            >
              <Plus /> Subir estudio
            </Button>
          </CardAction>
        </CardHeader>

        <CardContent className="grid gap-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="grid min-w-64 flex-1 gap-2">
              <Label>Paciente</Label>
              <PatientPicker
                value={filters.patientId}
                initialLabel={patientLabel ?? ""}
                onChange={(id) => apply({ patientId: id })}
              />
            </div>

            <div className="grid gap-2">
              <Label htmlFor="from">Desde</Label>
              <Input
                id="from"
                type="date"
                className="w-40"
                value={filters.from ?? ""}
                onChange={(e) => apply({ from: e.target.value || undefined })}
              />
            </div>

            <div className="grid gap-2">
              <Label htmlFor="to">Hasta</Label>
              <Input
                id="to"
                type="date"
                className="w-40"
                value={filters.to ?? ""}
                onChange={(e) => apply({ to: e.target.value || undefined })}
              />
            </div>

            {hasFilters && (
              <Button variant="ghost" size="sm" onClick={() => router.push("/imagenes")}>
                <X /> Limpiar
              </Button>
            )}
          </div>

          {gallery.byKind.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => apply({ kind: undefined })}
                className={cn(
                  "rounded-md border px-2.5 py-1 text-xs transition-colors",
                  !filters.kind ? "border-primary bg-primary text-primary-foreground" : "hover:bg-accent",
                )}
              >
                Todos <span className="opacity-70">{gallery.total}</span>
              </button>
              {gallery.byKind.map((entry) => (
                <button
                  key={entry.kind}
                  type="button"
                  onClick={() => apply({ kind: entry.kind === filters.kind ? undefined : entry.kind })}
                  className={cn(
                    "rounded-md border px-2.5 py-1 text-xs transition-colors",
                    filters.kind === entry.kind
                      ? "border-primary bg-primary text-primary-foreground"
                      : "hover:bg-accent",
                  )}
                >
                  {FILE_KIND_LABEL[entry.kind]} <span className="opacity-70">{entry.total}</span>
                </button>
              ))}
            </div>
          )}

          {gallery.items.length === 0 ? (
            <div className="text-muted-foreground rounded-lg border border-dashed px-4 py-16 text-center text-sm">
              <Images className="mx-auto mb-3 size-8 opacity-50" />
              {gallery.total === 0
                ? "Elegí un paciente y subí su primera radiografia o foto clinica."
                : "Ningun estudio coincide con los filtros."}
            </div>
          ) : (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {gallery.items.map((file) => (
                <li key={file.id}>
                  <button
                    type="button"
                    onClick={() => setViewing(file)}
                    className="group hover:border-primary focus-visible:border-primary block w-full overflow-hidden rounded-lg border text-left transition-colors"
                  >
                    <span className="bg-muted flex aspect-square items-center justify-center overflow-hidden">
                      {file.isImage ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={`/api/estudios/${file.id}?v=${file.hasThumbnail ? "thumb" : "full"}`}
                          alt={file.title ?? FILE_KIND_LABEL[file.kind]}
                          loading="lazy"
                          className="size-full object-cover transition-transform group-hover:scale-105"
                        />
                      ) : (
                        <FileText className="text-muted-foreground size-10" />
                      )}
                    </span>
                    <span className="grid gap-0.5 p-2.5">
                      <span className="truncate text-sm font-medium">
                        {file.title ?? FILE_KIND_LABEL[file.kind]}
                      </span>
                      <span className="text-muted-foreground truncate text-xs">
                        {file.patientName}
                      </span>
                      <span className="mt-1 flex items-center gap-1.5">
                        <Badge variant="secondary" className="text-[10px]">
                          {FILE_KIND_LABEL[file.kind]}
                        </Badge>
                        <span className="text-muted-foreground text-[11px]">
                          {formatDate(file.takenAt ?? file.createdAt)}
                        </span>
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <UploadDialog target={uploading} onOpenChange={() => setUploading(null)} />

      <Viewer
        file={viewing}
        isPending={isPending}
        onOpenChange={() => setViewing(null)}
        onDelete={remove}
      />
    </>
  );
}

function Viewer({
  file,
  isPending,
  onOpenChange,
  onDelete,
}: {
  file: PatientFileDto | null;
  isPending: boolean;
  onOpenChange: (open: boolean) => void;
  onDelete: (file: PatientFileDto) => void;
}) {
  return (
    <Dialog open={file !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[94vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{file?.title ?? (file ? FILE_KIND_LABEL[file.kind] : "")}</DialogTitle>
          <DialogDescription>
            {file
              ? `${file.patientName} · ${FILE_KIND_LABEL[file.kind]} · ${formatDateTime(file.takenAt ?? file.createdAt)}`
              : ""}
          </DialogDescription>
        </DialogHeader>

        {file && (
          <div className="grid gap-3">
            <div className="bg-muted flex max-h-[60vh] items-center justify-center overflow-hidden rounded-lg">
              {file.isImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={`/api/estudios/${file.id}`}
                  alt={file.title ?? FILE_KIND_LABEL[file.kind]}
                  className="max-h-[60vh] w-auto object-contain"
                />
              ) : (
                <div className="text-muted-foreground grid gap-2 p-16 text-center text-sm">
                  <FileText className="mx-auto size-10" />
                  Este archivo se abre en una pestana aparte.
                </div>
              )}
            </div>

            {file.toothNumbers && file.toothNumbers.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-sm">
                <span className="text-muted-foreground">Piezas:</span>
                {file.toothNumbers.map((tooth) => (
                  <Badge key={tooth} variant="outline">
                    {tooth}
                  </Badge>
                ))}
              </div>
            )}

            {file.description && <p className="text-sm whitespace-pre-line">{file.description}</p>}

            <p className="text-muted-foreground text-xs">
              {(file.sizeBytes / 1024 / 1024).toFixed(2)} MB · {file.mimeType} · subido el{" "}
              {formatDateTime(file.createdAt)}
            </p>
          </div>
        )}

        <DialogFooter className="sm:justify-between">
          {file && file.kind !== "consentimiento" ? (
            <Button
              type="button"
              variant="ghost"
              className="text-destructive"
              disabled={isPending}
              onClick={() => onDelete(file)}
            >
              {isPending ? <Loader2 className="animate-spin" /> : <Trash2 />} Borrar
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            {file && (
              <Button variant="outline" asChild>
                <a href={`/api/estudios/${file.id}?descargar=1`} target="_blank" rel="noreferrer">
                  <Download /> Descargar
                </a>
              </Button>
            )}
            <Button onClick={() => onOpenChange(false)}>Cerrar</Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
