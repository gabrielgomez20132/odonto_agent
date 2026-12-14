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
import type { PermissionModule } from "@odonto/be/contract";
import type { UserRole } from "@/types/next-auth";

export type NavItem = {
  href: string;
  label: string;
  icon: typeof Users;
  /** Rol minimo necesario para ver la seccion. */
  minRole?: UserRole;
  description: string;
  /** Seccion de Roles y permisos que decide si se muestra. */
  module?: PermissionModule;
  /** Seccion del menu en la que aparece. */
  group: NavGroup;
};

export type NavGroup = "Consultorio" | "Comunicacion" | "Gestion";

export const NAV_GROUPS: { id: NavGroup; label: string }[] = [
  { id: "Consultorio", label: "Consultorio" },
  { id: "Comunicacion", label: "Comunicación" },
  { id: "Gestion", label: "Gestión" },
];

export const NAV_ITEMS: NavItem[] = [
  {
    href: "/panel",
    group: "Consultorio",
    label: "Panel",
    icon: LayoutDashboard,
    description: "Actividad del consultorio y metricas clave",
  },
  {
    href: "/agenda",
    module: "agenda",
    group: "Consultorio",
    label: "Agenda",
    icon: CalendarDays,
    description: "Turnos por dia, semana y mes",
  },
  {
    href: "/pacientes",
    module: "pacientes",
    group: "Consultorio",
    label: "Pacientes",
    icon: Users,
    description: "Historia clinica, cobertura y evolucion",
  },
  {
    href: "/caja",
    module: "caja",
    group: "Gestion",
    label: "Caja",
    icon: Banknote,
    description: "Cobros del dia y cierre por sede",
  },
  {
    href: "/odontograma",
    module: "odontograma",
    group: "Consultorio",
    label: "Odontograma",
    icon: SmilePlus,
    description: "Estado de las piezas y periodontograma",
  },
  {
    href: "/imagenes",
    module: "imagenes",
    group: "Consultorio",
    label: "Imagenes",
    icon: Images,
    description: "Radiografias y fotos clinicas",
  },
  {
    href: "/recordatorios",
    module: "recordatorios",
    group: "Comunicacion",
    label: "Recordatorios",
    icon: MessageSquareText,
    description: "Mensajes automaticos de turno",
  },
  {
    href: "/asistente",
    module: "asistente",
    group: "Comunicacion",
    label: "Asistente",
    icon: Bot,
    description: "Turnos por WhatsApp y conversaciones",
  },
  {
    href: "/configuracion",
    module: "configuracion",
    group: "Gestion",
    label: "Configuracion",
    icon: Settings,
    description: "Sedes, sillones, profesionales y practicas",
  },
];
