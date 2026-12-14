"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { PAYMENT_METHOD_LABEL, paymentMethods, type PaymentMethod } from "@odonto/be/contract";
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
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { formatCurrency } from "@/lib/format";
import { addPayment } from "@/server/actions/treatments";

/** Registro de un cobro. El saldo pendiente se ofrece como importe por defecto. */
export function PaymentDialog({
  patientId,
  open,
  balance,
  onOpenChange,
}: {
  patientId: string;
  open: boolean;
  balance: number;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Registrar cobro</DialogTitle>
          <DialogDescription>
            {balance > 0
              ? `El paciente debe ${formatCurrency(balance)}.`
              : "El paciente no tiene saldo pendiente."}
          </DialogDescription>
        </DialogHeader>

        {open && (
          <PaymentForm
            patientId={patientId}
            balance={balance}
            onDone={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function PaymentForm({
  patientId,
  balance,
  onDone,
}: {
  patientId: string;
  balance: number;
  onDone: () => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [amount, setAmount] = useState(balance > 0 ? String(balance) : "");
  const [method, setMethod] = useState<PaymentMethod>("efectivo");
  const [paidOn, setPaidOn] = useState(() => new Date().toISOString().slice(0, 10));
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [isRefund, setIsRefund] = useState(false);

  function submit() {
    startTransition(async () => {
      const result = await addPayment(patientId, {
        amount: Number(amount) || 0,
        method,
        paidOn,
        reference: reference.trim() || undefined,
        notes: notes.trim() || undefined,
        isRefund,
      });

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(isRefund ? "Devolucion registrada." : "Cobro registrado.");
      onDone();
      router.refresh();
    });
  }

  return (
    <>
      <div className="grid gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="amount">Importe</Label>
            <Input
              id="amount"
              inputMode="decimal"
              autoFocus
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
              placeholder="0"
            />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="method">Medio de pago</Label>
            <Select value={method} onValueChange={(v) => setMethod(v as PaymentMethod)}>
              <SelectTrigger id="method">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {paymentMethods.map((option) => (
                  <SelectItem key={option} value={option}>
                    {PAYMENT_METHOD_LABEL[option]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="paid-on">Fecha</Label>
            <Input id="paid-on" type="date" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="reference">Referencia</Label>
            <Input
              id="reference"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="N° de operacion, recibo..."
            />
          </div>
        </div>

        <div className="grid gap-2">
          <Label htmlFor="payment-notes">Notas</Label>
          <Textarea id="payment-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>

        <div className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2">
          <div className="grid gap-0.5">
            <Label htmlFor="refund" className="font-normal">
              Es una devolucion
            </Label>
            <span className="text-muted-foreground text-xs">Se resta de lo cobrado.</span>
          </div>
          <Switch id="refund" checked={isRefund} onCheckedChange={setIsRefund} />
        </div>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={isPending}>
          Cancelar
        </Button>
        <Button type="button" onClick={submit} disabled={isPending || !amount}>
          {isPending && <Loader2 className="animate-spin" />}
          Registrar
        </Button>
      </DialogFooter>
    </>
  );
}
