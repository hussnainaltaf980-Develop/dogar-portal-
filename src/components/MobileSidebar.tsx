import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Logo } from "./Logo";
import { SidebarNav } from "./SidebarNav";
import { useAuth } from "@/lib/auth";
import { LogOut } from "lucide-react";

/** Off-canvas sidebar drawer for mobile/tablet, driven from the topbar toggle. */
export function MobileSidebar({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const { signOut } = useAuth();
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="left" className="w-72 gap-0 bg-sidebar p-0 text-sidebar-foreground">
        <SheetTitle className="sr-only">Navigation</SheetTitle>
        <div className="border-b px-5 py-5">
          <Logo />
        </div>
        <div className="flex h-[calc(100%-72px)] flex-col">
          <SidebarNav onNavigate={() => onOpenChange(false)} />
          <div className="border-t px-3 py-3">
            <button
              onClick={() => {
                onOpenChange(false);
                signOut();
              }}
              className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold text-destructive transition-colors hover:bg-destructive/10"
            >
              <LogOut className="h-4 w-4" /> Sign out
            </button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
