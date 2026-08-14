import { Link, useRouterState } from "@tanstack/react-router";
import { ChevronDown } from "lucide-react";
import { useEffect, useState } from "react";
import { NAV_SECTIONS, type NavItem } from "@/lib/nav";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth";

function pathOf(to: string) {
  return to.split("?")[0];
}

function isActive(pathname: string, to: string) {
  const p = pathOf(to);
  return pathname === p || pathname.startsWith(p + "/");
}

function NavRow({
  item,
  pathname,
  search,
  onNavigate,
  can,
}: {
  item: NavItem;
  pathname: string;
  search: string;
  onNavigate?: () => void;
  can: (permission: import("@/lib/permissions").Permission) => boolean;
}) {
  const Icon = item.icon;
  const active = isActive(pathname, item.to);
  const visibleChildren = item.children?.filter((child) => !child.permission || can(child.permission)) ?? [];
  const hasChildren = visibleChildren.length > 0;
  const [open, setOpen] = useState(active);

  // Auto-open the group when navigating into one of its routes.
  useEffect(() => {
    if (active && hasChildren) setOpen(true);
  }, [active, hasChildren]);

  if (!hasChildren) {
    return (
      <Link
        to={item.to}
        onClick={onNavigate}
        className={cn(
          "group relative mb-0.5 flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold transition-colors",
          active
            ? "bg-sidebar-accent text-sidebar-accent-foreground"
            : "text-sidebar-foreground/75 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
        )}
      >
        {active && (
          <span className="absolute left-0 top-1/2 h-6 w-0.5 -translate-y-1/2 rounded-r-full bg-primary" />
        )}
        <Icon className={cn("h-4 w-4 shrink-0", active ? "text-primary" : "text-muted-foreground group-hover:text-primary")} />
        <span className="truncate">{item.label}</span>
      </Link>
    );
  }

  return (
    <div className="mb-0.5">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={cn(
          "group relative flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold transition-colors",
          active
            ? "text-sidebar-accent-foreground"
            : "text-sidebar-foreground/75 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
        )}
      >
        {active && (
          <span className="absolute left-0 top-1/2 h-6 w-0.5 -translate-y-1/2 rounded-r-full bg-primary" />
        )}
        <Icon className={cn("h-4 w-4 shrink-0", active ? "text-primary" : "text-muted-foreground group-hover:text-primary")} />
        <span className="flex-1 truncate text-left">{item.label}</span>
        <ChevronDown className={cn("h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      <div
        className={cn(
          "grid transition-[grid-template-rows] duration-200 ease-out",
          open ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
        )}
      >
        <div className="overflow-hidden">
          <div className="ml-4 mt-0.5 space-y-0.5 border-l pl-3">
            {visibleChildren.map((child) => {
              const childActive =
                pathname + (search || "") === child.to ||
                (pathOf(child.to) === pathname && !child.to.includes("?") && !search);
              const CIcon = child.icon;
              return (
                <Link
                  key={child.to}
                  to={pathOf(child.to)}
                  search={
                    child.to.includes("?")
                      ? Object.fromEntries(new URLSearchParams(child.to.split("?")[1]))
                      : undefined
                  }
                  onClick={onNavigate}
                  className={cn(
                    "flex items-center gap-2 rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors",
                    childActive
                      ? "bg-sidebar-accent/70 text-sidebar-accent-foreground"
                      : "text-sidebar-foreground/65 hover:bg-sidebar-accent/50 hover:text-sidebar-accent-foreground",
                  )}
                >
                  {CIcon && <CIcon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
                  <span className="truncate">{child.label}</span>
                </Link>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

export function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const { can } = useAuth();
  const location = useRouterState({ select: (s) => s.location });
  const pathname = location.pathname;
  const search = location.searchStr ? `?${location.searchStr}` : "";
  return (
    <nav className="app-scrollbar flex-1 overflow-y-auto px-3 py-4">
      {NAV_SECTIONS.map((section) => {
        const visibleItems = section.items.filter((item) => !item.permission || can(item.permission));
        if (visibleItems.length === 0) return null;
        return (
        <div key={section.heading} className="mb-3">
          <div className="mb-1 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            {section.heading}
          </div>
          {visibleItems.map((item) => (
            <NavRow
              key={item.to + item.label}
              item={item}
              pathname={pathname}
              search={search}
              onNavigate={onNavigate}
              can={can}
            />
          ))}
        </div>
        );
      })}
    </nav>
  );
}
