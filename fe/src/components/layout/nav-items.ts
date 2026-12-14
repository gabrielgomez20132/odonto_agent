import {
  Banknote,
  Bot,
  CalendarDays,
  Images,
  LayoutDashboard,
  MessageSquareText,
  Settings,
  SmilePlus,
  Users,
} from "lucide-react";
import type { UserRole } from "@/types/next-auth";

export type NavItem = {
  href: string;
  label: string;
  icon: typeof Users;
  /** Rol minimo necesario para ver la seccion. */
  minRole?: UserRole;
  description: string;
};

export const NAV_ITEMS: NavItem[] = [
  {
    href: "/panel",
    label: "Panel",
    icon: LayoutDashboard,
    description: "Actividad del consultorio y metricas clave",
  },
  {
    href: "/agenda",
    label: "Agenda",
    icon: CalendarDays,
    description: "Turnos por dia, semana y mes",
  },
  {
    href: "/pacientes",
    label: "Pacientes",
    icon: Users,
    description: "Historia clinica, cobertura y evolucion",
  },
  {
    href: "/caja",
    label: "Caja",
    icon: Banknote,
    description: "Cobros del dia y cierre por sede",
  },
  {
    href: "/odontograma",
    label: "Odontograma",
    icon: SmilePlus,
    description: "Estado de las piezas y periodontograma",
  },
  {
    href: "/imagenes",
    label: "Imagenes",
    icon: Images,
    description: "Radiografias y fotos clinicas",
  },
  {
    href: "/recordatorios",
    label: "Recordatorios",
    icon: MessageSquareText,
    description: "Mensajes automaticos de turno",
  },
  {
    href: "/asistente",
    label: "Asistente",
    icon: Bot,
    description: "Turnos por WhatsApp y conversaciones",
  },
  {
    href: "/configuracion",
    label: "Configuracion",
    icon: Settings,
    minRole: "admin",
    description: "Sedes, sillones, profesionales y practicas",
  },
];
