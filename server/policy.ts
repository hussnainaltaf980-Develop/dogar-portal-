// Central authorization policy for the Dogar OEP Portal.
//
// This is the single source of truth for:
//   1. the RBAC role → permission catalogue,
//   2. the REST table allow-list (which table + operation needs which
//      permission, and which columns may ever be read/written),
//   3. per-column redaction (secrets that must NEVER leave the server).
//
// The REST layer (server/rest.ts) refuses any table/operation/column that is
// not explicitly described here — an allow-list, not a deny-list.

export type Role = "admin" | "manager" | "staff";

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

// ---- Role → permission catalogue ----------------------------------------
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

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  admin: ALL,
  manager: MANAGER,
  staff: STAFF,
};

export function permissionsForRoles(roles: string[]): Set<Permission> {
  const out = new Set<Permission>();
  for (const r of roles) {
    const perms = ROLE_PERMISSIONS[r as Role];
    if (perms) for (const p of perms) out.add(p);
  }
  return out;
}

export function hasPermission(roles: string[], perm: Permission): boolean {
  return permissionsForRoles(roles).has(perm);
}

// ---- REST table allow-list ----------------------------------------------
// For every exposed table we declare which permission each operation needs and
// which columns may be read / written. Columns not listed in `write` can never
// be inserted/updated from the client; columns in `redact` are stripped from
// every response.

type Op = "select" | "insert" | "update" | "delete";

export type TablePolicy = {
  perms: Partial<Record<Op, Permission>>;
  /** columns allowed in responses; "*" = all non-redacted columns */
  read: "*" | string[];
  /** columns a client may insert/update; [] = none (read-only table) */
  write: string[];
  /** columns always stripped from responses (secrets) */
  redact?: string[];
  /** server always overwrites these on insert/update (never trust client) */
  serverOwned?: string[];
  /**
   * When true the primary key is a client-supplied TEXT id (a stable slug such
   * as "oep-registration"), not a server-generated UUID. Required for
   * upsert-by-id to work on tables whose id is not a UUID.
   */
  textId?: boolean;
};

// Common audit columns the server manages.
const AUDIT_COLS = ["created_by", "created_at", "updated_at"];

export const TABLE_POLICY: Record<string, TablePolicy> = {
  clients: {
    perms: { select: "clients.read", insert: "clients.create", update: "clients.update", delete: "clients.delete" },
    read: "*",
    write: [
      "name", "name_arabic", "owner_name", "oep_license_number", "emigrant_office",
      "emigrant_office_name", "emigrant_office_city", "address", "address_arabic",
      "phone", "mobile", "fax", "email", "subdomain", "slug", "file_prefix",
      "starting_point", "status", "plan_name", "expiry_date", "city", "country", "notes",
    ],
    serverOwned: AUDIT_COLS,
  },
  client_contacts: {
    perms: { select: "clients.read", insert: "clients.update", update: "clients.update", delete: "clients.update" },
    read: "*",
    write: ["client_id", "name", "designation", "phone", "email", "is_primary"],
    serverOwned: ["created_at"],
  },
  demand_files: {
    perms: { select: "demand.read", insert: "demand.create", update: "demand.update", delete: "demand.delete" },
    read: "*",
    write: [
      "file_number", "client_id", "receiving_date", "sponsor_name", "sponsor_name_arabic",
      "sponsor_address", "sponsor_phone", "visa_number", "country", "permission_no",
      "permission_date", "embassy", "position_title", "total_visas", "total_amount",
      "visa_category_id", "status", "notes",
    ],
    serverOwned: AUDIT_COLS,
  },
  demand_trades: {
    perms: { select: "trades.read", insert: "trades.manage", update: "trades.manage", delete: "trades.manage" },
    read: "*",
    write: ["demand_file_id", "visa_category_id", "visa_category_name", "quantity", "salary"],
    serverOwned: ["created_at"],
  },
  candidates: {
    perms: { select: "candidates.read", insert: "candidates.create", update: "candidates.update", delete: "candidates.update" },
    read: "*",
    write: [
      "name", "name_arabic", "father_name", "father_name_arabic", "mother_name",
      "gender", "marital_status", "religion", "date_of_birth", "place_of_birth",
      "place_of_birth_arabic", "nationality", "address", "phone", "tehsil", "district",
      "province", "qualification", "passport_no", "passport_issue_date",
      "passport_expiry_date", "passport_issue_place", "nicop", "cnic",
      "next_of_kin_name", "next_of_kin_relation", "next_of_kin_phone", "next_of_kin_nic",
      "photo_url", "demand_file_id", "visa_category_id", "embassy", "visa_form", "bataq_no", "status",
    ],
    serverOwned: ["created_at", "updated_at"],
  },
  trade_assignments: {
    // Reads are allowed; writes go through the transactional /rpc/assign path.
    perms: { select: "candidates.read", insert: "candidates.assign", update: "candidates.assign", delete: "candidates.assign" },
    read: "*",
    write: ["trade_id", "candidate_id", "status"],
    serverOwned: ["created_at"],
  },
  transactions: {
    perms: { select: "transactions.read", insert: "transactions.create", update: "transactions.create", delete: "transactions.create" },
    read: "*",
    write: ["client_id", "demand_file_id", "txn_type", "txn_date", "description", "debit", "credit", "reference", "method"],
    serverOwned: ["created_by", "created_at"],
  },
  visa_categories: {
    perms: { select: "trades.read", insert: "reference-data.manage", update: "reference-data.manage", delete: "reference-data.manage" },
    read: "*",
    write: ["name", "name_arabic", "description"],
    serverOwned: ["created_at"],
  },
  cities: {
    perms: { select: "clients.read", insert: "reference-data.manage", update: "reference-data.manage", delete: "reference-data.manage" },
    read: "*",
    write: ["name", "name_arabic", "country"],
    serverOwned: ["created_at"],
  },
  embassies: {
    perms: { select: "demand.read", insert: "reference-data.manage", update: "reference-data.manage", delete: "reference-data.manage" },
    read: "*",
    write: ["name", "country", "city", "address", "phone", "email"],
    serverOwned: ["created_at"],
  },
  medical_centers: {
    perms: { select: "candidates.read", insert: "reference-data.manage", update: "reference-data.manage", delete: "reference-data.manage" },
    read: "*",
    write: ["name", "code", "city", "address", "phone"],
    serverOwned: ["created_at"],
  },
  settings: {
    perms: { select: "settings.read", insert: "settings.update", update: "settings.update", delete: "settings.update" },
    read: "*",
    write: ["setting", "value"],
    serverOwned: ["updated_at"],
    // Settings use a stable text id ("setting:<key>") so an upsert always lands
    // on the same row instead of inserting a new UUID-keyed duplicate. The
    // UNIQUE(setting) constraint means INSERT OR REPLACE also collapses any
    // legacy duplicate rows for the same key.
    textId: true,
  },
  depositors: {
    perms: { select: "settings.read", insert: "depositors.manage", update: "depositors.manage", delete: "depositors.manage" },
    read: "*",
    write: ["name", "cnic", "mobile", "signature_url", "status"],
    serverOwned: ["created_at"],
  },
  document_templates: {
    perms: { select: "documents.read", insert: "documents.design", update: "documents.design", delete: "documents.design" },
    read: "*",
    write: ["name", "description", "image", "page_size", "fields", "is_custom"],
    serverOwned: ["created_at", "updated_at"],
    // Templates keep a stable slug id (e.g. "oep-registration") so the editor
    // can upsert edits back onto the same row.
    textId: true,
  },
  profiles: {
    // Everyone authenticated may read profiles (names for UI); only admins may
    // write via the users management path.
    perms: { select: "candidates.read", insert: "users.create", update: "users.update", delete: "users.delete" },
    read: ["id", "full_name", "email", "avatar_url", "created_at"],
    write: ["full_name", "email", "avatar_url"],
  },
  user_roles: {
    // Reading own roles is required for the UI; mutation is admin-only.
    perms: { select: "candidates.read", insert: "users.roles", update: "users.roles", delete: "users.roles" },
    read: ["id", "user_id", "role"],
    write: ["user_id", "role"],
  },
  candidate_status_history: {
    perms: { select: "candidates.read", insert: "candidate.status", update: "candidate.status", delete: "candidate.status" },
    read: "*",
    write: ["candidate_id", "from_status", "to_status", "note"],
    serverOwned: ["changed_by", "created_at"],
  },
  candidate_checklists: {
    perms: { select: "candidates.read", insert: "candidate.checklist", update: "candidate.checklist", delete: "candidate.checklist" },
    read: "*",
    write: ["candidate_id", "item_key", "item_label", "is_verified", "note"],
    serverOwned: ["verified_by", "verified_at", "created_at"],
  },
  document_print_logs: {
    perms: { select: "documents.read", insert: "documents.print", update: "documents.print", delete: "documents.print" },
    read: "*",
    write: ["template_id", "template_name", "candidate_id", "demand_file_id", "doc_kind"],
    serverOwned: ["printed_by", "created_at"],
  },
  audit_log: {
    // Read-only from the client; written only by the server.
    perms: { select: "audit.read" },
    read: "*",
    write: [],
  },
  login_history: {
    perms: { select: "audit.read" },
    read: ["id", "user_id", "email", "success", "ip", "user_agent", "created_at"],
    write: [],
  },
};

export function tablePolicy(table: string): TablePolicy | null {
  return TABLE_POLICY[table] ?? null;
}
