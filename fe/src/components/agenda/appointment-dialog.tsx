"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { AlertTriangle, Loader2, MessageCircle, Trash2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { appointmentSchema, appointmentStatuses, STATUS_LABEL, type AppointmentInput } from "@/lib/validations/appointment";
import { deleteAppointment, saveAppointment } from "@/server/actions/appointments";
import { createPatient } from "@/server/actions/patients";
import { cn } from "@/lib/utils";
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

  // Paciente: uno que ya existe (buscador) o uno nuevo que se crea al agendar.
  const [patientMode, setPatientMode] = useState<"existente" | "nuevo">("existente");
  const [newPatient, setNewPatient] = useState<NewPatient>({ firstName: "", lastName: "", mobile: "", docNumber: "" });
  const [newPatientErrors, setNewPatientErrors] = useState<Partial<Record<keyof NewPatient, string>>>({});
  const [pickedLabel, setPickedLabel] = useState(patientLabel);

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

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();

    if (patientMode === "nuevo") {
      const errors = validateNewPatient(newPatient);
      setNewPatientErrors(errors);
      if (Object.keys(errors).length > 0) return;

      const created = await createPatient({
        firstName: newPatient.firstName,
        lastName: newPatient.lastName,
        mobile: newPatient.mobile,
        docNumber: newPatient.docNumber,
        remindersOptIn: true,
      });
      if (!created.ok) {
        toast.error(created.error);
        return;
      }

      // Si el turno choca con otro y hay que reintentar, el paciente ya existe:
      // se pasa al buscador con el recien creado elegido para no duplicarlo.
      form.setValue("patientId", created.data.id);
      form.setValue("isFirstVisit", true);
      setPickedLabel(`${newPatient.lastName.trim()}, ${newPatient.firstName.trim()}`);
      setPatientMode("existente");
    }

    await form.handleSubmit((values) => submit(values))();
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
          <form onSubmit={onSubmit} className="grid gap-4" noValidate>
            <div className="grid gap-2">
              <Label>Paciente</Label>
              {!isEdit && (
                <div className="bg-muted grid grid-cols-2 gap-1 rounded-lg p-1" role="tablist" aria-label="Tipo de paciente">
                  {(["existente", "nuevo"] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      role="tab"
                      aria-selected={patientMode === mode}
                      onClick={() => setPatientMode(mode)}
                      className={cn(
                        "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                        patientMode === mode
                          ? "bg-background text-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {mode === "existente" ? "Ya es paciente" : "Paciente nuevo"}
                    </button>
                  ))}
                </div>
              )}

              {patientMode === "existente" ? (
                <FormField
                  control={form.control}
                  name="patientId"
                  render={({ field }) => (
                    <FormItem>
                      <FormControl>
                        <PatientPicker
                          value={field.value}
                          onChange={(id, label) => {
                            field.onChange(id);
                            setPickedLabel(label);
                          }}
                          initialLabel={pickedLabel}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              ) : (
                <div className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2">
                  <NewPatientField
                    id="np-first"
                    label="Nombre"
                    value={newPatient.firstName}
                    error={newPatientErrors.firstName}
                    onChange={(v) => setNewPatient({ ...newPatient, firstName: v })}
                    autoComplete="given-name"
                  />
                  <NewPatientField
                    id="np-last"
                    label="Apellido"
                    value={newPatient.lastName}
                    error={newPatientErrors.lastName}
                    onChange={(v) => setNewPatient({ ...newPatient, lastName: v })}
                    autoComplete="family-name"
                  />
                  <NewPatientField
                    id="np-mobile"
                    label="Celular"
                    value={newPatient.mobile}
                    error={newPatientErrors.mobile}
                    onChange={(v) => setNewPatient({ ...newPatient, mobile: v })}
                    type="tel"
                    placeholder="11 2345-6789"
                    autoComplete="tel"
                  />
                  <NewPatientField
                    id="np-doc"
                    label="DNI (opcional)"
                    value={newPatient.docNumber}
                    error={newPatientErrors.docNumber}
                    onChange={(v) => setNewPatient({ ...newPatient, docNumber: v })}
                    inputMode="numeric"
                  />
                  <p className="text-muted-foreground text-xs sm:col-span-2">
                    Se crea la ficha con estos datos al agendar. El resto se completa después desde Pacientes.
                  </p>
                </div>
              )}
            </div>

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

            <div className="bg-muted/50 grid gap-3 rounded-lg border p-3">
              <FormField
                control={form.control}
                name="sendReminder"
                render={({ field }) => (
                  <FormItem className="flex flex-row items-start gap-3">
                    <FormControl>
                      <Checkbox
                        checked={field.value ?? true}
                        onCheckedChange={(checked) => field.onChange(checked === true)}
                        className="mt-0.5"
                      />
                    </FormControl>
                    <div className="grid gap-0.5">
                      <FormLabel className="flex items-center gap-1.5 font-medium">
                        <MessageCircle className="size-4 text-emerald-600" /> Enviar recordatorio por WhatsApp
                      </FormLabel>
                      <p className="text-muted-foreground text-xs">
                        Necesita el celular cargado y que el paciente acepte recordatorios.
                      </p>
                    </div>
                  </FormItem>
                )}
              />

              <div className="border-t" />

              <FormField
                control={form.control}
                name="isOverbook"
                render={({ field }) => (
                  <FormItem className="flex flex-row items-start gap-3">
                    <FormControl>
                      <Checkbox
                        checked={field.value ?? false}
                        onCheckedChange={(checked) => field.onChange(checked === true)}
                        className="mt-0.5 data-[state=checked]:border-orange-500 data-[state=checked]:bg-orange-500"
                      />
                    </FormControl>
                    <div className="grid gap-0.5">
                      <FormLabel className="font-medium">Es un sobreturno</FormLabel>
                      <p className="text-muted-foreground text-xs">
                        Se agenda igual aunque el horario esté ocupado, y queda marcado en la agenda.
                      </p>
                    </div>
                  </FormItem>
                )}
              />
            </div>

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
    sendReminder: true,
    isOverbook: false,
  };
}

type NewPatient = { firstName: string; lastName: string; mobile: string; docNumber: string };

function validateNewPatient(values: NewPatient): Partial<Record<keyof NewPatient, string>> {
  const errors: Partial<Record<keyof NewPatient, string>> = {};
  if (values.firstName.trim().length < 2) errors.firstName = "El nombre es obligatorio";
  if (values.lastName.trim().length < 2) errors.lastName = "El apellido es obligatorio";
  if (values.mobile.trim() && values.mobile.replace(/\D/g, "").length < 8) errors.mobile = "Celular invalido";
  return errors;
}

function NewPatientField({
  id,
  label,
  value,
  error,
  onChange,
  ...input
}: {
  id: string;
  label: string;
  value: string;
  error?: string;
  onChange: (value: string) => void;
} & Omit<React.ComponentProps<typeof Input>, "id" | "value" | "onChange">) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={Boolean(error)} {...input} />
      {error && <p className="text-destructive text-xs">{error}</p>}
    </div>
  );
}
