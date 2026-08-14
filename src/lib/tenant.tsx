import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type TenantConfig = {
  id: string;
  slug: string;
  display_name: string;
  legal_name: string;
  subtitle: string;
  logo_url: string | null;
  branding: Record<string, string>;
  feature_flags: Record<string, boolean>;
};

const DOGAR_TENANT: TenantConfig = {
  id: "dogar",
  slug: "dogar",
  display_name: "DOGAR TRADING",
  legal_name: "Dogar Trading Corporation",
  subtitle: "Overseas Employment Promoters",
  logo_url: null,
  branding: { primary: "#2563eb", accent: "#0ea5e9" },
  feature_flags: {
    clients: true,
    demand_files: true,
    candidates: true,
    documents: true,
    users: true,
    reference_data: true,
    settings: true,
  },
};

const TenantContext = createContext<TenantConfig>(DOGAR_TENANT);

export function TenantProvider({ children }: { children: ReactNode }) {
  const [tenant, setTenant] = useState<TenantConfig>(DOGAR_TENANT);

  useEffect(() => {
    let mounted = true;
    void fetch("/tenant/v1/config", { credentials: "same-origin" })
      .then(async (response) => (response.ok ? response.json() : null))
      .then((config) => {
        if (!mounted || !config || typeof config.id !== "string") return;
        setTenant({ ...DOGAR_TENANT, ...config });
      })
      .catch(() => {
        // Retain the safe built-in Dogar presentation if the public bootstrap
        // endpoint is unavailable during local development.
      });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    document.title = `${tenant.legal_name} — Overseas Employment Portal`;
  }, [tenant.legal_name]);

  return <TenantContext.Provider value={tenant}>{children}</TenantContext.Provider>;
}

export function useTenant() {
  return useContext(TenantContext);
}
