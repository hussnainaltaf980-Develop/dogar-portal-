import type { D1 } from "./rest";

export type Tenant = {
  id: string;
  slug: string;
  display_name: string;
  legal_name: string;
  subtitle: string;
  logo_url: string | null;
  branding: Record<string, string>;
  feature_flags: Record<string, boolean>;
  status: string;
};

type TenantBindings = {
  DEFAULT_TENANT_ID?: string;
  TENANT_RESOLUTION_MODE?: string;
};

function parseJson(value: unknown): Record<string, any> {
  if (typeof value !== "string" || !value.trim()) return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function toTenant(row: any): Tenant | null {
  if (!row || row.status !== "active") return null;
  return {
    id: String(row.id),
    slug: String(row.slug),
    display_name: String(row.display_name),
    legal_name: String(row.legal_name),
    subtitle: String(row.subtitle ?? ""),
    logo_url: row.logo_url ? String(row.logo_url) : null,
    branding: parseJson(row.branding) as Record<string, string>,
    feature_flags: parseJson(row.feature_flags) as Record<string, boolean>,
    status: String(row.status),
  };
}

function isDevelopmentPreview(hostname: string, mode?: string): boolean {
  if ((mode ?? "").toLowerCase() === "development") return true;
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname.endsWith(".manus.computer");
}

/**
 * Resolve a tenant only from the request URL hostname. API clients never select
 * a tenant by query parameter, body field, or arbitrary header.
 */
export async function resolveTenant(
  db: D1,
  requestUrl: string,
  env: TenantBindings,
): Promise<Tenant | null> {
  const hostname = new URL(requestUrl).hostname.toLowerCase();
  let row: any | null = null;

  if (isDevelopmentPreview(hostname, env.TENANT_RESOLUTION_MODE)) {
    const fallback = env.DEFAULT_TENANT_ID || "dogar";
    row = await db.prepare("SELECT * FROM tenants WHERE id = ? AND status = 'active'").bind(fallback).first<any>();
  } else {
    row = await db.prepare(
      `SELECT t.* FROM tenant_domains d
       JOIN tenants t ON t.id = d.tenant_id
       WHERE d.hostname = ? AND t.status = 'active'`,
    ).bind(hostname).first<any>();
  }
  return toTenant(row);
}

export function publicTenantConfig(tenant: Tenant) {
  return {
    id: tenant.id,
    slug: tenant.slug,
    display_name: tenant.display_name,
    legal_name: tenant.legal_name,
    subtitle: tenant.subtitle,
    logo_url: tenant.logo_url,
    branding: tenant.branding,
    feature_flags: tenant.feature_flags,
  };
}
