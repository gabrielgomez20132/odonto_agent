"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowDownLeft, ArrowUpRight, Loader2, Trash2, Wallet } from "lucide-react";
import { PAYMENT_METHOD_LABEL, type AccountSummaryDto, type PaymentMethod } from "@odonto/be/contract";
import { EmptyState } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCurrency, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { deletePayment } from "@/server/actions/treatments";
import { PaymentDialog } from "./payment-dialog";

/**
 * Cuenta corriente del paciente: cuanto se le cobro, cuanto pago y cuanto debe,
 * con el detalle de cada movimiento.
 */
export function AccountPanel({
  patientId,
  account,
}: {
  patientId: string;
  account: AccountSummaryDto;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const owes = account.balance > 0;
  const credit = account.balance < 0;

  function removePayment(id: string) {
    setBusy(id);
    startTransition(async () => {
      const result = await deletePayment(patientId, id);
      setBusy(null);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Cobro borrado.");
      router.refresh();
    });
  }

  return (
    <div className="grid gap-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Realizado y facturado" value={account.charged} icon={ArrowUpRight} />
        <Metric label="Cobrado" value={account.paid} icon={ArrowDownLeft} tone="positive" />
        <Metric
          label={credit ? "Saldo a favor" : "Debe"}
          value={Math.abs(account.balance)}
          icon={Wallet}
          tone={owes ? "danger" : credit ? "positive" : "default"}
          hint={!owes && !credit ? "Cuenta al dia" : undefined}
        />
        <Metric
          label="Presupuestado sin realizar"
          value={account.budgeted}
          icon={ArrowUpRight}
          tone="muted"
        />
      </div>

      <div className="flex justify-end">
        <Button size="sm" onClick={() => setOpen(true)}>
          <Wallet /> Registrar cobro
        </Button>
      </div>

      {account.movements.length === 0 ? (
        <EmptyState
          icon={Wallet}
          title="Sin movimientos"
          description="Cuando marques una practica como realizada se carga a la cuenta, y los cobros se registran desde aca."
        />
      ) : (
        <Card className="py-0">
          <CardContent className="px-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Detalle</TableHead>
                  <TableHead>Medio</TableHead>
                  <TableHead className="text-right">Importe</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {account.movements.map((movement) => {
                  const isCharge = movement.kind === "cargo";
                  return (
                    <TableRow key={`${movement.kind}-${movement.id}`}>
                      <TableCell className="text-muted-foreground">{formatDate(movement.date)}</TableCell>
                      <TableCell>
                        <span className="flex items-center gap-2">
                          <Badge variant={isCharge ? "secondary" : "success"}>
                            {isCharge ? "Cargo" : "Pago"}
                          </Badge>
                          {movement.detail}
                        </span>
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {movement.method
                          ? PAYMENT_METHOD_LABEL[movement.method as PaymentMethod]
                          : "-"}
                      </TableCell>
                      <TableCell
                        className={cn(
                          "text-right font-medium tabular-nums",
                          movement.amount < 0 && "text-emerald-600 dark:text-emerald-400",
                        )}
                      >
                        {movement.amount < 0 ? "-" : "+"}
                        {formatCurrency(Math.abs(movement.amount))}
                      </TableCell>
                      <TableCell className="text-right">
                        {movement.kind === "pago" && (
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            className="text-destructive"
                            onClick={() => removePayment(movement.id)}
                            disabled={isPending && busy === movement.id}
                          >
                            {isPending && busy === movement.id ? (
                              <Loader2 className="animate-spin" />
                            ) : (
                              <Trash2 />
                            )}
                            <span className="sr-only">Borrar cobro</span>
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      <PaymentDialog
        patientId={patientId}
        open={open}
        balance={account.balance}
        onOpenChange={setOpen}
      />
    </div>
  );
}

function Metric({
  label,
  value,
  icon: Icon,
  tone = "default",
  hint,
}: {
  label: string;
  value: number;
  icon: React.ComponentType<{ className?: string }>;
  tone?: "default" | "positive" | "danger" | "muted";
  hint?: string;
}) {
  const toneClass = {
    default: "text-primary bg-primary/10",
    positive: "text-emerald-600 bg-emerald-500/10 dark:text-emerald-400",
    danger: "text-rose-600 bg-rose-500/10 dark:text-rose-400",
    muted: "text-muted-foreground bg-muted",
  }[tone];

  return (
    <Card className="gap-0 py-4">
      <CardContent className="flex items-start gap-3 px-4">
        <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg", toneClass)}>
          <Icon className="size-4" />
        </span>
        <div className="grid min-w-0 gap-0.5">
          <span className="text-muted-foreground text-xs">{label}</span>
          <span
            className={cn(
              "text-xl leading-tight font-semibold tabular-nums",
              tone === "danger" && "text-rose-600 dark:text-rose-400",
            )}
          >
            {formatCurrency(value)}
          </span>
          {hint && <span className="text-muted-foreground text-xs">{hint}</span>}
        </div>
      </CardContent>
    </Card>
  );
}
