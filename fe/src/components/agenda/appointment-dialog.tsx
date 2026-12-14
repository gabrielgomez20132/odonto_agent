"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { AlertTriangle, Loader2, Trash2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { appointmentSchema, appointmentStatuses, STATUS_LABEL, type AppointmentInput } from "@/lib/validations/appointment";
import { deleteAppointment, saveAppointment } from "@/server/actions/appointments";
import { PatientPicker } from "./patient-picker";

export type DialogOptions = {
  locations: { id: string; name: string }[];
  professionals: { id: string; firstName: string; lastName: string; color: string }[];
  chairs: { id: string; name: string; locationId: string }[];
  practices: { id: string; name: string; category: string; defaultDurationMin: number }[];
};

export type DialogState =
  | { mode: "closed" }
  | { mode: "create"; defaults: Partial<AppointmentInput>; patientLabel?: string }
  | { mode: "edit"; values: AppointmentInput; patientLabel: string };

export function AppointmentDialog({
  state,
  onOpenChange,
  options,
}: {
  state: DialogState;
  onOpenChange: (open: boolean) => void;
  options: DialogOptions;
}) {
  const isOpen = state.mode !== "closed";

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{state.mode === "edit" ? "Editar turno" : "Nuevo turno"}</DialogTitle>
          <DialogDescription>
            El paciente recibe el recordatorio automatico si tiene celular cargado y lo tiene activado.
          </DialogDescription>
        </DialogHeader>

        {/* La key remonta el formulario al cambiar de turno: asi el estado
            arranca limpio sin sincronizarlo con un efecto. */}
        {state.mode !== "closed" && (
          <AppointmentForm
            key={formKey(state)}
            isEdit={state.mode === "edit"}
            options={options}
            patientLabel={state.patientLabel}
            initialValues={
              state.mode === "edit" ? state.values : { ...emptyValues(options), ...state.defaults }
            }
            onDone={() => onOpenChange(false)}
            onCancel={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function formKey(state: DialogState): string {
  if (state.mode === "edit") return `edit-${state.values.id}`;
  if (state.mode === "create") {
    const { date, time, chairId, professionalId } = state.defaults;
    return `create-${date}-${time}-${chairId}-${professionalId}`;
  }
  return "closed";
}

function AppointmentForm({
  initialValues,
  patientLabel,
  isEdit,
  options,
  onDone,
  onCancel,
}: {
  initialValues: AppointmentInput;
  patientLabel?: string;
  isEdit: boolean;
  options: DialogOptions;
  onDone: () => void;
  onCancel: () => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [conflict, setConflict] = useState<string | null>(null);

  const form = useForm<AppointmentInput>({
    resolver: zodResolver(appointmentSchema),
    defaultValues: initialValues,
  });

  const locationId = useWatch({ control: form.control, name: "locationId" });
  const availableChairs = options.chairs.filter((chair) => chair.locationId === locationId);

  function submit(values: AppointmentInput, force = false) {
    startTransition(async () => {
      const result = await saveAppointment(values, { force });

      if (!result.ok) {
        // La API marca con un codigo los conflictos que se pueden forzar.
        if (
          result.code === "AppointmentConflict" ||
          result.code === "AppointmentOutsideHours" ||
          result.code === "AppointmentBlocked"
        ) {
          setConflict(result.error);
          return;
        }
        toast.error(result.error);
        if (result.fieldErrors) {
          for (const [field, messages] of Object.entries(result.fieldErrors)) {
            form.setError(field as keyof AppointmentInput, { message: messages[0] });
          }
        }
        return;
      }

      toast.success(isEdit ? "Turno actualizado." : "Turno agendado.");
      onDone();
      router.refresh();
    });
  }

  function remove() {
    const id = initialValues.id;
    if (!id) return;
    startTransition(async () => {
      await deleteAppointment(id);
      toast.success("Turno eliminado.");
      onDone();
      router.refresh();
    });
  }

  return (
    <>
        {conflict && (
          <Alert variant="warning">
            <AlertTriangle />
            <AlertDescription className="grid gap-2">
              <span>{conflict}</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="w-fit"
                onClick={() => submit(form.getValues(), true)}
                disabled={isPending}
              >
                Agendar igual
              </Button>
            </AlertDescription>
          </Alert>
        )}

        <Form {...form}>
          <form onSubmit={form.handleSubmit((values) => submit(values))} className="grid gap-4" noValidate>
            <FormField
              control={form.control}
              name="patientId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Paciente</FormLabel>
                  <FormControl>
                    <PatientPicker
                      value={field.value}
                      onChange={(id) => field.onChange(id)}
                      initialLabel={patientLabel}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="professionalId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Profesional</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Elegi un profesional" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {options.professionals.map((professional) => (
                          <SelectItem key={professional.id} value={professional.id}>
                            <span className="size-2 rounded-full" style={{ backgroundColor: professional.color }} />
                            {professional.lastName}, {professional.firstName}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="locationId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Sede</FormLabel>
                    <Select
                      onValueChange={(value) => {
                        field.onChange(value);
                        form.setValue("chairId", "sin-sillon");
                      }}
                      value={field.value}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Elegi una sede" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {options.locations.map((location) => (
                          <SelectItem key={location.id} value={location.id}>
                            {location.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="chairId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Sillon</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value ?? "sin-sillon"}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="sin-sillon">Sin asignar</SelectItem>
                        {availableChairs.map((chair) => (
                          <SelectItem key={chair.id} value={chair.id}>
                            {chair.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="practiceId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Practica</FormLabel>
                    <Select
                      onValueChange={(value) => {
                        field.onChange(value);
                        const practice = options.practices.find((p) => p.id === value);
                        if (practice) form.setValue("durationMin", practice.defaultDurationMin);
                      }}
                      value={field.value ?? "sin-practica"}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="sin-practica">Sin especificar</SelectItem>
                        {options.practices.map((practice) => (
                          <SelectItem key={practice.id} value={practice.id}>
                            {practice.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <FormField
                control={form.control}
                name="date"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Fecha</FormLabel>
                    <FormControl>
                      <Input type="date" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="time"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Hora</FormLabel>
                    <FormControl>
                      <Input type="time" step={300} {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="durationMin"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Duracion (min)</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        min={5}
                        max={480}
                        step={5}
                        name={field.name}
                        ref={field.ref}
                        onBlur={field.onBlur}
                        value={String(field.value ?? 30)}
                        onChange={(event) => field.onChange(Number(event.target.value))}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="status"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Estado</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {appointmentStatuses.map((status) => (
                          <SelectItem key={status} value={status}>
                            {STATUS_LABEL[status]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="isFirstVisit"
                render={({ field }) => (
                  <FormItem className="flex items-center justify-between gap-3 rounded-lg border px-3">
                    <FormLabel className="font-normal">Primera consulta</FormLabel>
                    <FormControl>
                      <Switch checked={field.value} onCheckedChange={field.onChange} />
                    </FormControl>
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name="reason"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Motivo</FormLabel>
                  <FormControl>
                    <Input placeholder="Control, dolor en molar inferior, urgencia..." {...field} value={field.value ?? ""} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="notes"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Notas internas</FormLabel>
                  <FormControl>
                    <Textarea rows={2} {...field} value={field.value ?? ""} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <DialogFooter className="gap-2 sm:justify-between">
              {isEdit ? (
                <Button type="button" variant="ghost" onClick={remove} disabled={isPending} className="text-destructive">
                  <Trash2 /> Eliminar
                </Button>
              ) : (
                <span />
              )}

              <div className="flex gap-2">
                <Button type="button" variant="outline" onClick={onCancel} disabled={isPending}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={isPending}>
                  {isPending && <Loader2 className="animate-spin" />}
                  {isEdit ? "Guardar" : "Agendar"}
                </Button>
              </div>
            </DialogFooter>
          </form>
        </Form>
    </>
  );
}

function emptyValues(options: DialogOptions): AppointmentInput {
  return {
    patientId: "",
    professionalId: options.professionals[0]?.id ?? "",
    locationId: options.locations[0]?.id ?? "",
    chairId: "sin-sillon",
    practiceId: "sin-practica",
    date: new Date().toISOString().slice(0, 10),
    time: "09:00",
    durationMin: 30,
    status: "programado",
    reason: "",
    notes: "",
    isFirstVisit: false,
  };
}
