import Link from "next/link";
import { Stethoscope } from "lucide-react";
import { getActiveLocation, getClinic, getLocations } from "@/server/clinic";
import { requireUser } from "@/server/session";
import { LocationSwitcher } from "@/components/layout/location-switcher";
import { MobileNav } from "@/components/layout/mobile-nav";
import { SidebarNav } from "@/components/layout/sidebar-nav";
import { UserMenu } from "@/components/layout/user-menu";
import { PatientSearch } from "@/components/patients/patient-search";
import { VoiceDock } from "@/components/voice/voice-dock";
import { Badge } from "@/components/ui/badge";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const [clinic, locations, activeLocation] = await Promise.all([
    getClinic(),
    getLocations(),
    getActiveLocation(),
  ]);

  return (
    <div className="bg-background flex min-h-svh">
      {/* Barra lateral fija en escritorio */}
      <aside className="bg-sidebar border-sidebar-border hidden w-64 shrink-0 flex-col border-r lg:flex print:hidden">
        <div className="flex h-14 items-center gap-2 px-5">
          <span className="bg-sidebar-primary text-sidebar-primary-foreground flex size-7 items-center justify-center rounded-md">
            <Stethoscope className="size-4" />
          </span>
          <Link href="/panel" className="truncate text-sm font-semibold">
            {clinic.name}
          </Link>
        </div>

        <div className="flex-1 overflow-y-auto py-2">
          <SidebarNav role={user.role} />
        </div>

        <div className="border-sidebar-border border-t p-4">
          <Badge variant={clinic.plan === "profesional" ? "default" : "secondary"} className="w-full justify-center">
            Plan {clinic.plan === "profesional" ? "Profesional" : "Basico"}
          </Badge>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="bg-background/80 supports-[backdrop-filter]:bg-background/60 sticky top-0 z-30 flex h-14 items-center gap-2 border-b px-4 backdrop-blur print:hidden">
          <MobileNav role={user.role} clinicName={clinic.name} />

          <LocationSwitcher
            locations={locations.map((l) => ({ id: l.id, name: l.name, city: l.city, color: l.color }))}
            activeId={activeLocation?.id ?? null}
          />

          <div className="mx-auto w-full max-w-md">
            <PatientSearch />
          </div>

          <UserMenu name={user.name} email={user.email} image={user.image} role={user.role} />
        </header>

        <main className="min-w-0 flex-1 p-4 pb-24 md:p-6 md:pb-24 print:p-0">{children}</main>
      </div>

      <VoiceDock />
    </div>
  );
}
