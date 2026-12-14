"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import type {
  InsurancePlanDetailDto,
  InsurerDetailDto,
  PlanPricesDto,
} from "@odonto/be/contract";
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
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  createInsurer,
  createPlan,
  deleteInsurer,
  deletePlan,
  fetchPlanPrices,
  updateInsurer,
  updatePlan,
} from "@/server/actions/catalog";
import { PlanPrices } from "./plan-prices";

/**
 * Obras sociales, sus planes y el arancel pactado de cada uno. Elegir un plan
 * abre su arancel al costado; lo que se pacta acá es lo que despues aparece
 * solo al presupuestarle a un paciente con esa cobertura.
 */
export function CoveragesManager({ insurers }: { insurers: InsurerDetailDto[] }) {
  const [isPending, startTransition] = useTransition();
  const [prices, setPrices] = useState<PlanPricesDto | null>(null);
  const [editingInsurer, setEditingInsurer] = useState<InsurerDetailDto | "nueva" | null>(null);
  const [editingPlan, setEditingPlan] = useState<
    { insurerId: string; plan: InsurancePlanDetailDto | null } | null
  >(null);

  function openPlan(planId: string) {
    startTransition(async () => {
      const result = await fetchPlanPrices(planId);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setPrices(result.data);
    });
  }

  return (
    <>
      <div className="grid gap-6 xl:grid-cols-[26rem_1fr]">
        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="text-base">Obras sociales</CardTitle>
            <CardDescription>Elegí un plan para cargar su arancel.</CardDescription>
            <CardAction>
              <Button size="sm" onClick={() => setEditingInsurer("nueva")}>
                <Plus /> Nueva
              </Button>
            </CardAction>
          </CardHeader>

          <CardContent className="grid gap-3">
            {insurers.length === 0 && (
              <p className="text-muted-foreground rounded-lg border border-dashed px-4 py-10 text-center text-sm">
                Todavia no hay obras sociales cargadas.
              </p>
            )}

            {insurers.map((insurer) => (
              <article key={insurer.id} className="rounded-lg border p-3">
                <header className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{insurer.name}</span>
                  {insurer.code && (
                    <Badge variant="outline" className="text-[10px]">
                      {insurer.code}
                    </Badge>
                  )}
                  {!insurer.isActive && <Badge variant="secondary">Inactiva</Badge>}
                  <span className="text-muted-foreground ml-auto text-xs">
                    {insurer.patientsCount === 0
                      ? "Sin pacientes"
                      : `${insurer.patientsCount} ${insurer.patientsCount === 1 ? "paciente" : "pacientes"}`}
                  </span>
                </header>

                <div className="mt-2 flex flex-wrap gap-1.5">
                  {insurer.plans.map((plan) => (
                    <button
                      key={plan.id}
                      type="button"
                      disabled={isPending}
                      onClick={() => openPlan(plan.id)}
                      className={cn(
                        "rounded-md border px-2 py-1 text-xs transition-colors",
                        prices?.planId === plan.id
                          ? "border-primary bg-primary text-primary-foreground"
                          : "hover:bg-accent",
                        !plan.isActive && "opacity-60",
                      )}
                    >
                      {plan.name}
                      <span className="ml-1.5 opacity-70">{plan.pricedCount || "—"}</span>
                    </button>
                  ))}
                  {insurer.plans.length === 0 && (
                    <span className="text-muted-foreground text-xs">Sin planes cargados.</span>
                  )}
                </div>

                <div className="mt-3 flex flex-wrap gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setEditingPlan({ insurerId: insurer.id, plan: null })}
                  >
                    <Plus /> Nuevo plan
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setEditingInsurer(insurer)}>
                    <Pencil /> Editar
                  </Button>
                  {insurer.plans.length > 0 && (
                    <PlanActions
                      plans={insurer.plans}
                      onEdit={(plan) => setEditingPlan({ insurerId: insurer.id, plan })}
                    />
                  )}
                  {insurer.patientsCount === 0 && insurer.plans.length === 0 && (
                    <RemoveInsurerButton insurerId={insurer.id} />
                  )}
                </div>
              </article>
            ))}
          </CardContent>
        </Card>

        {prices ? (
          <PlanPrices prices={prices} onChange={setPrices} />
        ) : (
          <Card className="h-fit">
            <CardHeader>
              <CardTitle className="text-base">Arancel por plan</CardTitle>
              <CardDescription>
                Elegí un plan de la izquierda para ver y cargar lo que reconoce.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-muted-foreground rounded-lg border border-dashed px-4 py-16 text-center text-sm">
                Todavia no elegiste ningun plan.
              </p>
            </CardContent>
          </Card>
        )}
      </div>

      <InsurerDialog insurer={editingInsurer} onOpenChange={() => setEditingInsurer(null)} />
      <PlanDialog
        target={editingPlan}
        onOpenChange={() => setEditingPlan(null)}
        onRemoved={(planId) => {
          if (prices?.planId === planId) setPrices(null);
        }}
      />
    </>
  );
}

function PlanActions({
  plans,
  onEdit,
}: {
  plans: InsurancePlanDetailDto[];
  onEdit: (plan: InsurancePlanDetailDto) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
        <Pencil /> Planes
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Planes</DialogTitle>
            <DialogDescription>Editá el nombre o desactivá los que ya no usás.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            {plans.map((plan) => (
              <div key={plan.id} className="flex items-center gap-2 rounded-lg border px-3 py-2">
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{plan.name}</span>
                <span className="text-muted-foreground text-xs">{plan.pricedCount} precios</span>
                {!plan.isActive && <Badge variant="secondary">Inactivo</Badge>}
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Editar plan ${plan.name}`}
                  onClick={() => {
                    setOpen(false);
                    onEdit(plan);
                  }}
                >
                  <Pencil />
                </Button>
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button onClick={() => setOpen(false)}>Cerrar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function RemoveInsurerButton({ insurerId }: { insurerId: string }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  return (
    <Button
      size="sm"
      variant="ghost"
      className="text-destructive"
      disabled={isPending}
      onClick={() =>
        startTransition(async () => {
          const result = await deleteInsurer(insurerId);
          if (!result.ok) {
            toast.error(result.error);
            return;
          }
          toast.success("Obra social borrada.");
          router.refresh();
        })
      }
    >
      <Trash2 /> Borrar
    </Button>
  );
}

function InsurerDialog({
  insurer,
  onOpenChange,
}: {
  insurer: InsurerDetailDto | "nueva" | null;
  onOpenChange: (open: boolean) => void;
}) {
  const isNew = insurer === "nueva";

  return (
    <Dialog open={insurer !== null} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{isNew ? "Nueva obra social" : "Editar obra social"}</DialogTitle>
          <DialogDescription>
            Los planes y sus aranceles se cargan despues, uno por uno.
          </DialogDescription>
        </DialogHeader>

        {insurer !== null && (
          <InsurerForm insurer={isNew ? null : insurer} onDone={() => onOpenChange(false)} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function InsurerForm({
  insurer,
  onDone,
}: {
  insurer: InsurerDetailDto | null;
  onDone: () => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [name, setName] = useState(insurer?.name ?? "");
  const [code, setCode] = useState(insurer?.code ?? "");
  const [phone, setPhone] = useState(insurer?.phone ?? "");
  const [email, setEmail] = useState(insurer?.email ?? "");
  const [notes, setNotes] = useState(insurer?.notes ?? "");
  const [isActive, setIsActive] = useState(insurer?.isActive ?? true);

  function submit() {
    startTransition(async () => {
      const values = {
        name: name.trim(),
        code: code.trim() || undefined,
        phone: phone.trim() || undefined,
        email: email.trim() || undefined,
        notes: notes.trim() || undefined,
        isActive,
      };

      const result = insurer ? await updateInsurer(insurer.id, values) : await createInsurer(values);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(insurer ? "Obra social guardada." : "Obra social creada.");
      onDone();
      router.refresh();
    });
  }

  return (
    <>
      <div className="grid gap-4">
        <div className="grid gap-4 sm:grid-cols-[1fr_9rem]">
          <div className="grid gap-2">
            <Label htmlFor="insurer-name">Nombre</Label>
            <Input id="insurer-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="insurer-code">Codigo</Label>
            <Input id="insurer-code" value={code} onChange={(e) => setCode(e.target.value)} />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="insurer-phone">Telefono</Label>
            <Input id="insurer-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="insurer-email">Email</Label>
            <Input
              id="insurer-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
        </div>

        <div className="grid gap-2">
          <Label htmlFor="insurer-notes">Notas</Label>
          <Textarea
            id="insurer-notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Contacto de autorizaciones, plazos de presentacion..."
          />
        </div>

        <div className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2">
          <div className="grid gap-0.5">
            <Label htmlFor="insurer-active" className="font-normal">
              Disponible al cargar cobertura
            </Label>
            <span className="text-muted-foreground text-xs">
              Los pacientes que ya la tienen no cambian.
            </span>
          </div>
          <Switch id="insurer-active" checked={isActive} onCheckedChange={setIsActive} />
        </div>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={isPending}>
          Cancelar
        </Button>
        <Button type="button" onClick={submit} disabled={isPending || name.trim().length < 2}>
          {isPending && <Loader2 className="animate-spin" />}
          Guardar
        </Button>
      </DialogFooter>
    </>
  );
}

function PlanDialog({
  target,
  onOpenChange,
  onRemoved,
}: {
  target: { insurerId: string; plan: InsurancePlanDetailDto | null } | null;
  onOpenChange: (open: boolean) => void;
  onRemoved: (planId: string) => void;
}) {
  return (
    <Dialog open={target !== null} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{target?.plan ? "Editar plan" : "Nuevo plan"}</DialogTitle>
          <DialogDescription>
            El plan es lo que define el arancel: un paciente con plan 310 no paga lo mismo que uno
            con plan 210.
          </DialogDescription>
        </DialogHeader>

        {target && (
          <PlanForm
            insurerId={target.insurerId}
            plan={target.plan}
            onDone={() => onOpenChange(false)}
            onRemoved={onRemoved}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function PlanForm({
  insurerId,
  plan,
  onDone,
  onRemoved,
}: {
  insurerId: string;
  plan: InsurancePlanDetailDto | null;
  onDone: () => void;
  onRemoved: (planId: string) => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [name, setName] = useState(plan?.name ?? "");
  const [code, setCode] = useState(plan?.code ?? "");
  const [isActive, setIsActive] = useState(plan?.isActive ?? true);

  function submit() {
    startTransition(async () => {
      const values = { name: name.trim(), code: code.trim() || undefined, isActive };
      const result = plan ? await updatePlan(plan.id, values) : await createPlan(insurerId, values);

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(plan ? "Plan guardado." : "Plan creado.");
      onDone();
      router.refresh();
    });
  }

  function remove() {
    if (!plan) return;
    startTransition(async () => {
      const result = await deletePlan(plan.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Plan borrado.");
      onRemoved(plan.id);
      onDone();
      router.refresh();
    });
  }

  return (
    <>
      <div className="grid gap-4">
        <div className="grid gap-4 sm:grid-cols-[1fr_9rem]">
          <div className="grid gap-2">
            <Label htmlFor="plan-name">Nombre</Label>
            <Input
              id="plan-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="310"
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="plan-code">Codigo</Label>
            <Input id="plan-code" value={code} onChange={(e) => setCode(e.target.value)} />
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2">
          <Label htmlFor="plan-active" className="font-normal">
            Disponible al cargar cobertura
          </Label>
          <Switch id="plan-active" checked={isActive} onCheckedChange={setIsActive} />
        </div>
      </div>

      <DialogFooter className="sm:justify-between">
        {plan && plan.patientsCount === 0 ? (
          <Button type="button" variant="ghost" className="text-destructive" disabled={isPending} onClick={remove}>
            <Trash2 /> Borrar
          </Button>
        ) : (
          <span />
        )}
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={onDone} disabled={isPending}>
            Cancelar
          </Button>
          <Button type="button" onClick={submit} disabled={isPending || name.trim() === ""}>
            {isPending && <Loader2 className="animate-spin" />}
            Guardar
          </Button>
        </div>
      </DialogFooter>
    </>
  );
}
