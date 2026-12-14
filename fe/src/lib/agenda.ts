import {
  addDays,
  addMonths,
  addWeeks,
  endOfDay,
  endOfMonth,
  endOfWeek,
  format,
  startOfDay,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import { es } from "date-fns/locale";

export type AgendaMode = "dia" | "semana" | "mes";

const weekOptions = { weekStartsOn: 1 as const, locale: es };

/** Rango que hay que consultar en la base para cada vista. */
export function rangeFor(mode: AgendaMode, date: Date): { from: Date; to: Date } {
  if (mode === "dia") return { from: startOfDay(date), to: endOfDay(date) };
  if (mode === "semana") {
    return { from: startOfWeek(date, weekOptions), to: endOfWeek(date, weekOptions) };
  }
  // El mes se dibuja en una grilla de semanas completas.
  return {
    from: startOfWeek(startOfMonth(date), weekOptions),
    to: endOfWeek(endOfMonth(date), weekOptions),
  };
}

/** Fecha a la que lleva el boton anterior/siguiente segun la vista. */
export function shift(mode: AgendaMode, date: Date, direction: -1 | 1): Date {
  if (mode === "dia") return addDays(date, direction);
  if (mode === "semana") return addWeeks(date, direction);
  return addMonths(date, direction);
}

/** Titulo que se muestra arriba de la grilla. */
export function rangeLabel(mode: AgendaMode, date: Date): string {
  if (mode === "dia") return format(date, "EEEE d 'de' MMMM", { locale: es });
  if (mode === "semana") {
    const { from, to } = rangeFor("semana", date);
    const sameMonth = from.getMonth() === to.getMonth();
    return sameMonth
      ? `${format(from, "d", { locale: es })} al ${format(to, "d 'de' MMMM yyyy", { locale: es })}`
      : `${format(from, "d MMM", { locale: es })} al ${format(to, "d MMM yyyy", { locale: es })}`;
  }
  return format(date, "MMMM 'de' yyyy", { locale: es });
}

export function daysOfWeek(date: Date): Date[] {
  const start = startOfWeek(date, weekOptions);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

export function daysOfMonthGrid(date: Date): Date[] {
  const { from, to } = rangeFor("mes", date);
  const days: Date[] = [];
  for (let cursor = from; cursor <= to; cursor = addDays(cursor, 1)) days.push(cursor);
  return days;
}

export function toDateParam(date: Date): string {
  return format(date, "yyyy-MM-dd");
}

/** Minutos desde medianoche, que es como se posiciona un turno en la grilla. */
export function minutesFromMidnight(date: Date): number {
  return date.getHours() * 60 + date.getMinutes();
}

export const PIXELS_PER_MINUTE = 1.1;

export function hourLabels(startHour: number, endHour: number): number[] {
  return Array.from({ length: endHour - startHour + 1 }, (_, i) => startHour + i);
}
