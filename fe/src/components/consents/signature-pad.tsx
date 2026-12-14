"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Eraser, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type SignatureStroke = { x: number; y: number }[];

/**
 * Pad de firma para tablet o mouse.
 *
 * Los trazos se guardan normalizados de 0 a 1 sobre el recuadro, no como
 * imagen: asi la firma se dibuja nitida en cualquier tamano, entra en el PDF
 * como vector y ocupa unos pocos kilobytes en la base.
 */
export function SignaturePad({
  onChange,
  className,
  disabled,
}: {
  onChange: (strokes: SignatureStroke[]) => void;
  className?: string;
  disabled?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const strokesRef = useRef<SignatureStroke[]>([]);
  const drawingRef = useRef(false);
  const [strokeCount, setStrokeCount] = useState(0);

  /** Vuelve a dibujar todo: se usa al cambiar el tamano, al deshacer y al borrar. */
  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(rect.width * ratio);
    const height = Math.round(rect.height * ratio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = getComputedStyle(canvas).color || "#0f172a";

    for (const stroke of strokesRef.current) {
      if (stroke.length === 0) continue;
      ctx.beginPath();
      ctx.moveTo(stroke[0].x * rect.width, stroke[0].y * rect.height);
      for (const point of stroke.slice(1)) {
        ctx.lineTo(point.x * rect.width, point.y * rect.height);
      }
      if (stroke.length === 1) ctx.lineTo(stroke[0].x * rect.width, stroke[0].y * rect.height);
      ctx.stroke();
    }
  }, []);

  // El canvas es responsive: si cambia de ancho hay que redibujar a escala.
  useEffect(() => {
    redraw();
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver(() => redraw());
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [redraw]);

  function pointAt(event: React.PointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const clamp = (value: number) => Math.min(1, Math.max(0, value));
    return {
      x: clamp((event.clientX - rect.left) / rect.width),
      y: clamp((event.clientY - rect.top) / rect.height),
    };
  }

  function start(event: React.PointerEvent<HTMLCanvasElement>) {
    if (disabled) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drawingRef.current = true;
    strokesRef.current = [...strokesRef.current, [pointAt(event)]];
    redraw();
  }

  function move(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    event.preventDefault();

    const stroke = strokesRef.current[strokesRef.current.length - 1];
    const point = pointAt(event);
    const last = stroke[stroke.length - 1];
    // Se descartan los puntos casi iguales: la firma queda mas liviana.
    if (last && Math.abs(last.x - point.x) < 0.002 && Math.abs(last.y - point.y) < 0.004) return;

    stroke.push(point);

    const canvas = event.currentTarget;
    const ctx = canvas.getContext("2d");
    if (!ctx || !last) return;
    const rect = canvas.getBoundingClientRect();
    ctx.beginPath();
    ctx.moveTo(last.x * rect.width, last.y * rect.height);
    ctx.lineTo(point.x * rect.width, point.y * rect.height);
    ctx.stroke();
  }

  function end() {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    setStrokeCount(strokesRef.current.length);
    onChange(strokesRef.current.map((stroke) => [...stroke]));
  }

  function undo() {
    strokesRef.current = strokesRef.current.slice(0, -1);
    setStrokeCount(strokesRef.current.length);
    onChange(strokesRef.current.map((stroke) => [...stroke]));
    redraw();
  }

  function clear() {
    strokesRef.current = [];
    setStrokeCount(0);
    onChange([]);
    redraw();
  }

  return (
    <div className={cn("grid gap-2", className)}>
      <div className="bg-background relative overflow-hidden rounded-lg border-2 border-dashed">
        <canvas
          ref={canvasRef}
          aria-label="Recuadro para firmar"
          className="text-foreground block h-full w-full touch-none"
          style={{ aspectRatio: "8 / 3", cursor: disabled ? "not-allowed" : "crosshair" }}
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={end}
          onPointerLeave={end}
          onPointerCancel={end}
        />
        {strokeCount === 0 && (
          <span className="text-muted-foreground pointer-events-none absolute inset-0 flex items-center justify-center text-sm">
            Firmá acá con el dedo o el mouse
          </span>
        )}
        <span className="bg-border pointer-events-none absolute right-8 bottom-7 left-8 h-px" aria-hidden />
      </div>

      <div className="flex items-center gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={undo} disabled={disabled || strokeCount === 0}>
          <Undo2 /> Deshacer
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={clear} disabled={disabled || strokeCount === 0}>
          <Eraser /> Borrar
        </Button>
      </div>
    </div>
  );
}

/** Dibuja una firma ya guardada. Se usa para verla sin abrir el PDF. */
export function SignaturePreview({
  strokes,
  className,
}: {
  strokes: SignatureStroke[];
  className?: string;
}) {
  if (strokes.length === 0) return null;

  return (
    <svg
      viewBox="0 0 240 90"
      className={cn("text-foreground h-20 w-60", className)}
      role="img"
      aria-label="Firma del paciente"
    >
      {strokes.map((stroke, index) => (
        <polyline
          key={index}
          points={stroke.map((point) => `${(point.x * 240).toFixed(1)},${(point.y * 90).toFixed(1)}`).join(" ")}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.4}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </svg>
  );
}
