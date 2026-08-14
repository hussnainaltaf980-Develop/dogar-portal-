-- Dogar OEP Portal — D1 (SQLite) schema
-- Translated 1:1 from the original Supabase/Postgres migrations so the
-- application's queries keep working unchanged. UUIDs are stored as TEXT.

PRAGMA foreign_keys = ON;

-- ---- Auth (GoTrue-lite) --------------------------------------------------
CREATE TABLE IF NOT EXISTS auth_users (
  id            TEXT PRIMARY KEY,
  email         TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,           -- salted SHA-256 (hex): salt$hash
  full_name     TEXT NOT NULL DEFAULT '',
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS auth_sessions (
  token       TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at  TEXT NOT NULL
);

-- ---- Profiles & roles ----------------------------------------------------
CREATE TABLE IF NOT EXISTS profiles (
  id         TEXT PRIMARY KEY REFERENCES auth_users(id) ON DELETE CASCADE,
  full_name  TEXT NOT NULL DEFAULT '',
  email      TEXT,
  avatar_url TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS user_roles (
  id      TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
  role    TEXT NOT NULL,                 -- admin | manager | staff
  UNIQUE (user_id, role)
);

-- ---- Lookups -------------------------------------------------------------
CREATE TABLE IF NOT EXISTS cities (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  name_arabic TEXT,
  country     TEXT NOT NULL DEFAULT 'Pakistan',
  legacy_id   INTEGER,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS visa_categories (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  name_arabic TEXT,
  description TEXT,
  legacy_id   INTEGER,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS embassies (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  country    TEXT NOT NULL DEFAULT 'Saudi Arabia',
  city       TEXT,
  address    TEXT,
  phone      TEXT,
  email      TEXT,
  legacy_id  INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS medical_centers (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  code       TEXT,
  city       TEXT,
  address    TEXT,
  phone      TEXT,
  legacy_id  INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---- Clients (sponsors / parties) ---------------------------------------
CREATE TABLE IF NOT EXISTS clients (
  id                   TEXT PRIMARY KEY,
  name                 TEXT NOT NULL,
  name_arabic          TEXT,
  owner_name           TEXT,
  oep_license_number   TEXT,
  emigrant_office      TEXT,
  emigrant_office_name TEXT,
  emigrant_office_city TEXT,
  address              TEXT,
  address_arabic       TEXT,
  phone                TEXT,
  mobile               TEXT,
  fax                  TEXT,
  email                TEXT,
  subdomain            TEXT,
  slug                 TEXT,
  file_prefix          TEXT,
  starting_point       TEXT,
  status               TEXT NOT NULL DEFAULT 'active',
  plan_name            TEXT,
  expiry_date          TEXT,
  city                 TEXT,
  country              TEXT DEFAULT 'Pakistan',
  notes                TEXT,
  legacy_id            INTEGER,
  created_by           TEXT,
  created_at           TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at           TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS clients_name_idx ON clients (name);
CREATE INDEX IF NOT EXISTS clients_status_idx ON clients (status);
CREATE INDEX IF NOT EXISTS idx_clients_legacy ON clients (legacy_id);

CREATE TABLE IF NOT EXISTS client_contacts (
  id         TEXT PRIMARY KEY,
  client_id  TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  designation TEXT,
  phone      TEXT,
  email      TEXT,
  is_primary INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---- Demand files --------------------------------------------------------
CREATE TABLE IF NOT EXISTS demand_files (
  id               TEXT PRIMARY KEY,
  file_number      TEXT NOT NULL UNIQUE,
  client_id        TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  receiving_date   TEXT,
  sponsor_name     TEXT,
  sponsor_name_arabic TEXT,
  sponsor_address  TEXT,
  sponsor_phone    TEXT,
  visa_number      TEXT,
  country          TEXT,
  permission_no    TEXT,
  permission_date  TEXT,
  embassy          TEXT,
  position_title   TEXT,
  total_visas      INTEGER,
  total_amount     REAL,
  visa_category_id TEXT,
  status           TEXT NOT NULL DEFAULT 'active',
  notes            TEXT,
  legacy_id        INTEGER,
  created_by       TEXT,
  created_at       TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at       TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS demand_files_client_idx ON demand_files (client_id);
CREATE INDEX IF NOT EXISTS demand_files_status_idx ON demand_files (status);
CREATE INDEX IF NOT EXISTS idx_demand_files_legacy ON demand_files (legacy_id);

CREATE TABLE IF NOT EXISTS demand_trades (
  id                 TEXT PRIMARY KEY,
  demand_file_id     TEXT NOT NULL REFERENCES demand_files(id) ON DELETE CASCADE,
  visa_category_id   TEXT,
  visa_category_name TEXT NOT NULL,
  quantity           INTEGER NOT NULL DEFAULT 1,
  salary             REAL NOT NULL DEFAULT 0,
  legacy_id          INTEGER,
  created_at         TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_trades_file ON demand_trades (demand_file_id);

-- ---- Candidates ----------------------------------------------------------
CREATE TABLE IF NOT EXISTS candidates (
  id                    TEXT PRIMARY KEY,
  name                  TEXT NOT NULL,
  name_arabic           TEXT,
  father_name           TEXT,
  father_name_arabic    TEXT,
  mother_name           TEXT,
  gender                TEXT,
  marital_status        TEXT,
  religion              TEXT,
  date_of_birth         TEXT,
  place_of_birth        TEXT,
  place_of_birth_arabic TEXT,
  nationality           TEXT DEFAULT 'PAKISTANI',
  address               TEXT,
  phone                 TEXT,
  tehsil                TEXT,
  district              TEXT,
  province              TEXT,
  qualification         TEXT,
  passport_no           TEXT,
  passport_issue_date   TEXT,
  passport_expiry_date  TEXT,
  passport_issue_place  TEXT,
  nicop                 TEXT,
  cnic                  TEXT,
  next_of_kin_name      TEXT,
  next_of_kin_relation  TEXT,
  next_of_kin_phone     TEXT,
  next_of_kin_nic       TEXT,
  photo_url             TEXT,
  demand_file_id        TEXT,
  visa_category_id      TEXT,
  status                TEXT NOT NULL DEFAULT 'pending',
  legacy_id             INTEGER,
  created_at            TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at            TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_candidates_demand_file ON candidates (demand_file_id);
CREATE INDEX IF NOT EXISTS idx_candidates_legacy ON candidates (legacy_id);

CREATE TABLE IF NOT EXISTS trade_assignments (
  id           TEXT PRIMARY KEY,
  trade_id     TEXT NOT NULL REFERENCES demand_trades(id) ON DELETE CASCADE,
  candidate_id TEXT NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
  status       TEXT NOT NULL DEFAULT 'pending',
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (trade_id, candidate_id)
);

-- ---- Financials ----------------------------------------------------------
CREATE TABLE IF NOT EXISTS transactions (
  id             TEXT PRIMARY KEY,
  client_id      TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  demand_file_id TEXT,
  txn_type       TEXT NOT NULL DEFAULT 'invoice',
  txn_date       TEXT NOT NULL DEFAULT (date('now')),
  description    TEXT NOT NULL DEFAULT '',
  debit          REAL NOT NULL DEFAULT 0,
  credit         REAL NOT NULL DEFAULT 0,
  reference      TEXT,
  method         TEXT,
  legacy_id      INTEGER,
  created_by     TEXT,
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS txn_client_idx ON transactions (client_id, txn_date);

-- ---- Settings / depositors ----------------------------------------------
CREATE TABLE IF NOT EXISTS settings (
  id         TEXT PRIMARY KEY,
  setting    TEXT NOT NULL UNIQUE,
  value      TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS depositors (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  cnic          TEXT,
  mobile        TEXT,
  signature_url TEXT,
  status        TEXT NOT NULL DEFAULT 'active',
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---- Document templates (coordinate engine, persisted) -------------------
CREATE TABLE IF NOT EXISTS document_templates (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  description TEXT,
  image       TEXT,               -- URL to bundled scanned form
  page_size   TEXT DEFAULT 'A4',
  fields      TEXT NOT NULL DEFAULT '[]',  -- JSON array of {token,label,x,y,size,...}
  is_custom   INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---- Storage (candidate photos, signatures) ------------------------------
CREATE TABLE IF NOT EXISTS storage_objects (
  bucket     TEXT NOT NULL,
  path       TEXT NOT NULL,
  content_type TEXT,
  data       TEXT NOT NULL,       -- base64 data URL body
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (bucket, path)
);
