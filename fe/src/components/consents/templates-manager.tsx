"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { CONSENT_PLACEHOLDERS, type ConsentTemplateDto } from "@odonto/be/contract";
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
import {
  createConsentTemplate,
  deleteConsentTemplate,
  updateConsentTemplate,
} from "@/server/actions/consents";

/**
 * ABM de plantillas. Editar una no toca los consentimientos ya firmados: cada
 * documento guarda su propia copia del texto y la version con la que se emitio.
 */
export function TemplatesManager({ templates }: { templates: ConsentTemplateDto[] }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [editing, setEditing] = useState<ConsentTemplateDto | "nueva" | null>(null);

  function remove(template: ConsentTemplateDto) {
    startTransition(async () => {
      const result = await deleteConsentTemplate(template.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Plantilla borrada.");
      router.refresh();
    });
  }

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Plantillas de consentimiento</CardTitle>
          <CardDescription>
            Son un punto de partida: revisalas y adaptalas a tu practica antes de usarlas.
          </CardDescription>
          <CardAction>
            <Button size="sm" onClick={() => setEditing("nueva")}>
              <Plus /> Nueva
            </Button>
          </CardAction>
        </CardHeader>

        <CardContent className="grid gap-3">
          {templates.length === 0 && (
            <p className="text-muted-foreground rounded-lg border border-dashed px-4 py-10 text-center text-sm">
              Todavia no hay plantillas cargadas.
            </p>
          )}

          {templates.map((template) => (
            <article key={template.id} className="rounded-lg border p-4">
              <header className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{template.title}</span>
                <Badge variant="outline" className="text-[10px]">
                  {template.code} v{template.version}
                </Badge>
                {!template.isActive && <Badge variant="secondary">Desactivada</Badge>}
                <span className="text-muted-foreground ml-auto text-xs">
                  {template.usageCount === 0
                    ? "Sin usar"
                    : `${template.usageCount} ${template.usageCount === 1 ? "consentimiento" : "consentimientos"}`}
                </span>
              </header>

              <p className="text-muted-foreground mt-2 line-clamp-2 text-sm">{template.body}</p>

              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => setEditing(template)}>
                  <Pencil /> Editar
                </Button>
                {template.usageCount === 0 && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive"
                    onClick={() => remove(template)}
                    disabled={isPending}
                  >
                    <Trash2 /> Borrar
                  </Button>
                )}
              </div>
            </article>
          ))}
        </CardContent>
      </Card>

      <TemplateDialog template={editing} onOpenChange={() => setEditing(null)} />
    </>
  );
}

function TemplateDialog({
  template,
  onOpenChange,
}: {
  template: ConsentTemplateDto | "nueva" | null;
  onOpenChange: (open: boolean) => void;
}) {
  const isNew = template === "nueva";

  return (
    <Dialog open={template !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{isNew ? "Nueva plantilla" : "Editar plantilla"}</DialogTitle>
          <DialogDescription>
            Los consentimientos ya firmados no cambian. Si editás el texto, sube la version.
          </DialogDescription>
        </DialogHeader>

        {template !== null && (
          <TemplateForm
            template={isNew ? null : template}
            onDone={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function TemplateForm({
  template,
  onDone,
}: {
  template: ConsentTemplateDto | null;
  onDone: () => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [code, setCode] = useState(template?.code ?? "");
  const [title, setTitle] = useState(template?.title ?? "");
  const [body, setBody] = useState(template?.body ?? "");
  const [footer, setFooter] = useState(template?.footer ?? "");
  const [isActive, setIsActive] = useState(template?.isActive ?? true);

  function submit() {
    startTransition(async () => {
      const values = {
        code: code.trim(),
        title: title.trim(),
        body: body.trim(),
        footer: footer.trim() || undefined,
        isActive,
      };

      const result = template
        ? await updateConsentTemplate(template.id, values)
        : await createConsentTemplate(values);

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(template ? "Plantilla guardada." : "Plantilla creada.");
      onDone();
      router.refresh();
    });
  }

  return (
    <>
      <div className="grid gap-4">
        <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
          <div className="grid gap-2">
            <Label htmlFor="template-code">Codigo</Label>
            <Input
              id="template-code"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ""))}
              placeholder="EXODONCIA"
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="template-title">Titulo</Label>
            <Input id="template-title" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
        </div>

        <div className="grid gap-2">
          <Label htmlFor="template-body">Texto</Label>
          <Textarea
            id="template-body"
            rows={14}
            className="font-mono text-xs"
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
          <div className="flex flex-wrap gap-1.5">
            {CONSENT_PLACEHOLDERS.map((placeholder) => (
              <button
                key={placeholder.token}
                type="button"
                title={placeholder.label}
                className="bg-muted hover:bg-accent rounded px-2 py-1 font-mono text-[11px]"
                onClick={() => setBody((current) => `${current}${placeholder.token}`)}
              >
                {placeholder.token}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-2">
          <Label htmlFor="template-footer">Aclaracion arriba de la firma</Label>
          <Textarea
            id="template-footer"
            rows={3}
            value={footer}
            onChange={(e) => setFooter(e.target.value)}
          />
        </div>

        <div className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2">
          <div className="grid gap-0.5">
            <Label htmlFor="template-active" className="font-normal">
              Disponible al emitir
            </Label>
            <span className="text-muted-foreground text-xs">
              Desactivala si dejaste de usarla: los consentimientos viejos siguen igual.
            </span>
          </div>
          <Switch id="template-active" checked={isActive} onCheckedChange={setIsActive} />
        </div>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={isPending}>
          Cancelar
        </Button>
        <Button
          type="button"
          onClick={submit}
          disabled={isPending || code.trim().length < 2 || title.trim().length < 4 || body.trim().length < 20}
        >
          {isPending && <Loader2 className="animate-spin" />}
          Guardar
        </Button>
      </DialogFooter>
    </>
  );
}
