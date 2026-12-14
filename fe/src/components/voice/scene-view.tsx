"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  CircleCheck,
  FileSignature,
  ImageOff,
  Loader2,
  Mic,
  MessageCircleCheck,
  ShieldQuestion,
} from "lucide-react";
import type { ToothFindingDto, VoiceScene, VoiceStatus } from "@odonto/be/contract";
import { OdontogramChart } from "@/components/odontogram/odontogram-chart";
import { OdontogramLegend } from "@/components/odontogram/odontogram-legend";
import { cn } from "@/lib/utils";
import { QrCode } from "./qr-code";

const MONEY = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });

/** Un "guardado" o un error se quedan unos segundos y la pantalla vuelve a esperar. */
const SETTLE_MS = 7000;
const STALE_MS = 20000;

export function effectiveStatus(scene: VoiceScene, now: number): VoiceStatus {
  const age = now - new Date(scene.updatedAt).getTime();
  if ((scene.status === "saved" || scene.status === "error") && age > SETTLE_MS) return "idle";
  // Red de seguridad: si algo corto la comunicacion, "Procesando" no queda para siempre.
  if (scene.status === "processing" && age > STALE_MS) return "idle";
  return scene.status;
}

const STATUS: Record<VoiceStatus, { label: string; dot: string; ring: string }> = {
  idle: { label: "En espera", dot: "bg-slate-400", ring: "border-slate-600" },
  listening: { label: "Escuchando", dot: "bg-sky-400 animate-pulse", ring: "border-sky-500/60" },
  processing: { label: "Procesando", dot: "bg-amber-400 animate-pulse", ring: "border-amber-500/60" },
  confirm: { label: "¿Confirmás?", dot: "bg-violet-400 animate-pulse", ring: "border-violet-500/60" },
  saved: { label: "Información guardada", dot: "bg-emerald-400", ring: "border-emerald-500/60" },
  error: { label: "No se pudo", dot: "bg-red-400", ring: "border-red-500/60" },
};

export function StatusPill({ status }: { status: VoiceStatus }) {
  const s = STATUS[status];
  return (
    <div className={cn("flex items-center gap-3 rounded-full border bg-slate-900/80 px-5 py-2.5 text-sm font-medium tracking-wide uppercase", s.ring)}>
      <span className={cn("size-2.5 rounded-full", s.dot)} />
      <span className="text-slate-300">Odonto</span>
      <span className="text-slate-500">·</span>
      <span>{s.label}</span>
    </div>
  );
}

/**
 * Lo que se ve en la TV del consultorio. Esta pensado para leerse de lejos:
 * poco texto, letra grande y alto contraste.
 */
export function SceneView({
  scene,
  clinicName,
  locationName = null,
}: {
  scene: VoiceScene;
  clinicName: string;
  /** Sede de esta pantalla (null si la clinica tiene una sola). */
  locationName?: string | null;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const status = effectiveStatus(scene, now);

  return (
    <div className="flex min-h-svh flex-col bg-slate-950 text-slate-50">
      <header className="flex items-center justify-between gap-4 px-8 py-5">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium tracking-wide text-slate-400 uppercase">
            {clinicName}
            {(scene.location ?? locationName) && <span className="text-sky-300"> · {scene.location ?? locationName}</span>}
          </p>
          <h1 className="truncate text-3xl font-semibold">{scene.patient?.name ?? "Sin paciente"}</h1>
          {scene.attending && (
            <p className="mt-1 truncate text-lg text-slate-300">
              Atiende: <span className="font-medium text-white">{scene.attending.name}</span>
              {scene.attending.detail && <span className="text-slate-400"> · {scene.attending.detail}</span>}
            </p>
          )}
        </div>
        <StatusPill status={status} />
      </header>

      <main className="flex flex-1 items-center justify-center px-8 pb-4">
        <div className="w-full max-w-6xl">
          {scene.view === "inicio" && <Inicio now={now} />}
          {scene.view === "odontograma" && <Odontograma scene={scene} />}
          {scene.view === "presupuesto" && <Presupuesto scene={scene} />}
          {scene.view === "radiografia" && <Radiografia scene={scene} />}
          {scene.view === "educacion" && <Educacion scene={scene} />}
          {scene.view === "consentimiento" && <Consentimiento scene={scene} />}
          {scene.view === "whatsapp" && <WhatsApp scene={scene} />}
          {scene.view === "turnos" && <Turnos scene={scene} />}
        </div>
      </main>

      <footer className="min-h-28 px-8 pt-2 pb-8 text-center">
        {status === "processing" && (
          <p className="flex items-center justify-center gap-3 text-2xl text-amber-300">
            <Loader2 className="size-6 animate-spin" /> Procesando…
          </p>
        )}
        {scene.heard && <p className="text-3xl font-medium text-white">“{scene.heard}”</p>}
        {scene.message && status !== "processing" && (
          <p className={cn("mt-2 text-2xl", status === "error" ? "text-red-300" : status === "confirm" ? "text-violet-300" : "text-sky-300")}>
            {scene.message}
          </p>
        )}
      </footer>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function Inicio({ now }: { now: number }) {
  const time = new Date(now).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" });
  return (
    <div className="grid place-items-center gap-8 text-center">
      <p className="text-8xl font-light tabular-nums">{time}</p>
      <p className="flex items-center gap-3 text-3xl text-slate-300">
        <Mic className="size-8 text-sky-400" /> Decí <span className="font-semibold text-white">“Odonto”</span> y pedime algo
      </p>
      <ul className="grid gap-2 text-xl text-slate-400">
        <li>“Atendemos a Diego Arrechea”</li>
        <li>“Extracción de pieza 18”</li>
        <li>“Agregá un implante en la pieza 36 al presupuesto”</li>
        <li>“Mostrá la radiografía”</li>
      </ul>
    </div>
  );
}

function Odontograma({ scene }: { scene: VoiceScene }) {
  const odontogram = scene.odontogram;
  const teeth = useMemo(() => new Map((odontogram?.teeth ?? []).map((t) => [t.toothNumber, t])), [odontogram]);
  const findings = useMemo(() => {
    const map = new Map<number, ToothFindingDto[]>();
    for (const f of odontogram?.findings ?? []) {
      const list = map.get(f.toothNumber) ?? [];
      list.push(f);
      map.set(f.toothNumber, list);
    }
    return map;
  }, [odontogram]);

  if (!odontogram) return <p className="text-center text-2xl text-slate-400">Sin datos de odontograma.</p>;

  return (
    <div className="grid gap-4">
      <div className="rounded-3xl bg-white p-6 text-slate-900 shadow-2xl">
        <OdontogramChart teeth={teeth} findings={findings} highlightTeeth={scene.highlight} readOnly />
      </div>
      <div className="flex justify-center rounded-xl bg-white/95 px-4 py-2 text-slate-700">
        <OdontogramLegend />
      </div>
    </div>
  );
}

function Presupuesto({ scene }: { scene: VoiceScene }) {
  const plan = scene.plan;
  if (!plan) return <p className="text-center text-2xl text-slate-400">Este paciente no tiene presupuesto abierto.</p>;

  const items = plan.items.filter((i) => i.status !== "cancelado");
  const listTotal = items.reduce((n, i) => n + Math.max(i.unitPrice * i.quantity - i.coveredAmount, 0), 0);
  const hasDiscount = plan.discountPercent > 0;

  return (
    <div className="grid gap-6 rounded-3xl border border-slate-700 bg-slate-900 p-8">
      <h2 className="text-2xl font-semibold text-slate-300">Presupuesto</h2>
      <table className="w-full text-2xl">
        <tbody>
          {items.map((item) => {
            const list = Math.max(item.unitPrice * item.quantity - item.coveredAmount, 0);
            const discounted = item.patientAmount < list - 0.5;
            const highlighted = item.toothNumber !== null && scene.highlight.includes(item.toothNumber);
            return (
              <tr key={item.id} className={cn("border-b border-slate-800", highlighted && "bg-sky-500/15")}>
                <td className="py-4 pr-4">
                  {item.practiceName}
                  {item.toothNumber ? <span className="ml-3 text-xl text-slate-400">pieza {item.toothNumber}</span> : null}
                </td>
                <td className="py-4 text-right tabular-nums">
                  {discounted && <span className="mr-4 text-xl text-slate-500 line-through">{MONEY.format(list)}</span>}
                  <span className={cn("font-semibold", discounted && "text-emerald-300")}>{MONEY.format(item.patientAmount)}</span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="flex items-end justify-between">
        <p className="text-xl text-slate-400">
          {hasDiscount ? `Total con ${plan.discountPercent}% de descuento` : "Total"}
        </p>
        <p className="text-6xl font-semibold tabular-nums">
          {hasDiscount && <span className="mr-6 text-3xl font-normal text-slate-500 line-through">{MONEY.format(listTotal)}</span>}
          <span className={hasDiscount ? "text-emerald-300" : undefined}>{MONEY.format(plan.patientAmount)}</span>
        </p>
      </div>
    </div>
  );
}

function Radiografia({ scene }: { scene: VoiceScene }) {
  const study = scene.radiography;
  // Se recuerda cual fallo, asi al cambiar de estudio vuelve a intentarse solo.
  const [failedId, setFailedId] = useState<string | null>(null);
  const failed = study !== null && failedId === study.fileId;

  if (!study) return <p className="text-center text-2xl text-slate-400">Sin radiografía para mostrar.</p>;

  return (
    <div className="grid gap-3">
      <div className="grid place-items-center overflow-hidden rounded-3xl bg-black">
        {failed ? (
          <div className="grid place-items-center gap-3 p-24 text-slate-400">
            <ImageOff className="size-16" />
            <p className="text-xl">No se pudo abrir el estudio</p>
          </div>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- el binario sale de la API con la sesion, no hay nada que optimizar
          <img
            src={`/api/estudios/${study.fileId}`}
            alt={study.title}
            className="max-h-[62svh] w-full object-contain"
            onError={() => setFailedId(study.fileId)}
          />
        )}
      </div>
      <p className="text-center text-xl text-slate-300">
        {study.title}
        {study.takenAt ? ` · ${new Date(study.takenAt).toLocaleDateString("es-AR")}` : ""}
        {scene.highlight.length > 0 ? ` · pieza ${scene.highlight.join(", ")}` : ""}
      </p>
    </div>
  );
}

function Educacion({ scene }: { scene: VoiceScene }) {
  const education = scene.education;
  if (!education) return null;

  return (
    <div className="grid gap-6">
      <h2 className="text-center text-5xl font-semibold">{education.title}</h2>
      <ol className="grid gap-4 md:grid-cols-2">
        {education.steps.map((step, index) => {
          const active = scene.step === index;
          return (
            <li
              key={step.title}
              className={cn(
                "flex gap-5 rounded-2xl border p-6 transition-all",
                active ? "scale-[1.02] border-sky-400 bg-sky-500/20" : "border-slate-700 bg-slate-900",
                scene.step !== null && !active && "opacity-50",
              )}
            >
              <span className={cn("flex size-14 shrink-0 items-center justify-center rounded-full text-2xl font-semibold", active ? "bg-sky-400 text-slate-950" : "bg-slate-700")}>
                {index + 1}
              </span>
              <div>
                <p className="text-2xl font-semibold">{step.title}</p>
                <p className="mt-1 text-xl text-slate-300">{step.text}</p>
              </div>
            </li>
          );
        })}
      </ol>
      <p className="text-center text-base text-slate-500">
        Esta explicación es general. Tu odontólogo te cuenta los detalles de tu caso.
      </p>
    </div>
  );
}

const ESTADO_TURNO_STYLE: Record<string, string> = {
  programado: "bg-slate-700 text-slate-200",
  confirmado: "bg-sky-500/20 text-sky-200",
  en_sala: "bg-amber-500/20 text-amber-200",
  en_atencion: "bg-violet-500/20 text-violet-200",
  completado: "bg-emerald-500/20 text-emerald-200",
  ausente: "bg-red-500/20 text-red-200",
  cancelado: "bg-slate-800 text-slate-500 line-through",
};

function Turnos({ scene }: { scene: VoiceScene }) {
  const agenda = scene.agenda;
  const listRef = useRef<HTMLOListElement>(null);
  const focus = scene.step ?? agenda?.focusIndex ?? agenda?.nextIndex ?? null;

  // El que se esta leyendo (o el que sigue) siempre a la vista, aunque la lista sea larga.
  useEffect(() => {
    if (focus === null) return;
    listRef.current?.children[focus]?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [focus, agenda]);

  if (!agenda) return null;

  return (
    <div className="grid gap-5">
      <h2 className="text-center text-4xl font-semibold first-letter:uppercase">{agenda.title}</h2>
      {agenda.items.length === 0 ? (
        <p className="text-center text-2xl text-slate-400">No hay turnos.</p>
      ) : (
        <ol ref={listRef} className="grid max-h-[62svh] gap-2 overflow-y-auto pr-1">
          {agenda.items.map((item, index) => {
            // Resaltado: el que se esta leyendo, o el ultimo que se nombro ("¿y el que le sigue?").
            const reading = scene.step !== null ? scene.step === index : agenda.focusIndex === index && agenda.focusIndex !== agenda.nextIndex;
            const next = agenda.nextIndex === index;
            const done =
              item.status === "completado" ||
              item.status === "ausente" ||
              item.status === "cancelado" ||
              (agenda.nextIndex !== null && index < agenda.nextIndex);
            return (
              <li
                key={item.id}
                className={cn(
                  "grid grid-cols-[auto_1fr_auto] items-center gap-5 rounded-xl border px-5 py-3 transition-all",
                  reading
                    ? "scale-[1.01] border-sky-400 bg-sky-500/20"
                    : next
                      ? "border-emerald-400 bg-emerald-500/10"
                      : "border-slate-800 bg-slate-900",
                  done && !reading && "opacity-50",
                )}
              >
                <span className="min-w-24 text-2xl font-semibold tabular-nums">{item.time}</span>
                <div className="min-w-0">
                  <p className="truncate text-2xl font-medium">
                    {item.patient}
                    {next && <span className="ml-3 align-middle text-sm font-semibold tracking-wide text-emerald-300 uppercase">Sigue</span>}
                  </p>
                  <p className="truncate text-lg text-slate-400">
                    {item.practice} · {item.professional}
                    {item.chair ? ` · ${item.chair}` : ""}
                  </p>
                </div>
                <span className={cn("rounded-full px-3 py-1 text-sm font-medium", ESTADO_TURNO_STYLE[item.status] ?? "bg-slate-700")}>
                  {item.statusLabel}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

function Consentimiento({ scene }: { scene: VoiceScene }) {
  const consent = scene.consent;
  if (!consent) return null;

  if (consent.signed) {
    return (
      <div className="grid place-items-center gap-4 text-center">
        <CircleCheck className="size-32 text-emerald-400" />
        <h2 className="text-5xl font-semibold">Consentimiento firmado</h2>
        <p className="text-2xl text-slate-300">Ya quedó archivado en la historia del paciente.</p>
      </div>
    );
  }

  return (
    <div className="grid items-center gap-10 md:grid-cols-[auto_1fr]">
      <div className="rounded-3xl bg-white p-5 shadow-2xl">
        <QrCode value={consent.signUrl} className="size-80" label="Código QR para firmar el consentimiento" />
      </div>
      <div className="grid gap-4">
        <FileSignature className="size-12 text-sky-400" />
        <h2 className="text-4xl leading-tight font-semibold">{consent.title}</h2>
        <p className="text-2xl text-slate-300">Escaneá el código con la cámara del celular, leé el texto y firmá en la pantalla.</p>
        <p className="flex items-center gap-3 text-xl text-amber-300">
          <Loader2 className="size-5 animate-spin" /> Esperando la firma…
        </p>
      </div>
    </div>
  );
}

function WhatsApp({ scene }: { scene: VoiceScene }) {
  const sent = scene.whatsapp;
  if (!sent) return null;

  return (
    <div className="grid place-items-center gap-4 text-center">
      <MessageCircleCheck className="size-32 text-emerald-400" />
      <h2 className="text-5xl font-semibold">{sent.what} enviado</h2>
      <p className="text-2xl text-slate-300">A {scene.patient?.name ?? "el paciente"} · {sent.to}</p>
      {sent.simulated && (
        <p className="flex items-center gap-2 rounded-full border border-amber-500/50 px-5 py-2 text-lg text-amber-300">
          <ShieldQuestion className="size-5" /> Modo simulado: no salió ningún mensaje real
        </p>
      )}
    </div>
  );
}
