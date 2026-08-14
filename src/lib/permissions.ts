// Frontend mirror of server/policy.ts role→permission catalogue.
// Used ONLY to hide/disable UI a user cannot use. Server-side policy.ts remains
// the sole authority; this never grants access, it only improves UX.

export type Permission =
  | "users.read" | "users.create" | "users.update" | "users.delete" | "users.roles"
  | "clients.read" | "clients.create" | "clients.update" | "clients.delete"
  | "demand.read" | "demand.create" | "demand.update" | "demand.delete"
  | "trades.read" | "trades.manage"
  | "candidates.read" | "candidates.create" | "candidates.update" | "candidates.assign"
  | "candidate.status" | "candidate.checklist"
  | "documents.read" | "documents.design" | "documents.print"
  | "settings.read" | "settings.update"
  | "depositors.manage"
  | "transactions.read" | "transactions.create"
  | "reference-data.manage"
  | "audit.read";

const ALL: Permission[] = [
  "users.read", "users.create", "users.update", "users.delete", "users.roles",
  "clients.read", "clients.create", "clients.update", "clients.delete",
  "demand.read", "demand.create", "demand.update", "demand.delete",
  "trades.read", "trades.manage",
  "candidates.read", "candidates.create", "candidates.update", "candidates.assign",
  "candidate.status", "candidate.checklist",
  "documents.read", "documents.design", "documents.print",
  "settings.read", "settings.update",
  "depositors.manage",
  "transactions.read", "transactions.create",
  "reference-data.manage",
  "audit.read",
];

const MANAGER: Permission[] = [
  "users.read",
  "clients.read", "clients.create", "clients.update",
  "demand.read", "demand.create", "demand.update",
  "trades.read", "trades.manage",
  "candidates.read", "candidates.create", "candidates.update", "candidates.assign",
  "candidate.status", "candidate.checklist",
  "documents.read", "documents.design", "documents.print",
  "settings.read",
  "depositors.manage",
  "transactions.read", "transactions.create",
  "reference-data.manage",
  "audit.read",
];

const STAFF: Permission[] = [
  "clients.read",
  "demand.read",
  "trades.read",
  "candidates.read",
  "documents.read", "documents.print",
  "settings.read",
  "transactions.read",
];

export const ROLE_PERMISSIONS: Record<string, Permission[]> = {
  admin: ALL,
  manager: MANAGER,
  staff: STAFF,
};

export function permissionsForRoles(roles: string[]): Set<Permission> {
  const out = new Set<Permission>();
  for (const r of roles) {
    for (const p of ROLE_PERMISSIONS[r] ?? []) out.add(p);
  }
  return out;
}
