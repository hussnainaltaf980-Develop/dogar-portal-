-- Reference-led workflow refinements.
-- This migration is additive: it preserves all legacy Dogar records and adds
-- only tenant-scoped metadata needed for embassy-aware documents and safe file
-- numbering.

ALTER TABLE candidates ADD COLUMN embassy TEXT;
ALTER TABLE candidates ADD COLUMN visa_form TEXT;
ALTER TABLE candidates ADD COLUMN bataq_no TEXT;

CREATE INDEX IF NOT EXISTS idx_candidates_tenant_embassy
  ON candidates (tenant_id, embassy);
CREATE INDEX IF NOT EXISTS idx_candidates_tenant_visa_form
  ON candidates (tenant_id, visa_form);
CREATE UNIQUE INDEX IF NOT EXISTS idx_candidates_tenant_bataq
  ON candidates (tenant_id, bataq_no)
  WHERE bataq_no IS NOT NULL AND bataq_no <> '';

-- A per-tenant sequence prevents a paginated client view from allocating a
-- duplicate demand file number. Existing Dogar files seed the first available
-- number; a gap is acceptable if an attempted creation later fails.
CREATE TABLE IF NOT EXISTS tenant_file_sequences (
  tenant_id TEXT PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  next_number INTEGER NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO tenant_file_sequences (tenant_id, next_number)
SELECT tenant_id,
       COALESCE(MAX(CAST(file_number AS INTEGER)), 0) + 1
FROM demand_files
WHERE tenant_id IS NOT NULL
GROUP BY tenant_id;
