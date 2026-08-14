import logoUrl from "@/assets/logo.png";
import { useTenant } from "@/lib/tenant";

export function Logo({ compact = false, onDark = false }: { compact?: boolean; onDark?: boolean }) {
  const tenant = useTenant();
  return (
    <div className="flex items-center gap-3">
      <img
        src={tenant.logo_url || logoUrl}
        alt={tenant.legal_name}
        className="h-11 w-11 shrink-0 object-contain drop-shadow-sm"
      />
      {!compact && (
        <div className="min-w-0 leading-tight">
          <div className={`truncate text-[13px] font-bold tracking-tight ${onDark ? "text-white" : "text-primary"}`}>
            {tenant.display_name}
          </div>
          <div
            className={`truncate text-[9.5px] font-medium uppercase tracking-[0.16em] ${
              onDark ? "text-white/75" : "text-muted-foreground"
            }`}
          >
            {tenant.subtitle}
          </div>
        </div>
      )}
    </div>
  );
}
