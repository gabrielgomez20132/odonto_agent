"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Bot, Hand, Loader2, Send, User } from "lucide-react";
import {
  BOT_STATE_LABEL,
  type BotConversationDto,
  type BotStatusDto,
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDateTime } from "@/lib/format";
import { replyAsHuman, setBotHandoff, simulateBotMessage } from "@/server/actions/bot";

export function BotConsole({ status }: { status: BotStatusDto }) {
  const [selectedId, setSelectedId] = useState<string | null>(
    status.conversations[0]?.id ?? null,
  );
  // Si la elegida ya no esta (o nunca se eligio), se muestra la mas reciente.
  const selected =
    status.conversations.find((conversation) => conversation.id === selectedId) ??
    status.conversations[0] ??
    null;

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[22rem_1fr]">
      <div className="grid content-start gap-6">
        <Simulator onConversation={setSelectedId} />

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Conversaciones</CardTitle>
            <CardDescription>
              Las charlas de los pacientes con el asistente, de la mas reciente a la mas vieja.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2">
            {status.conversations.length === 0 && (
              <p className="text-muted-foreground text-sm">
                Todavia no hablo nadie. Probá el simulador de arriba.
              </p>
            )}

            {status.conversations.map((conversation) => (
              <button
                key={conversation.id}
                type="button"
                onClick={() => setSelectedId(conversation.id)}
                className={`grid gap-1 rounded-lg border px-3 py-2 text-left transition-colors ${
                  conversation.id === selectedId ? "bg-accent" : "hover:bg-accent/60"
                }`}
              >
                <span className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">
                    {conversation.patientName ?? `+${conversation.phone}`}
                  </span>
                  {conversation.handoff && (
                    <Badge variant="warning" className="text-[10px]">
                      Con una persona
                    </Badge>
                  )}
                </span>
                <span className="text-muted-foreground text-xs">
                  {BOT_STATE_LABEL[conversation.state]}
                  {conversation.lastInboundAt
                    ? ` · ${formatDateTime(conversation.lastInboundAt)}`
                    : ""}
                </span>
              </button>
            ))}
          </CardContent>
        </Card>
      </div>

      {selected ? (
        <Conversation key={selected.id} conversation={selected} />
      ) : (
        <Card>
          <CardContent className="text-muted-foreground py-16 text-center text-sm">
            Elegí una conversacion para leerla.
          </CardContent>
        </Card>
      )}
    </div>
  );
}

/** Escribir como si fueras el paciente, sin numero de WhatsApp de por medio. */
function Simulator({ onConversation }: { onConversation: (id: string) => void }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [phone, setPhone] = useState("+54 9 11 5555-0000");
  const [text, setText] = useState("hola");

  function enviar() {
    startTransition(async () => {
      const result = await simulateBotMessage({ phone, text });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      // El panel de la derecha pasa a mostrar esta charla, que es la que te importa.
      onConversation(result.data.conversationId);
      setText("");
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Probar el asistente</CardTitle>
        <CardDescription>
          Escribí como si fueras el paciente. Entra por la misma puerta que WhatsApp, pero no sale
          ningun mensaje afuera.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        <div className="grid gap-2">
          <Label htmlFor="sim-phone">Celular del paciente</Label>
          <Input
            id="sim-phone"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            inputMode="tel"
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="sim-text">Mensaje</Label>
          <div className="flex gap-2">
            <Input
              id="sim-text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && text.trim()) enviar();
              }}
              placeholder="necesito un turno"
            />
            <Button onClick={enviar} disabled={isPending || !text.trim()} aria-label="Enviar">
              {isPending ? <Loader2 className="animate-spin" /> : <Send />}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function Conversation({ conversation }: { conversation: BotConversationDto }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [text, setText] = useState("");

  function cambiarHandoff() {
    startTransition(async () => {
      const result = await setBotHandoff(conversation.id, !conversation.handoff);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(
        conversation.handoff ? "El asistente vuelve a atender." : "Tomaste la conversacion.",
      );
      router.refresh();
    });
  }

  function responder() {
    startTransition(async () => {
      const result = await replyAsHuman(conversation.id, { text });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setText("");
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          {conversation.patientName ?? `+${conversation.phone}`}
        </CardTitle>
        <CardDescription>
          {BOT_STATE_LABEL[conversation.state]}
          {conversation.patientId ? " · " : ""}
          {conversation.patientId && (
            <Link href={`/pacientes/${conversation.patientId}`} className="underline">
              ver la ficha
            </Link>
          )}
        </CardDescription>
        <CardAction>
          <Button size="sm" variant={conversation.handoff ? "outline" : "default"} onClick={cambiarHandoff} disabled={isPending}>
            <Hand /> {conversation.handoff ? "Devolver al asistente" : "Tomar la conversacion"}
          </Button>
        </CardAction>
      </CardHeader>

      <CardContent className="grid gap-4">
        <div className="grid max-h-[32rem] gap-2 overflow-y-auto pr-1">
          {conversation.messages.map((message) => {
            const entrante = message.direction === "entrante";
            return (
              <div
                key={message.id}
                className={`flex gap-2 ${entrante ? "" : "flex-row-reverse"}`}
              >
                <span
                  className={`mt-1 flex size-6 shrink-0 items-center justify-center rounded-full ${
                    entrante ? "bg-muted" : "bg-primary/10"
                  }`}
                  aria-hidden
                >
                  {entrante ? <User className="size-3" /> : <Bot className="size-3" />}
                </span>
                <div
                  className={`max-w-[80%] rounded-lg px-3 py-2 text-sm whitespace-pre-line ${
                    entrante ? "bg-muted" : "bg-primary/10"
                  }`}
                >
                  {message.body}
                  <span className="text-muted-foreground mt-1 block text-[10px]">
                    {formatDateTime(message.createdAt)}
                  </span>
                </div>
              </div>
            );
          })}
          {conversation.messages.length === 0 && (
            <p className="text-muted-foreground text-sm">Sin mensajes todavia.</p>
          )}
        </div>

        {conversation.handoff && (
          <div className="flex gap-2 border-t pt-4">
            <Input
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && text.trim()) responder();
              }}
              placeholder="Escribile al paciente..."
              aria-label="Mensaje para el paciente"
            />
            <Button onClick={responder} disabled={isPending || !text.trim()}>
              {isPending ? <Loader2 className="animate-spin" /> : <Send />}
              Enviar
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
