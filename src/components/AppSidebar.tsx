import { Logo } from "./Logo";
import { SidebarNav } from "./SidebarNav";
import { useAuth } from "@/lib/auth";
import { useTenant } from "@/lib/tenant";
import { LogOut } from "lucide-react";

/** Persistent desktop sidebar (hidden on mobile — see MobileSidebar). */
export function AppSidebar() {
  const { signOut } = useAuth();
  const tenant = useTenant();
  return (
    <aside className="no-print sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r bg-sidebar text-sidebar-foreground md:flex">
      <div className="border-b px-5 py-5">
        <Logo />
      </div>
      <SidebarNav />
      <div className="border-t px-3 py-3">
        <button
          onClick={() => signOut()}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold text-destructive transition-colors hover:bg-destructive/10"
        >
          <LogOut className="h-4 w-4" /> Sign out
        </button>
        <div className="mt-3 px-3 text-[10px] text-muted-foreground">{tenant.slug === "dogar" ? "Dogar OEP" : tenant.display_name} · v1.0.0</div>
      </div>
    </aside>
  );
}
