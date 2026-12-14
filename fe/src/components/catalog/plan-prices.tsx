"use client";

import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Check, Eraser, Loader2, Percent, Search } from "lucide-react";
import type { PlanPriceRowDto, PlanPricesDto } from "@odonto/be/contract";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCurrency } from "@/lib/format";
import {
  bulkPlanPrices,
  clearPlanPrice,
  fetchPlanPrices,
  setPlanPrice,
} from "@/server/actions/catalog";

const ALL = "__todas__";

/**
 * Arancel pactado de un plan. Muestra todas las practicas del consultorio con
 * lo pactado al lado, asi se ve de una que falta cargar. Lo que no tiene
 * precio pactado se presupuesta con el arancel propio.
 */
export function PlanPrices({
  prices,
  onChange,
}: {
  prices: PlanPricesDto;
  onChange: (prices: PlanPricesDto) => void;
}) {
  const [term, setTerm] = useState("");
  const [category, setCategory] = useState(ALL);
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);

  const categories = useMemo(
    () => [...new Set(prices.rows.map((row) => row.category))].sort((a, b) => a.localeCompare(b)),
    [prices.rows],
  );

  const visible = useMemo(() => {
    const needle = term.trim().toLowerCase();
    return prices.rows.filter((row) => {
      if (onlyMissing && row.coveredAmount !== null) return false;
      if (category !== ALL && row.category !== category) return false;
      if (!needle) return true;
      return row.name.toLowerCase().includes(needle) || row.code.toLowerCase().includes(needle);
    });
  }, [prices.rows, term, category, onlyMissing]);

  const agreed = prices.rows.filter((row) => row.coveredAmount !== null).length;

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {prices.insurerName} · plan {prices.planName}
          </CardTitle>
          <CardDescription>
            {agreed} de {prices.rows.length} practicas con precio pactado. Las que no tienen se
            presupuestan con el arancel del consultorio.
          </CardDescription>
          <CardAction>
            <Button size="sm" variant="outline" onClick={() => setBulkOpen(true)}>
              <Percent /> Cargar por porcentaje
            </Button>
          </CardAction>
        </CardHeader>

        <CardContent className="grid gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-56 flex-1">
              <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
              <Input
                className="pl-9"
                placeholder="Buscar practica"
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
              <Switch id="only-missing" checked={onlyMissing} onCheckedChange={setOnlyMissing} />
              <Label htmlFor="only-missing" className="font-normal">
                Solo las que faltan
              </Label>
            </div>
          </div>

          {visible.length === 0 ? (
            <p className="text-muted-foreground rounded-lg border border-dashed px-4 py-10 text-center text-sm">
              {onlyMissing ? "Todas las practicas tienen precio pactado." : "Ninguna practica coincide."}
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table className="min-w-[52rem]">
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-20">Codigo</TableHead>
                    <TableHead>Practica</TableHead>
                    <TableHead className="w-28 text-right">Arancel</TableHead>
                    <TableHead className="w-28 text-right">Cubre</TableHead>
                    <TableHead className="w-28 text-right">Coseguro</TableHead>
                    <TableHead className="w-20 text-center">Autoriza</TableHead>
                    <TableHead className="w-16" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visible.map((row) => (
                    <PriceRow
                      key={`${row.practiceId}-${row.coveredAmount}-${row.patientAmount}-${row.requiresAuthorization}`}
                      planId={prices.planId}
                      row={row}
                      onChange={onChange}
                    />
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <BulkDialog
        planId={prices.planId}
        planName={prices.planName}
        categories={categories}
        open={bulkOpen}
        onOpenChange={setBulkOpen}
        onChange={onChange}
      />
    </>
  );
}

/**
 * Una fila del arancel. Se remonta con `key` cuando cambian los importes
 * guardados, asi el estado local nunca queda desfasado de lo que devolvio la
 * API sin necesidad de sincronizarlo en un efecto.
 */
function PriceRow({
  planId,
  row,
  onChange,
}: {
  planId: string;
  row: PlanPriceRowDto;
  onChange: (prices: PlanPricesDto) => void;
}) {
  const [isPending, startTransition] = useTransition();
  const [covered, setCovered] = useState(row.coveredAmount === null ? "" : String(row.coveredAmount));
  const [patient, setPatient] = useState(row.patientAmount === null ? "" : String(row.patientAmount));
  const [requiresAuthorization, setRequiresAuthorization] = useState(row.requiresAuthorization);

  const dirty =
    covered !== (row.coveredAmount === null ? "" : String(row.coveredAmount)) ||
    patient !== (row.patientAmount === null ? "" : String(row.patientAmount)) ||
    requiresAuthorization !== row.requiresAuthorization;

  function save() {
    startTransition(async () => {
      const result = await setPlanPrice(planId, {
        practiceId: row.practiceId,
        coveredAmount: covered.trim() || 0,
        patientAmount: patient.trim() || 0,
        requiresAuthorization,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      onChange(result.data);
    });
  }

  function clear() {
    startTransition(async () => {
      const result = await clearPlanPrice(planId, row.practiceId);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Vuelve a valer el arancel del consultorio.");
      const refreshed = await fetchPlanPrices(planId);
      if (refreshed.ok) onChange(refreshed.data);
    });
  }

  const total = (Number(covered) || 0) + (Number(patient) || 0);
  const differs = row.coveredAmount !== null && total > 0 && Math.abs(total - row.basePrice) > 0.5;

  return (
    <TableRow className={row.coveredAmount === null ? "opacity-70" : ""}>
      <TableCell className="font-mono text-xs">{row.code}</TableCell>
      <TableCell>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{row.name}</span>
          <span className="text-muted-foreground text-xs">{row.category}</span>
          {differs && (
            <Badge variant="outline" className="text-[10px]">
              total {formatCurrency(total)}
            </Badge>
          )}
        </div>
      </TableCell>
      <TableCell className="text-muted-foreground text-right tabular-nums">
        {formatCurrency(row.basePrice)}
      </TableCell>
      <TableCell>
        <Input
          inputMode="decimal"
          className="h-8 text-right tabular-nums"
          aria-label={`Cobertura de ${row.name}`}
          value={covered}
          placeholder="—"
          onChange={(e) => setCovered(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && dirty && save()}
        />
      </TableCell>
      <TableCell>
        <Input
          inputMode="decimal"
          className="h-8 text-right tabular-nums"
          aria-label={`Coseguro de ${row.name}`}
          value={patient}
          placeholder="—"
          onChange={(e) => setPatient(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && dirty && save()}
        />
      </TableCell>
      <TableCell className="text-center">
        <Switch
          checked={requiresAuthorization}
          aria-label={`Requiere autorizacion para ${row.name}`}
          onCheckedChange={setRequiresAuthorization}
        />
      </TableCell>
      <TableCell>
        <div className="flex justify-end gap-1">
          {dirty && (
            <Button size="icon" aria-label={`Guardar ${row.name}`} disabled={isPending} onClick={save}>
              {isPending ? <Loader2 className="animate-spin" /> : <Check />}
            </Button>
          )}
          {!dirty && row.coveredAmount !== null && (
            <Button
              size="icon"
              variant="ghost"
              aria-label={`Sacar el precio pactado de ${row.name}`}
              disabled={isPending}
              onClick={clear}
            >
              <Eraser />
            </Button>
          )}
        </div>
      </TableCell>
    </TableRow>
  );
}

function BulkDialog({
  planId,
  planName,
  categories,
  open,
  onOpenChange,
  onChange,
}: {
  planId: string;
  planName: string;
  categories: string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChange: (prices: PlanPricesDto) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Cargar el arancel del plan {planName}</DialogTitle>
          <DialogDescription>
            Calcula la cobertura como un porcentaje del arancel del consultorio. Después podés
            corregir a mano las practicas que tengan un valor distinto.
          </DialogDescription>
        </DialogHeader>

        {open && (
          <BulkForm
            planId={planId}
            categories={categories}
            onDone={() => onOpenChange(false)}
            onChange={onChange}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function BulkForm({
  planId,
  categories,
  onDone,
  onChange,
}: {
  planId: string;
  categories: string[];
  onDone: () => void;
  onChange: (prices: PlanPricesDto) => void;
}) {
  const [isPending, startTransition] = useTransition();
  const [pct, setPct] = useState("70");
  const [category, setCategory] = useState(ALL);
  const [chargeRemainderToPatient, setChargeRemainder] = useState(true);
  const [requiresAuthorization, setRequiresAuthorization] = useState(false);
  const [onlyMissing, setOnlyMissing] = useState(true);

  function submit() {
    startTransition(async () => {
      const result = await bulkPlanPrices(planId, {
        category: category === ALL ? undefined : category,
        coveredPct: Number(pct) || 0,
        chargeRemainderToPatient,
        requiresAuthorization,
        onlyMissing,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Arancel cargado.");
      onChange(result.data);
      onDone();
    });
  }

  return (
    <>
      <div className="grid gap-4">
        <div className="grid gap-4 sm:grid-cols-[8rem_1fr]">
          <div className="grid gap-2">
            <Label htmlFor="bulk-pct">Cubre el</Label>
            <div className="flex items-center gap-2">
              <Input
                id="bulk-pct"
                inputMode="decimal"
                value={pct}
                onChange={(e) => setPct(e.target.value.replace(/[^\d.,]/g, ""))}
              />
              <span className="text-muted-foreground">%</span>
            </div>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="bulk-category">Categoria</Label>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger id="bulk-category">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Todas las practicas</SelectItem>
                {categories.map((option) => (
                  <SelectItem key={option} value={option}>
                    {option}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <Toggle
          id="bulk-remainder"
          label="El resto lo paga el paciente"
          hint="Si lo apagás, la diferencia queda bonificada y el paciente no paga nada."
          checked={chargeRemainderToPatient}
          onChange={setChargeRemainder}
        />
        <Toggle
          id="bulk-auth"
          label="Requiere autorizacion"
          hint="Se marca en todas las practicas alcanzadas."
          checked={requiresAuthorization}
          onChange={setRequiresAuthorization}
        />
        <Toggle
          id="bulk-only-missing"
          label="No pisar lo ya cargado"
          hint="Solo completa las practicas que todavia no tienen precio pactado."
          checked={onlyMissing}
          onChange={setOnlyMissing}
        />
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={isPending}>
          Cancelar
        </Button>
        <Button type="button" onClick={submit} disabled={isPending || pct.trim() === ""}>
          {isPending && <Loader2 className="animate-spin" />}
          Cargar el arancel
        </Button>
      </DialogFooter>
    </>
  );
}

function Toggle({
  id,
  label,
  hint,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2">
      <div className="grid gap-0.5">
        <Label htmlFor={id} className="font-normal">
          {label}
        </Label>
        <span className="text-muted-foreground text-xs">{hint}</span>
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}
