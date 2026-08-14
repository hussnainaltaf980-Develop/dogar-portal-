-- Dogar OEP Portal — migration 0002
-- Adds the workflow / audit / security tables required for production:
--   candidate_status_history, candidate_checklists, document_print_logs,
--   audit_log, login_history, login_attempts, password_resets.
-- Also adds performance indexes for the real query patterns and a few
-- integrity indexes. Purely additive — existing data is untouched.

PRAGMA foreign_keys = ON;

-- ---- Candidate workflow: status history ---------------------------------
CREATE TABLE IF NOT EXISTS candidate_status_history (
  id           TEXT PRIMARY KEY,
  candidate_id TEXT NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
  from_status  TEXT,
  to_status    TEXT NOT NULL,
  note         TEXT,
  changed_by   TEXT REFERENCES auth_users(id) ON DELETE SET NULL,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_status_history_candidate ON candidate_status_history (candidate_id, created_at);

-- ---- Candidate workflow: document / process checklist -------------------
CREATE TABLE IF NOT EXISTS candidate_checklists (
  id            TEXT PRIMARY KEY,
  candidate_id  TEXT NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
  item_key      TEXT NOT NULL,          -- e.g. passport, medical, protector, visa_stamp
  item_label    TEXT NOT NULL,
  is_verified   INTEGER NOT NULL DEFAULT 0,
  verified_by   TEXT REFERENCES auth_users(id) ON DELETE SET NULL,
  verified_at   TEXT,
  note          TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (candidate_id, item_key)
);
CREATE INDEX IF NOT EXISTS idx_checklist_candidate ON candidate_checklists (candidate_id);

-- ---- Document print audit ------------------------------------------------
CREATE TABLE IF NOT EXISTS document_print_logs (
  id            TEXT PRIMARY KEY,
  template_id   TEXT,
  template_name TEXT,
  candidate_id  TEXT REFERENCES candidates(id) ON DELETE SET NULL,
  demand_file_id TEXT REFERENCES demand_files(id) ON DELETE SET NULL,
  doc_kind      TEXT NOT NULL DEFAULT 'candidate',  -- candidate | demand
  printed_by    TEXT REFERENCES auth_users(id) ON DELETE SET NULL,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_print_logs_created ON document_print_logs (created_at);
CREATE INDEX IF NOT EXISTS idx_print_logs_candidate ON document_print_logs (candidate_id);

-- ---- Global audit log ----------------------------------------------------
CREATE TABLE IF NOT EXISTS audit_log (
  id          TEXT PRIMARY KEY,
  actor_id    TEXT REFERENCES auth_users(id) ON DELETE SET NULL,
  actor_email TEXT,
  action      TEXT NOT NULL,            -- e.g. client.create, candidate.assign
  entity      TEXT,                     -- table / resource name
  entity_id   TEXT,
  outcome     TEXT NOT NULL DEFAULT 'success', -- success | denied | error
  metadata    TEXT,                     -- JSON blob
  request_id  TEXT,
  ip          TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log (created_at);
CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit_log (actor_id);
CREATE INDEX IF NOT EXISTS idx_audit_action ON audit_log (action);

-- ---- Login history (success + failure) ----------------------------------
CREATE TABLE IF NOT EXISTS login_history (
  id          TEXT PRIMARY KEY,
  user_id     TEXT REFERENCES auth_users(id) ON DELETE SET NULL,
  email       TEXT,
  success     INTEGER NOT NULL DEFAULT 0,
  ip          TEXT,
  user_agent  TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_login_history_created ON login_history (created_at);
CREATE INDEX IF NOT EXISTS idx_login_history_email ON login_history (email);

-- ---- Login throttling (per email+ip window) ------------------------------
CREATE TABLE IF NOT EXISTS login_attempts (
  id          TEXT PRIMARY KEY,
  key         TEXT NOT NULL,            -- lower(email)|ip
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_login_attempts_key ON login_attempts (key, created_at);

-- ---- Password reset tokens (one-time, expiring) --------------------------
CREATE TABLE IF NOT EXISTS password_resets (
  token       TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
  expires_at  TEXT NOT NULL,
  used_at     TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets (user_id);

-- ---- Session hardening: track refresh token + rotation -------------------
-- auth_sessions gains a distinct refresh_token and last-seen columns.
-- SQLite: ADD COLUMN is safe/idempotent-guarded by the app loader.
ALTER TABLE auth_sessions ADD COLUMN refresh_token TEXT;
ALTER TABLE auth_sessions ADD COLUMN user_agent TEXT;
ALTER TABLE auth_sessions ADD COLUMN ip TEXT;
ALTER TABLE auth_sessions ADD COLUMN last_seen_at TEXT;
CREATE INDEX IF NOT EXISTS idx_auth_sessions_refresh ON auth_sessions (refresh_token);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_user ON auth_sessions (user_id);

-- ---- auth_users: account activation / lockout ----------------------------
ALTER TABLE auth_users ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1;
ALTER TABLE auth_users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0;

-- ---- Performance indexes for real query patterns -------------------------
CREATE INDEX IF NOT EXISTS idx_candidates_name ON candidates (name);
CREATE INDEX IF NOT EXISTS idx_candidates_status ON candidates (status);
CREATE INDEX IF NOT EXISTS idx_candidates_passport ON candidates (passport_no);
CREATE INDEX IF NOT EXISTS idx_candidates_cnic ON candidates (cnic);
CREATE INDEX IF NOT EXISTS idx_trade_assignments_trade ON trade_assignments (trade_id);
CREATE INDEX IF NOT EXISTS idx_trade_assignments_candidate ON trade_assignments (candidate_id);
CREATE INDEX IF NOT EXISTS idx_client_contacts_client ON client_contacts (client_id);
CREATE INDEX IF NOT EXISTS idx_demand_files_number ON demand_files (file_number);
CREATE INDEX IF NOT EXISTS idx_transactions_demand ON transactions (demand_file_id);
