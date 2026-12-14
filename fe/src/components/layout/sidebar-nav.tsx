"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { NAV_GROUPS, NAV_ITEMS } from "./nav-items";
import type { RolePermissions } from "@odonto/be/contract";
import type { UserRole } from "@/types/next-auth";

const ROLE_RANK: Record<UserRole, number> = {
  owner: 100,
  admin: 80,
  odontologo: 60,
  asistente: 40,
  recepcion: 30,
};

export function SidebarNav({
  role,
  permissions,
  onNavigate,
}: {
  role: UserRole;
  permissions: RolePermissions;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const items = NAV_ITEMS.filter(
    (item) =>
      (!item.minRole || ROLE_RANK[role] >= ROLE_RANK[item.minRole]) &&
      (!item.module || role === "owner" || permissions[item.module] !== "ninguno"),
  );

  return (
    <nav className="grid gap-5 px-3">
      {NAV_GROUPS.map((group) => {
        const groupItems = items.filter((item) => item.group === group.id);
        if (groupItems.length === 0) return null;

        return (
          <div key={group.id} className="grid gap-0.5">
            <p className="text-sidebar-foreground/50 px-3 pb-1.5 text-[11px] font-semibold tracking-[0.08em] uppercase">
              {group.label}
            </p>
            {groupItems.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-3 rounded-lg px-3 py-2.5 text-[15px] font-medium transition-colors",
                    active
                      ? "bg-sidebar-accent text-sidebar-accent-foreground font-semibold"
                      : "text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
                  )}
                >
                  <Icon className={cn("size-[18px] shrink-0", active && "text-sidebar-primary")} strokeWidth={2} />
                  {item.label}
                </Link>
              );
            })}
          </div>
        );
      })}
    </nav>
  );
}
