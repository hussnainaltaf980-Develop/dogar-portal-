/**
 * Template persistence layer for the document coordinate editor.
 *
 * Templates start from the built-in DOC_TEMPLATES defaults. Any coordinate
 * edits are saved to the `document_templates` D1 table (JSON `fields` column)
 * through the Supabase-compatible shim, with a localStorage fallback so the
 * editor keeps working even if the API write fails.
 */
import { supabase } from "@/integrations/supabase/client";
import { DOC_TEMPLATES, type DocTemplate, type TemplateField } from "@/lib/documentTemplates";

const LS_KEY = "dogar:doc-templates:v1";

type StoredFields = Record<string, TemplateField[]>;

function readLocal(): StoredFields {
  try {
    const raw = localStorage.getItem(LS_KEY);
    return raw ? (JSON.parse(raw) as StoredFields) : {};
  } catch {
    return {};
  }
}

function writeLocal(id: string, fields: TemplateField[]) {
  try {
    const all = readLocal();
    all[id] = fields;
    localStorage.setItem(LS_KEY, JSON.stringify(all));
  } catch {
    /* ignore quota / private-mode errors */
  }
}

/** Merge a saved field-set into a default template (saved coordinates win). */
function withFields(base: DocTemplate, fields?: TemplateField[] | null): DocTemplate {
  if (!fields || !fields.length) return base;
  return { ...base, fields };
}

/**
 * Load every template, applying saved coordinates. Reads the D1 table first
 * and falls back to (or merges with) localStorage.
 */
export async function loadTemplates(): Promise<DocTemplate[]> {
  const local = readLocal();
  const remote: Record<string, TemplateField[]> = {};

  try {
    const { data, error } = await supabase
      .from("document_templates")
      .select("id, fields");
    if (!error && Array.isArray(data)) {
      for (const row of data as Array<{ id: string; fields: unknown }>) {
        const parsed = parseFields(row.fields);
        if (parsed) remote[row.id] = parsed;
      }
    }
  } catch {
    /* offline / API error → rely on local + defaults */
  }

  return DOC_TEMPLATES.map((t) => withFields(t, remote[t.id] ?? local[t.id]));
}

/** Load a single template with saved coordinates applied. */
export async function loadTemplate(id?: string | null): Promise<DocTemplate> {
  const all = await loadTemplates();
  return all.find((t) => t.id === id) ?? all[0];
}

/**
 * Ensure every built-in template exists as a row in `document_templates`.
 * Runs once (guarded by a session flag) when the documents area loads so all
 * forms are registered server-side. Existing rows — including user edits — are
 * never overwritten; only missing templates are inserted with `is_custom = 0`.
 * Best-effort: any failure (offline, insufficient permission) is swallowed.
 */
let _registered = false;
export async function registerBuiltInTemplates(): Promise<void> {
  if (_registered) return;
  _registered = true;
  try {
    const { data, error } = await supabase.from("document_templates").select("id");
    if (error) return;
    const existing = new Set((Array.isArray(data) ? data : []).map((r: { id: string }) => r.id));
    const missing = DOC_TEMPLATES.filter((t) => !existing.has(t.id));
    for (const t of missing) {
      await supabase.from("document_templates").insert({
        id: t.id,
        name: t.name,
        description: t.description,
        image: t.image,
        page_size: "A4",
        fields: JSON.stringify(t.fields),
        is_custom: 0,
      });
    }
  } catch {
    _registered = false; // allow a later retry
  }
}

/** Persist a template's field coordinates to D1 (upsert) + localStorage. */
export async function saveTemplate(template: DocTemplate): Promise<{ ok: boolean; via: "db" | "local" }> {
  writeLocal(template.id, template.fields);
  try {
    const payload = {
      id: template.id,
      name: template.name,
      description: template.description,
      image: template.image,
      fields: JSON.stringify(template.fields),
      is_custom: 1,
      updated_at: new Date().toISOString(),
    };
    const { error } = await supabase
      .from("document_templates")
      .upsert(payload, { onConflict: "id" });
    if (error) throw error;
    return { ok: true, via: "db" };
  } catch {
    return { ok: true, via: "local" };
  }
}

/** Restore a template to its built-in default coordinates. */
export function defaultTemplate(id: string): DocTemplate | undefined {
  return DOC_TEMPLATES.find((t) => t.id === id);
}

/**
 * Record a document print in `document_print_logs` (best-effort). The server
 * stamps `printed_by` + `created_at`; the client can never forge them. Never
 * throws — a failed log must not block the actual print.
 */
export async function logPrint(entry: {
  templateId?: string | null;
  templateName?: string | null;
  candidateId?: string | null;
  demandFileId?: string | null;
  docKind: "candidate" | "demand";
}): Promise<void> {
  try {
    await supabase.from("document_print_logs").insert({
      template_id: entry.templateId ?? null,
      template_name: entry.templateName ?? null,
      candidate_id: entry.candidateId ?? null,
      demand_file_id: entry.demandFileId ?? null,
      doc_kind: entry.docKind,
    });
  } catch {
    /* audit-only; never block printing */
  }
}

function parseFields(raw: unknown): TemplateField[] | null {
  if (Array.isArray(raw)) return raw as TemplateField[];
  if (typeof raw === "string") {
    try {
      const v = JSON.parse(raw);
      return Array.isArray(v) && v.length ? (v as TemplateField[]) : null;
    } catch {
      return null;
    }
  }
  return null;
}
