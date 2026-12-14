import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Stethoscope } from "lucide-react";
import { getCurrentUser } from "@/server/session";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Ingresar" };

export default async function LoginPage() {
  const user = await getCurrentUser();
  if (user) redirect("/panel");

  return (
    <main className="grid min-h-svh lg:grid-cols-2">
      <div className="flex flex-col gap-4 p-6 md:p-10">
        <div className="flex items-center gap-2 font-semibold">
          <span className="bg-primary text-primary-foreground flex size-8 items-center justify-center rounded-lg">
            <Stethoscope className="size-4" />
          </span>
          Odonto
        </div>

        <div className="flex flex-1 items-center justify-center">
          <div className="w-full max-w-sm">
            <LoginForm />
          </div>
        </div>
      </div>

      <div className="bg-muted relative hidden lg:block">
        <div className="from-primary/15 via-background to-background absolute inset-0 bg-gradient-to-br" />
        <div className="relative flex h-full flex-col justify-end gap-3 p-12">
          <h2 className="text-3xl leading-tight font-semibold tracking-tight text-balance">
            Todo lo que necesitas para gestionar tu consultorio.
          </h2>
          <p className="text-muted-foreground max-w-md text-sm text-pretty">
            Historia clinica, agenda por sillon y profesional, odontograma completo, radiografias en la nube y
            recordatorios automaticos al celular del paciente.
          </p>
        </div>
      </div>
    </main>
  );
}
