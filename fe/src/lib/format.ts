import { differenceInYears, format, isToday, isTomorrow, isYesterday, parseISO } from "date-fns";
import { es } from "date-fns/locale";

const opts = { locale: es } as const;

export function fullName(person: { firstName: string; lastName: string }): string {
  return `${person.lastName}, ${person.firstName}`;
}

export function displayName(person: { firstName: string; lastName: string }): string {
  return `${person.firstName} ${person.lastName}`;
}

export function initials(person: { firstName: string; lastName: string }): string {
  return `${person.firstName.charAt(0)}${person.lastName.charAt(0)}`.toUpperCase();
}

export function formatDate(value: Date | string | null | undefined, pattern = "dd/MM/yyyy"): string {
  if (!value) return "-";
  const date = typeof value === "string" ? parseISO(value) : value;
  if (Number.isNaN(date.getTime())) return "-";
  return format(date, pattern, opts);
}

export function formatDateTime(value: Date | string | null | undefined): string {
  return formatDate(value, "dd/MM/yyyy HH:mm");
}

export function formatTime(value: Date | string | null | undefined): string {
  return formatDate(value, "HH:mm");
}

export function formatLongDate(value: Date | string): string {
  return formatDate(value, "EEEE d 'de' MMMM 'de' yyyy");
}

/** "Hoy", "Manana", "Ayer" o la fecha corta. Para listas de turnos. */
export function formatRelativeDay(value: Date | string): string {
  const date = typeof value === "string" ? parseISO(value) : value;
  if (isToday(date)) return "Hoy";
  if (isTomorrow(date)) return "Manana";
  if (isYesterday(date)) return "Ayer";
  return formatDate(date, "EEE d MMM");
}

export function age(birthDate: Date | string | null | undefined): number | null {
  if (!birthDate) return null;
  const date = typeof birthDate === "string" ? parseISO(birthDate) : birthDate;
  if (Number.isNaN(date.getTime())) return null;
  return differenceInYears(new Date(), date);
}

/**
 * Los centavos se muestran solo cuando existen: un saldo redondo se lee mejor
 * como "$ 20.000", pero un arancel de 18.750,25 no se puede mostrar redondeado
 * en la pantalla donde justamente se lo esta editando. Nunca queda un solo
 * decimal: o van los dos centavos, o no va ninguno.
 */
const wholeCurrency = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  maximumFractionDigits: 0,
});

const centsCurrency = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatCurrency(value: number | string | null | undefined): string {
  const n = typeof value === "string" ? Number(value) : (value ?? 0);
  if (Number.isNaN(n)) return wholeCurrency.format(0);
  const hasCents = Math.abs(n - Math.round(n)) > 0.004;
  return (hasCents ? centsCurrency : wholeCurrency).format(n);
}

const numberFormatter = new Intl.NumberFormat("es-AR");

export function formatNumber(value: number | null | undefined): string {
  return numberFormatter.format(value ?? 0);
}

export function formatPercent(value: number, digits = 0): string {
  return `${value.toFixed(digits)}%`;
}

/** Duracion en minutos a "1 h 30 min". */
export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}
