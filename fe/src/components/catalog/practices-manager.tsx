"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Download, Pencil, Plus, Search, Trash2 } from "lucide-react";
import type { PracticeDetailDto } from "@odonto/be/contract";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCurrency, formatDuration } from "@/lib/format";
import { deletePractice } from "@/server/actions/catalog";
import { ImportDialog } from "./import-dialog";
import { PracticeDialog } from "./practice-dialog";

const ALL = "__todas__";

/**
 * ABM del nomenclador. La lista llega entera del servidor y se filtra en el
 * navegador: un consultorio maneja decenas o cientos de practicas, y asi
 * escribir en el buscador es instantaneo.
 */
export function PracticesManager({ practices }: { practices: PracticeDetailDto[] }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [term, setTerm] = useState("");
  const [category, setCategory] = useState(ALL);
  const [showInactive, setShowInactive] = useState(false);
  const [editing, setEditing] = useState<PracticeDetailDto | "nueva" | null>(null);
  const [importing, setImporting] = useState(false);

  const categories = useMemo(
    () => [...new Set(practices.map((practice) => practice.category))].sort((a, b) => a.localeCompare(b)),
    [practices],
  );

  const visible = useMemo(() => {
    const needle = term.trim().toLowerCase();
    return practices.filter((practice) => {
      if (!showInactive && !practice.isActive) return false;
      if (category !== ALL && practice.category !== category) return false;
      if (!needle) return true;
      return (
        practice.name.toLowerCase().includes(needle) || practice.code.toLowerCase().includes(needle)
      );
    });
  }, [practices, term, category, showInactive]);

  const active = practices.filter((practice) => practice.isActive).length;

  function remove(practice: PracticeDetailDto) {
    startTransition(async () => {
      const result = await deletePractice(practice.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Practica borrada.");
      router.refresh();
    });
  }

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Practicas y aranceles</CardTitle>
          <CardDescription>
            {active} practicas activas de {practices.length}. Este es el arancel del consultorio; lo
            que reconoce cada obra social se carga en Coberturas.
          </CardDescription>
          <CardAction>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => setImporting(true)}>
                <Download /> Importar
              </Button>
              <Button size="sm" onClick={() => setEditing("nueva")}>
                <Plus /> Nueva
              </Button>
            </div>
          </CardAction>
        </CardHeader>

        <CardContent className="grid gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-56 flex-1">
              <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
              <Input
                className="pl-9"
                placeholder="Buscar por nombre o codigo"
                value={term}
                onChange={(e) => setTerm(e.target.value)}
              />
            </div>

            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger className="w-52">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Todas las categorias</SelectItem>
                {categories.map((option) => (
                  <SelectItem key={option} value={option}>
                    {option}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <div className="flex items-center gap-2">
              <Switch id="show-inactive" checked={showInactive} onCheckedChange={setShowInactive} />
              <Label htmlFor="show-inactive" className="font-normal">
                Ver inactivas
              </Label>
            </div>
          </div>

          {visible.length === 0 ? (
            <p className="text-muted-foreground rounded-lg border border-dashed px-4 py-10 text-center text-sm">
              {practices.length === 0
                ? "Todavia no hay practicas cargadas. Podés importarlas desde tu planilla."
                : "Ninguna practica coincide con la busqueda."}
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table className="min-w-[52rem]">
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-24">Codigo</TableHead>
                    <TableHead>Practica</TableHead>
                    <TableHead className="w-40">Categoria</TableHead>
                    <TableHead className="w-24 text-right">Duracion</TableHead>
                    <TableHead className="w-32 text-right">Arancel</TableHead>
                    <TableHead className="w-28 text-right">Planes</TableHead>
                    <TableHead className="w-32" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visible.map((practice) => (
                    <TableRow key={practice.id} className={practice.isActive ? "" : "opacity-55"}>
                      <TableCell className="font-mono text-xs">{practice.code}</TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className="size-2 shrink-0 rounded-full"
                            style={{ backgroundColor: practice.color }}
                            aria-hidden
                          />
                          <span className="font-medium">{practice.name}</span>
                          {practice.requiresSurfaces ? (
                            <Badge variant="outline" className="text-[10px]">
                              caras
                            </Badge>
                          ) : practice.requiresTooth ? (
                            <Badge variant="outline" className="text-[10px]">
                              pieza
                            </Badge>
                          ) : null}
                          {!practice.isActive && <Badge variant="secondary">Inactiva</Badge>}
                        </div>
                      </TableCell>
                      <TableCell className="text-muted-foreground">{practice.category}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatDuration(practice.defaultDurationMin)}
                      </TableCell>
                      <TableCell className="text-right font-medium tabular-nums">
                        {formatCurrency(practice.basePrice)}
                      </TableCell>
                      <TableCell className="text-muted-foreground text-right tabular-nums">
                        {practice.plansCount === 0 ? "—" : practice.plansCount}
                      </TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={`Editar ${practice.name}`}
                            onClick={() => setEditing(practice)}
                          >
                            <Pencil />
                          </Button>
                          {practice.usageCount === 0 && (
                            <Button
                              size="icon"
                              variant="ghost"
                              className="text-destructive"
                              aria-label={`Borrar ${practice.name}`}
                              disabled={isPending}
                              onClick={() => remove(practice)}
                            >
                              <Trash2 />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <PracticeDialog practice={editing} categories={categories} onOpenChange={() => setEditing(null)} />
      <ImportDialog open={importing} onOpenChange={setImporting} />
    </>
  );
}
