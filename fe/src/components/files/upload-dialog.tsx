"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Camera, FileUp, Loader2, X } from "lucide-react";
import {
  ALLOWED_FILE_TYPES,
  FILE_KIND_LABEL,
  MAX_FILE_BYTES,
  uploadableFileKinds,
  type FileKind,
} from "@odonto/be/contract";
import { Button } from "@/components/ui/button";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { uploadPatientFile } from "@/server/actions/files";

export type UploadTarget = { patientId: string; patientName: string };

/**
 * Subida de un estudio desde el celular o la PC.
 *
 * La miniatura se genera acá, en el navegador: la imagen ya esta en memoria,
 * redimensionarla antes de subir ahorra datos del celular y evita meter una
 * libreria de procesamiento de imagenes en el servidor.
 */
export function UploadDialog({
  target,
  onOpenChange,
}: {
  target: UploadTarget | null;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={target !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Subir estudio</DialogTitle>
          <DialogDescription>
            {target ? `Se guarda en la historia de ${target.patientName}.` : ""}
          </DialogDescription>
        </DialogHeader>

        {target && <UploadForm target={target} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function UploadForm({ target, onDone }: { target: UploadTarget; onDone: () => void }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [kind, setKind] = useState<FileKind>("rx_periapical");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [teeth, setTeeth] = useState("");
  const [takenAt, setTakenAt] = useState(() => new Date().toISOString().slice(0, 10));

  function choose(selected: File | null) {
    if (!selected) return;

    if (selected.size > MAX_FILE_BYTES) {
      toast.error(`El archivo pesa mas de ${MAX_FILE_BYTES / 1024 / 1024} MB.`);
      return;
    }
    if (!(ALLOWED_FILE_TYPES as readonly string[]).includes(selected.type)) {
      toast.error("Se aceptan imagenes, PDF y DICOM.");
      return;
    }

    setFile(selected);
    setTitle((current) => current || selected.name.replace(/\.[^.]+$/, ""));
    setPreview((current) => {
      if (current) URL.revokeObjectURL(current);
      return selected.type.startsWith("image/") ? URL.createObjectURL(selected) : null;
    });
  }

  function submit() {
    if (!file) return;

    startTransition(async () => {
      const form = new FormData();
      form.set("file", file);

      const thumbnail = await makeThumbnail(file);
      if (thumbnail) form.set("thumbnail", thumbnail);

      form.set("kind", kind);
      if (title.trim()) form.set("title", title.trim());
      if (description.trim()) form.set("description", description.trim());
      if (teeth.trim()) form.set("toothNumbers", teeth.trim());
      if (takenAt) form.set("takenAt", takenAt);

      const result = await uploadPatientFile(target.patientId, form);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success("Estudio guardado en la historia del paciente.");
      onDone();
      router.refresh();
    });
  }

  return (
    <>
      <div className="grid gap-4">
        <input
          ref={inputRef}
          type="file"
          hidden
          accept="image/*,application/pdf,.dcm"
          aria-label="Elegir archivo"
          onChange={(e) => choose(e.target.files?.[0] ?? null)}
        />
        {/* capture abre la camara directo en el celular. */}
        <input
          ref={cameraRef}
          type="file"
          hidden
          accept="image/*"
          capture="environment"
          aria-label="Sacar una foto"
          onChange={(e) => choose(e.target.files?.[0] ?? null)}
        />

        {file ? (
          <div className="relative rounded-lg border p-3">
            <div className="flex items-center gap-3">
              {preview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={preview}
                  alt="Vista previa"
                  className="bg-muted size-20 rounded object-cover"
                />
              ) : (
                <div className="bg-muted flex size-20 items-center justify-center rounded">
                  <FileUp className="text-muted-foreground size-6" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{file.name}</p>
                <p className="text-muted-foreground text-xs">
                  {(file.size / 1024 / 1024).toFixed(2)} MB · {file.type || "sin tipo"}
                </p>
              </div>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label="Quitar el archivo"
                onClick={() => {
                  setFile(null);
                  if (preview) URL.revokeObjectURL(preview);
                  setPreview(null);
                }}
              >
                <X />
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            <Button type="button" variant="outline" onClick={() => inputRef.current?.click()}>
              <FileUp /> Elegir archivo
            </Button>
            <Button type="button" variant="outline" onClick={() => cameraRef.current?.click()}>
              <Camera /> Sacar una foto
            </Button>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="file-kind">Tipo de estudio</Label>
            <Select value={kind} onValueChange={(v) => setKind(v as FileKind)}>
              <SelectTrigger id="file-kind">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {uploadableFileKinds.map((option) => (
                  <SelectItem key={option} value={option}>
                    {FILE_KIND_LABEL[option]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="file-date">Fecha del estudio</Label>
            <Input
              id="file-date"
              type="date"
              value={takenAt}
              onChange={(e) => setTakenAt(e.target.value)}
            />
          </div>
        </div>

        <div className="grid gap-2">
          <Label htmlFor="file-title">Titulo</Label>
          <Input id="file-title" value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>

        <div className="grid gap-2">
          <Label htmlFor="file-teeth">Piezas que se ven</Label>
          <Input
            id="file-teeth"
            value={teeth}
            onChange={(e) => setTeeth(e.target.value.replace(/[^\d,\s]/g, ""))}
            placeholder="16, 17, 26"
          />
        </div>

        <div className="grid gap-2">
          <Label htmlFor="file-description">Notas</Label>
          <Textarea
            id="file-description"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={isPending}>
          Cancelar
        </Button>
        <Button type="button" onClick={submit} disabled={isPending || !file}>
          {isPending && <Loader2 className="animate-spin" />}
          Subir
        </Button>
      </DialogFooter>
    </>
  );
}

/**
 * Miniatura de 480 px de lado mayor, en JPEG. Si el navegador no puede decodificar
 * el archivo (un HEIC de iPhone, un PDF, un DICOM) devuelve null y la galeria
 * muestra un icono en vez de la imagen.
 *
 * Devuelve un File y no un Blob a proposito: el Server Action serializa el
 * FormData, y en el camino un Blob suelto se pierde mientras que un File viaja.
 */
async function makeThumbnail(file: File): Promise<File | null> {
  if (!file.type.startsWith("image/")) return null;

  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 480 / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return null;

    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    return await new Promise((resolve) =>
      canvas.toBlob(
        (blob) => resolve(blob ? new File([blob], "thumb.jpg", { type: "image/jpeg" }) : null),
        "image/jpeg",
        0.72,
      ),
    );
  } catch {
    return null;
  }
}
