-- Dogar OEP Portal — migration 0003
--
-- Establishes the local Dogar tenant boundary. This migration keeps every
-- existing row in the dedicated `dogar` tenant; it does not create or mix
-- another agency's business data into the current database.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS tenants (
  id            TEXT PRIMARY KEY,
  slug          TEXT NOT NULL UNIQUE,
  display_name  TEXT NOT NULL,
  legal_name    TEXT NOT NULL,
  subtitle      TEXT NOT NULL DEFAULT '',
  logo_url      TEXT,
  branding      TEXT NOT NULL DEFAULT '{}',
  feature_flags TEXT NOT NULL DEFAULT '{}',
  status        TEXT NOT NULL DEFAULT 'active',
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS tenant_domains (
  hostname      TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  verified_at   TEXT,
  is_primary    INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_tenant_domains_tenant ON tenant_domains (tenant_id);

CREATE TABLE IF NOT EXISTS tenant_memberships (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id       TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
  role          TEXT NOT NULL CHECK(role IN ('admin', 'manager', 'staff')),
  is_active     INTEGER NOT NULL DEFAULT 1,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (tenant_id, user_id, role)
);
CREATE INDEX IF NOT EXISTS idx_memberships_tenant_user ON tenant_memberships (tenant_id, user_id);
CREATE INDEX IF NOT EXISTS idx_memberships_user ON tenant_memberships (user_id);

INSERT OR IGNORE INTO tenants (
  id, slug, display_name, legal_name, subtitle, branding, feature_flags, status
) VALUES (
  'dogar', 'dogar', 'DOGAR TRADING', 'Dogar Trading Corporation',
  'Overseas Employment Promoters',
  '{"primary":"#2563eb","accent":"#0ea5e9"}',
  '{"clients":true,"demand_files":true,"candidates":true,"documents":true,"users":true,"reference_data":true,"settings":true}',
  'active'
);

-- Current development and original Dogar host mapping. Production tenants
-- must be registered with a verified agency hostname before authentication.
INSERT OR IGNORE INTO tenant_domains (hostname, tenant_id, verified_at, is_primary)
VALUES ('dogar.local', 'dogar', datetime('now'), 1);

ALTER TABLE auth_sessions ADD COLUMN tenant_id TEXT;
ALTER TABLE profiles ADD COLUMN tenant_id TEXT;
ALTER TABLE user_roles ADD COLUMN tenant_id TEXT;
ALTER TABLE cities ADD COLUMN tenant_id TEXT;
ALTER TABLE visa_categories ADD COLUMN tenant_id TEXT;
ALTER TABLE embassies ADD COLUMN tenant_id TEXT;
ALTER TABLE medical_centers ADD COLUMN tenant_id TEXT;
ALTER TABLE clients ADD COLUMN tenant_id TEXT;
ALTER TABLE client_contacts ADD COLUMN tenant_id TEXT;
ALTER TABLE demand_files ADD COLUMN tenant_id TEXT;
ALTER TABLE demand_trades ADD COLUMN tenant_id TEXT;
ALTER TABLE candidates ADD COLUMN tenant_id TEXT;
ALTER TABLE trade_assignments ADD COLUMN tenant_id TEXT;
ALTER TABLE transactions ADD COLUMN tenant_id TEXT;
ALTER TABLE settings ADD COLUMN tenant_id TEXT;
ALTER TABLE depositors ADD COLUMN tenant_id TEXT;
ALTER TABLE document_templates ADD COLUMN tenant_id TEXT;
ALTER TABLE storage_objects ADD COLUMN tenant_id TEXT;
ALTER TABLE candidate_status_history ADD COLUMN tenant_id TEXT;
ALTER TABLE candidate_checklists ADD COLUMN tenant_id TEXT;
ALTER TABLE document_print_logs ADD COLUMN tenant_id TEXT;
ALTER TABLE audit_log ADD COLUMN tenant_id TEXT;
ALTER TABLE login_history ADD COLUMN tenant_id TEXT;
ALTER TABLE login_attempts ADD COLUMN tenant_id TEXT;
ALTER TABLE password_resets ADD COLUMN tenant_id TEXT;

UPDATE auth_sessions SET tenant_id = 'dogar' WHERE tenant_id IS NULL;
UPDATE profiles SET tenant_id = 'dogar' WHERE tenant_id IS NULL;
UPDATE user_roles SET tenant_id = 'dogar' WHERE tenant_id IS NULL;
UPDATE cities SET tenant_id = 'dogar' WHERE tenant_id IS NULL;
UPDATE visa_categories SET tenant_id = 'dogar' WHERE tenant_id IS NULL;
UPDATE embassies SET tenant_id = 'dogar' WHERE tenant_id IS NULL;
UPDATE medical_centers SET tenant_id = 'dogar' WHERE tenant_id IS NULL;
UPDATE clients SET tenant_id = 'dogar' WHERE tenant_id IS NULL;
UPDATE client_contacts SET tenant_id = 'dogar' WHERE tenant_id IS NULL;
UPDATE demand_files SET tenant_id = 'dogar' WHERE tenant_id IS NULL;
UPDATE demand_trades SET tenant_id = 'dogar' WHERE tenant_id IS NULL;
UPDATE candidates SET tenant_id = 'dogar' WHERE tenant_id IS NULL;
UPDATE trade_assignments SET tenant_id = 'dogar' WHERE tenant_id IS NULL;
UPDATE transactions SET tenant_id = 'dogar' WHERE tenant_id IS NULL;
UPDATE settings SET tenant_id = 'dogar' WHERE tenant_id IS NULL;
UPDATE depositors SET tenant_id = 'dogar' WHERE tenant_id IS NULL;
UPDATE document_templates SET tenant_id = 'dogar' WHERE tenant_id IS NULL;
UPDATE storage_objects SET tenant_id = 'dogar' WHERE tenant_id IS NULL;
UPDATE candidate_status_history SET tenant_id = 'dogar' WHERE tenant_id IS NULL;
UPDATE candidate_checklists SET tenant_id = 'dogar' WHERE tenant_id IS NULL;
UPDATE document_print_logs SET tenant_id = 'dogar' WHERE tenant_id IS NULL;
UPDATE audit_log SET tenant_id = 'dogar' WHERE tenant_id IS NULL;
UPDATE login_history SET tenant_id = 'dogar' WHERE tenant_id IS NULL;
UPDATE login_attempts SET tenant_id = 'dogar' WHERE tenant_id IS NULL;
UPDATE password_resets SET tenant_id = 'dogar' WHERE tenant_id IS NULL;

INSERT OR IGNORE INTO tenant_memberships (id, tenant_id, user_id, role, is_active)
SELECT 'dogar-membership:' || user_id || ':' || role, 'dogar', user_id, role, 1
FROM user_roles;

CREATE INDEX IF NOT EXISTS idx_auth_sessions_tenant ON auth_sessions (tenant_id, user_id);
CREATE INDEX IF NOT EXISTS idx_profiles_tenant ON profiles (tenant_id, id);
CREATE INDEX IF NOT EXISTS idx_roles_tenant_user ON user_roles (tenant_id, user_id);
CREATE INDEX IF NOT EXISTS idx_clients_tenant_created ON clients (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_demand_files_tenant_created ON demand_files (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_candidates_tenant_created ON candidates (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_demand_trades_tenant_file ON demand_trades (tenant_id, demand_file_id);
CREATE INDEX IF NOT EXISTS idx_assignments_tenant_trade ON trade_assignments (tenant_id, trade_id);
CREATE INDEX IF NOT EXISTS idx_status_history_tenant_candidate ON candidate_status_history (tenant_id, candidate_id, created_at);
CREATE INDEX IF NOT EXISTS idx_checklists_tenant_candidate ON candidate_checklists (tenant_id, candidate_id);
CREATE INDEX IF NOT EXISTS idx_print_logs_tenant_created ON document_print_logs (tenant_id, created_at);
CREATE INDEX IF NOT EXISTS idx_audit_tenant_created ON audit_log (tenant_id, created_at);
CREATE INDEX IF NOT EXISTS idx_storage_tenant_object ON storage_objects (tenant_id, bucket, path);
