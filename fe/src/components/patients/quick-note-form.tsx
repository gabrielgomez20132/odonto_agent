"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { Loader2, NotebookPen } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { addClinicalNote } from "@/server/actions/patients";

const formSchema = z.object({
  title: z.string().trim().max(160).optional(),
  content: z.string().trim().min(3, "Escribi la evolucion de la consulta").max(8000),
});

type Values = z.infer<typeof formSchema>;

/** Nota clinica rapida: lo que el profesional escribe apenas termina la consulta. */
export function QuickNoteForm({ patientId, professionalId }: { patientId: string; professionalId?: string | null }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const form = useForm<Values>({
    resolver: zodResolver(formSchema),
    defaultValues: { title: "", content: "" },
  });

  function onSubmit(values: Values) {
    startTransition(async () => {
      const result = await addClinicalNote({
        patientId,
        professionalId: professionalId ?? null,
        title: values.title,
        content: values.content,
      });

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      form.reset({ title: "", content: "" });
      toast.success("Nota agregada a la evolucion.");
      router.refresh();
    });
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="grid gap-3" noValidate>
        <FormField
          control={form.control}
          name="title"
          render={({ field }) => (
            <FormItem>
              <FormLabel className="sr-only">Titulo</FormLabel>
              <FormControl>
                <Input placeholder="Motivo de la consulta (opcional)" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="content"
          render={({ field }) => (
            <FormItem>
              <FormLabel className="sr-only">Evolucion</FormLabel>
              <FormControl>
                <Textarea rows={4} placeholder="Que se hizo, que se indico, cuando vuelve..." {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <Button type="submit" size="sm" className="justify-self-end" disabled={isPending}>
          {isPending ? <Loader2 className="animate-spin" /> : <NotebookPen />}
          Agregar nota
        </Button>
      </form>
    </Form>
  );
}
