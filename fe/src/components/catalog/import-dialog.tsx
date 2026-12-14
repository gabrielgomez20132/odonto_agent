"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, Loader2 } from "lucide-react";
import { IMPORT_COLUMNS, type PracticeImportResultDto } from "@odonto/be/contract";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { formatCurrency } from "@/lib/format";
import { importPractices } from "@/server/actions/catalog";

const EXAMPLE = `codigo;practica;categoria;precio;duracion;pieza
01.01;Consulta de diagnostico;Diagnostico;12000;20;no
02.03;Obturacion con composite;Operatoria;28500,50;45;si`;

/**
 * Importacion del nomenclador desde una planilla.
 *
 * Siempre se previsualiza antes de escribir: el mismo parser corre en el
 * servidor con `dryRun`, asi que lo que se ve en la tabla es exactamente lo
 * que se va a guardar.
 */
export function ImportDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Importar nomenclador</DialogTitle>
          <DialogDescription>
            Pegá las filas desde tu planilla. Reconoce coma, punto y coma o tabulado.
          </DialogDescription>
        </DialogHeader>

        {open && <ImportForm onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function ImportForm({ onDone }: { onDone: () => void }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [text, setText] = useState("");
  const [updateExisting, setUpdateExisting] = useState(true);
  const [preview, setPreview] = useState<PracticeImportResultDto | null>(null);

  function run(dryRun: boolean) {
    startTransition(async () => {
      const result = await importPractices({ text, dryRun, updateExisting });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      if (dryRun) {
        setPreview(result.data);
        if (result.data.preview.length === 0) {
          toast.error("No encontramos ninguna fila para importar.");
        }
        return;
      }

      toast.success(
        `${result.data.created} practicas nuevas y ${result.data.updated} actualizadas.`,
      );
      onDone();
      router.refresh();
    });
  }

  const nothingToDo = preview !== null && preview.created === 0 && preview.updated === 0;

  return (
    <>
      <div className="grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor="import-text">Filas</Label>
          <Textarea
            id="import-text"
            rows={8}
            className="font-mono text-xs"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setPreview(null);
            }}
            placeholder={EXAMPLE}
          />
          <div className="text-muted-foreground flex flex-wrap items-center gap-1.5 text-xs">
            <span>Columnas que reconoce:</span>
            {IMPORT_COLUMNS.map((column) => (
              <Badge key={column.key} variant="secondary" className="font-mono text-[10px]">
                {column.labels[0]}
              </Badge>
            ))}
          </div>
          <p className="text-muted-foreground text-xs">
            Si no hay encabezado se asume el orden codigo, practica, precio, categoria. El codigo es
            la clave: si ya existe, se actualiza.
          </p>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2">
          <div className="grid gap-0.5">
            <Label htmlFor="update-existing" className="font-normal">
              Actualizar las que ya existen
            </Label>
            <span className="text-muted-foreground text-xs">
              Si lo apagás, sólo se agregan las practicas nuevas.
            </span>
          </div>
          <Switch
            id="update-existing"
            checked={updateExisting}
            onCheckedChange={(value) => {
              setUpdateExisting(value);
              setPreview(null);
            }}
          />
        </div>

        {preview && (
          <div className="grid gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="success">{preview.created} nuevas</Badge>
              <Badge variant="secondary">{preview.updated} a actualizar</Badge>
              <Badge variant="outline">{preview.skipped} sin cambios</Badge>
              {preview.problems.length > 0 && (
                <Badge variant="destructive">{preview.problems.length} con problemas</Badge>
              )}
            </div>

            {preview.problems.length > 0 && (
              <Alert variant="warning">
                <AlertTriangle />
                <AlertTitle>Filas que se van a saltear</AlertTitle>
                <AlertDescription>
                  <ul className="grid gap-0.5">
                    {preview.problems.slice(0, 6).map((problem) => (
                      <li key={problem.line}>
                        Linea {problem.line}: {problem.detail}
                      </li>
                    ))}
                    {preview.problems.length > 6 && <li>y {preview.problems.length - 6} mas.</li>}
                  </ul>
                </AlertDescription>
              </Alert>
            )}

            {preview.preview.length > 0 && (
              <ScrollArea className="h-64 rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-20">Codigo</TableHead>
                      <TableHead>Practica</TableHead>
                      <TableHead>Categoria</TableHead>
                      <TableHead className="text-right">Arancel</TableHead>
                      <TableHead className="w-28">Accion</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {preview.preview.map((row) => (
                      <TableRow key={`${row.line}-${row.code}`}>
                        <TableCell className="font-mono text-xs">{row.code}</TableCell>
                        <TableCell>
                          {row.name}
                          {row.requiresTooth && (
                            <Badge variant="outline" className="ml-2 text-[10px]">
                              pieza
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-muted-foreground">{row.category}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatCurrency(row.basePrice)}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              row.action === "crear"
                                ? "success"
                                : row.action === "actualizar"
                                  ? "secondary"
                                  : "outline"
                            }
                          >
                            {row.action}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </ScrollArea>
            )}
          </div>
        )}
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={isPending}>
          Cancelar
        </Button>
        {preview === null ? (
          <Button type="button" onClick={() => run(true)} disabled={isPending || text.trim().length < 3}>
            {isPending && <Loader2 className="animate-spin" />}
            Previsualizar
          </Button>
        ) : (
          <Button type="button" onClick={() => run(false)} disabled={isPending || nothingToDo}>
            {isPending && <Loader2 className="animate-spin" />}
            {nothingToDo
              ? "No hay nada para importar"
              : `Importar ${preview.created + preview.updated} practicas`}
          </Button>
        )}
      </DialogFooter>
    </>
  );
}
