"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { AlertCircle, Loader2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { signInWithCredentials } from "./actions";

const schema = z.object({
  email: z.string().min(1, "Ingresa tu email").email("Email invalido"),
  password: z.string().min(1, "Ingresa tu contrasena"),
});

type Values = z.infer<typeof schema>;

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  /**
   * Hasta que React no toma el formulario, el submit lo haria el navegador solo
   * y mandaria email y contrasena en la URL, que ademas queda en el historial.
   * Con el boton deshabilitado no hay click ni Enter que lo dispare.
   */
  const listo = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { email: "", password: "" },
  });

  function onSubmit(values: Values) {
    setError(null);
    startTransition(async () => {
      const result = await signInWithCredentials(values);
      if (result?.error) {
        setError(result.error);
        return;
      }
      router.replace(params.get("callbackUrl") ?? "/panel");
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1.5 text-center">
        <h1 className="text-2xl font-semibold tracking-tight">Ingresar</h1>
        <p className="text-muted-foreground text-sm text-balance">
          Entra con la cuenta que te dio el administrador del consultorio.
        </p>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertCircle />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="grid gap-4" noValidate>
          <FormField
            control={form.control}
            name="email"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Email</FormLabel>
                <FormControl>
                  <Input type="email" autoComplete="email" placeholder="vos@consultorio.com" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="password"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Contrasena</FormLabel>
                <FormControl>
                  <Input type="password" autoComplete="current-password" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <Button type="submit" className="w-full" disabled={isPending || !listo}>
            {isPending && <Loader2 className="animate-spin" />}
            Ingresar
          </Button>
        </form>
      </Form>
    </div>
  );
}
