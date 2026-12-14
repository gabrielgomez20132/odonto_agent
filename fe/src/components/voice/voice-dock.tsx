"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Keyboard, Loader2, Mic, MicOff, MonitorPlay, Settings2, Send } from "lucide-react";
import type { VoiceScene } from "@odonto/be/contract";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import {
  DEFAULT_SETTINGS,
  loadSettings,
  saveSettings,
  useVoiceAgent,
  type VoiceSettings,
} from "@/lib/voice/use-voice-agent";

const PATIENT_IN_URL = /\/(?:pacientes|odontograma)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;

const LABEL = {
  idle: "Micrófono apagado",
  listening: "Te escucho…",
  processing: "Procesando…",
  confirm: "¿Confirmás?",
  saved: "Guardado",
  error: "No se pudo",
} as const;

/**
 * Boton del asistente de voz. Vive en todas las pantallas y en la de la TV:
 * prende el micro, muestra lo que se entendio y deja escribir el comando si no
 * hay micro a mano.
 */
export function VoiceDock({
  onScene,
  className,
  showScreenLink = true,
}: {
  onScene?: (scene: VoiceScene) => void;
  className?: string;
  showScreenLink?: boolean;
}) {
  const pathname = usePathname();
  const patientId = PATIENT_IN_URL.exec(pathname)?.[1] ?? null;

  // Solo se muestra dentro de los menues, que no existen en el HTML del servidor.
  const [settings, setSettings] = useState<VoiceSettings>(() =>
    typeof window === "undefined" ? DEFAULT_SETTINGS : loadSettings(),
  );

  const agent = useVoiceAgent({ settings, patientId, onScene });
  const [typed, setTyped] = useState("");

  function update(patch: Partial<VoiceSettings>) {
    const next = { ...settings, ...patch };
    setSettings(next);
    saveSettings(next);
  }

  function submitTyped(event: React.FormEvent) {
    event.preventDefault();
    const text = typed.trim();
    if (!text) return;
    agent.submitText(text);
    setTyped("");
  }

  const live = agent.listening || agent.armed;
  const busy = agent.status === "processing" || agent.status === "saved" || agent.status === "error" || agent.status === "confirm";
  const statusText = !live
    ? LABEL.idle
    : busy
      ? LABEL[agent.status]
      : agent.armed
        ? LABEL.listening
        : settings.wakeEnabled
          ? `Decí “${settings.wakeWord || "odonto"}”`
          : LABEL.idle;

  return (
    <div className={cn("fixed right-4 bottom-4 z-40 flex max-w-[calc(100vw-2rem)] flex-col items-end gap-2 print:hidden", className)}>
      {(agent.reply || agent.heard || agent.error) && (
        <div
          className={cn(
            "bg-popover text-popover-foreground max-w-sm rounded-xl border px-4 py-3 text-sm shadow-lg",
            (agent.error || agent.status === "error") && "border-destructive/50",
          )}
          role="status"
          aria-live="polite"
        >
          {agent.heard && <p className="text-muted-foreground mb-1 text-xs italic">“{agent.heard}”</p>}
          {agent.error ? <p className="text-destructive">{agent.error}</p> : agent.reply && <p>{agent.reply}</p>}
        </div>
      )}

      <div className="bg-popover flex items-center gap-1 rounded-full border p-1.5 shadow-lg">
        <Popover>
          <PopoverTrigger asChild>
            <Button type="button" variant="ghost" size="icon" className="size-9 rounded-full" aria-label="Escribir un comando">
              <Keyboard className="size-4" />
            </Button>
          </PopoverTrigger>
          <PopoverContent side="top" align="end" className="w-80">
            <form onSubmit={submitTyped} className="grid gap-2">
              <Label htmlFor="voz-texto">Escribir un comando</Label>
              <div className="flex gap-2">
                <Input
                  id="voz-texto"
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  placeholder="extracción de pieza 18"
                  autoComplete="off"
                />
                <Button type="submit" size="icon" aria-label="Enviar">
                  <Send className="size-4" />
                </Button>
              </div>
              <p className="text-muted-foreground text-xs">Sirve para probar sin micrófono. Decí o escribí “ayuda” para ver ejemplos.</p>
            </form>
          </PopoverContent>
        </Popover>

        <Popover>
          <PopoverTrigger asChild>
            <Button type="button" variant="ghost" size="icon" className="size-9 rounded-full" aria-label="Configurar la voz">
              <Settings2 className="size-4" />
            </Button>
          </PopoverTrigger>
          <PopoverContent side="top" align="end" className="w-80">
            <div className="grid gap-4 text-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="grid gap-0.5">
                  <Label htmlFor="voz-wake">Palabra de activación</Label>
                  <span className="text-muted-foreground text-xs">
                    El micrófono queda escuchando y solo actúa si dicen la palabra. Apagada: se habla tocando el botón.
                  </span>
                </div>
                <Switch id="voz-wake" checked={settings.wakeEnabled} onCheckedChange={(v) => update({ wakeEnabled: v })} />
              </div>

              {settings.wakeEnabled && (
                <div className="grid gap-1.5">
                  <Label htmlFor="voz-word">Palabra</Label>
                  <Input
                    id="voz-word"
                    value={settings.wakeWord}
                    onChange={(e) => update({ wakeWord: e.target.value })}
                    placeholder="odonto"
                  />
                </div>
              )}

              <div className="flex items-start justify-between gap-3">
                <div className="grid gap-0.5">
                  <Label htmlFor="voz-conv">Conversación continua</Label>
                  <span className="text-muted-foreground text-xs">
                    Después de la palabra seguís dando órdenes sin repetirla. Se cierra sola tras un minuto sin hablar o
                    al decir “listo”.
                  </span>
                </div>
                <Switch
                  id="voz-conv"
                  checked={settings.conversation}
                  onCheckedChange={(v) => update({ conversation: v })}
                />
              </div>

              <div className="flex items-start justify-between gap-3">
                <div className="grid gap-0.5">
                  <Label htmlFor="voz-auto">Guardar sin confirmar</Label>
                  <span className="text-muted-foreground text-xs">
                    Por defecto pregunta “¿Confirmás?” antes de escribir en la historia clínica.
                  </span>
                </div>
                <Switch id="voz-auto" checked={settings.autoConfirm} onCheckedChange={(v) => update({ autoConfirm: v })} />
              </div>

              <div className="flex items-center justify-between gap-3">
                <Label htmlFor="voz-speak">Responder en voz alta</Label>
                <Switch id="voz-speak" checked={settings.speakReplies} onCheckedChange={(v) => update({ speakReplies: v })} />
              </div>

              {showScreenLink && (
                <Button asChild variant="outline" size="sm">
                  <Link href="/pantalla" target="_blank">
                    <MonitorPlay /> Abrir pantalla del consultorio
                  </Link>
                </Button>
              )}

              <p className="text-muted-foreground border-t pt-3 text-xs">
                El reconocimiento de voz lo hace el navegador (Chrome o Edge) y el audio se procesa en los servidores de su
                proveedor. Con la palabra de activación, lo que se dice fuera de una conversación no llega a este sistema.
              </p>
            </div>
          </PopoverContent>
        </Popover>

        {agent.armed && agent.status !== "processing" && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-9 rounded-full px-3 text-xs"
            onClick={agent.endSession}
            title="Terminar la conversación (o decí “listo”)"
          >
            Terminar
          </Button>
        )}
        <Button
          type="button"
          onClick={agent.toggle}
          disabled={!agent.supported}
          variant={live ? "default" : "secondary"}
          className={cn("h-9 gap-2 rounded-full px-3 sm:px-4", agent.armed && "ring-primary/40 ring-4")}
          aria-label={agent.supported ? statusText : "Sin micrófono"}
          aria-pressed={agent.listening}
          title={agent.supported ? undefined : "Este navegador no tiene reconocimiento de voz. Usá Chrome o Edge."}
        >
          {agent.status === "processing" ? (
            <Loader2 className="size-4 animate-spin" />
          ) : agent.listening || agent.armed ? (
            <Mic className="size-4" />
          ) : (
            <MicOff className="size-4" />
          )}
          <span className="hidden text-sm sm:inline">{agent.supported ? statusText : "Sin micrófono"}</span>
        </Button>
      </div>
    </div>
  );
}
