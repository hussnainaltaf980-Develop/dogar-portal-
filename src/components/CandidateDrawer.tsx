import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  User, BookUser, MapPin, Users2, FolderOpen, Briefcase, FileText,
  ListChecks, Flag, Clock, Printer, Pencil, ExternalLink, Loader2, Check,
} from "lucide-react";
import {
  Sheet, SheetContent, SheetHeader, SheetTitle,
} from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { DOC_TEMPLATES, resolveToken, type DocTemplate, type OverlayData } from "@/lib/documentTemplates";
import { loadTemplate, logPrint } from "@/lib/templateStore";
import { printInFrame } from "@/lib/printFrame";
import { cn } from "@/lib/utils";
import { barcodeSvgMarkup, candidateBarcodeFallback } from "@/lib/barcode";

/** Canonical checklist items every candidate file must have. */
const CHECKLIST_ITEMS: { key: string; label: string }[] = [
  { key: "passport", label: "Passport (original + copy)" },
  { key: "cnic", label: "CNIC / NICOP" },
  { key: "photo", label: "Passport-size photographs" },
  { key: "medical", label: "Medical (GAMCA) fitness" },
  { key: "police_clearance", label: "Police character certificate" },
  { key: "education", label: "Education / trade certificates" },
  { key: "experience", label: "Experience letters" },
  { key: "protector", label: "Protector / emigration clearance" },
];

function fmtTs(ts: unknown): string {
  if (!ts) return "—";
  const s = String(ts);
  const d = new Date(s.includes("T") ? s : s.replace(" ", "T") + "Z");
  if (isNaN(d.getTime())) return s;
  return d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

/**
 * CandidateDrawer — a VIEW-ONLY slide-in panel that mirrors the reference
 * portal's candidate side-panel exactly: a gradient hero header (photo, name,
 * ID + status badges), a 6-stage workflow tracker, and 5 tabs
 * (Details · Documents · Check List · Status · Activity).
 */

const WORKFLOW_STAGES = [
  { key: "pending", label: "New" },
  { key: "documents_pending", label: "Docs" },
  { key: "processing", label: "Processing" },
  { key: "visa_issued", label: "Visa" },
  { key: "protector", label: "Protector" },
  { key: "deployed", label: "Deployed" },
] as const;

const STATUS_ALIAS: Record<string, string> = {
  new: "pending",
  docs_pending: "documents_pending",
  issued: "visa_issued",
};

function stageIndex(status?: string): number {
  const s = STATUS_ALIAS[status ?? ""] ?? status ?? "pending";
  const i = WORKFLOW_STAGES.findIndex((x) => x.key === s);
  return i < 0 ? 0 : i;
}

const TABS = [
  { key: "profile", label: "Details", icon: User },
  { key: "documents", label: "Documents", icon: FileText },
  { key: "checklist", label: "Check List", icon: ListChecks },
  { key: "status", label: "Status", icon: Flag },
  { key: "activity", label: "Activity", icon: Clock },
] as const;

type TabKey = (typeof TABS)[number]["key"];

const val = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : String(v));

function InfoCell({ label, value, rtl, mono, className }: { label: string; value: unknown; rtl?: boolean; mono?: boolean; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className={cn("mt-0.5 truncate text-sm font-medium text-foreground", mono && "font-mono")} dir={rtl ? "rtl" : undefined}>
        {val(value)}
      </div>
    </div>
  );
}

function InfoCard({ icon: Icon, title, tint, action, children }: { icon: any; title: string; tint: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-xl border bg-card shadow-sm">
      <header className="flex items-center gap-2 border-b bg-muted/40 px-5 py-3">
        <span className={cn("grid h-8 w-8 place-items-center rounded-lg", tint)}><Icon className="h-4 w-4" /></span>
        <h4 className="text-sm font-semibold text-foreground">{title}</h4>
        {action && <div className="ml-auto">{action}</div>}
      </header>
      <div className="grid grid-cols-2 gap-x-6 gap-y-4 px-5 py-4">{children}</div>
    </section>
  );
}

export function CandidateDrawer({ candidateId, open, onOpenChange }: { candidateId: string | null; open: boolean; onOpenChange: (v: boolean) => void }) {
  const [tab, setTab] = useState<TabKey>("profile");
  const [editOpen, setEditOpen] = useState(false);
  const { can, roles } = useAuth();
  const readOnlyStaff = roles.includes("staff") && !roles.includes("admin") && !roles.includes("manager");
  const qc = useQueryClient();

  const { data: c, isLoading } = useQuery({
    enabled: !!candidateId && open,
    queryKey: ["candidate-drawer", candidateId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("candidates")
        .select("*, visa_categories(name)")
        .eq("id", candidateId)
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;

      // Resolve the linked demand file through the assignment chain:
      // candidate → trade_assignments → demand_trades → demand_files → clients.
      // (The legacy import stores the link here, not on candidates.demand_file_id.)
      let demandFile: any = null;
      let tradeName: string | null = null;
      const { data: asg } = await supabase
        .from("trade_assignments")
        .select("trade_id, status")
        .eq("candidate_id", candidateId)
        .limit(1);
      const tradeId = asg?.[0]?.trade_id;
      if (tradeId) {
        const { data: trade } = await supabase
          .from("demand_trades")
          .select("demand_file_id, visa_category_name")
          .eq("id", tradeId)
          .maybeSingle();
        tradeName = trade?.visa_category_name ?? null;
        if (trade?.demand_file_id) {
          const { data: file } = await supabase
            .from("demand_files")
            .select("id,file_number,sponsor_name,visa_number,country,embassy,client_id,clients(name)")
            .eq("id", trade.demand_file_id)
            .maybeSingle();
          demandFile = file;
        }
      }
      // Fallback to a direct demand_file_id if present.
      if (!demandFile && data.demand_file_id) {
        const { data: file } = await supabase
          .from("demand_files")
            .select("id,file_number,sponsor_name,visa_number,country,embassy,client_id,clients(name)")
          .eq("id", data.demand_file_id)
          .maybeSingle();
        demandFile = file;
      }
      return { ...data, demand_files: demandFile, _tradeName: tradeName } as any;
    },
  });

  const df = c?.demand_files;
  const stage = stageIndex(c?.status);
  const canPrint = can("documents.print");
  const canEditCandidate = can("candidates.update") && !readOnlyStaff;
  const printCandidate = async (templateId?: string) => {
    if (!c || !canPrint) return;
    try {
      const template = await loadTemplate(templateId);
      const data: OverlayData = {
        candidate: c,
        file: df ? { file_number: df.file_number, position_title: c._tradeName, permission_no: df.permission_no, visa_number: df.visa_number } : null,
        client: df?.clients ?? null,
      };
      printInFrame(renderCandidateDocument(template, data));
      void logPrint({ templateId: template.id, templateName: template.name, candidateId: c.id, demandFileId: df?.id ?? null, docKind: "candidate" });
      toast.success(`${template.name} sent to the print dialog.`);
    } catch (error: any) {
      toast.error(error?.message ?? "Could not prepare the document for printing.");
    }
  };
  const initials = (c?.name ?? "?").split(/\s+/).slice(0, 2).map((w: string) => w[0]).join("").toUpperCase();

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto p-0 sm:max-w-[760px]">
        <SheetHeader className="sr-only"><SheetTitle>Candidate profile</SheetTitle></SheetHeader>

        {isLoading || !c ? (
          <div className="grid h-full place-items-center py-24 text-sm text-muted-foreground">
            {isLoading ? "Loading candidate…" : "Candidate not found."}
          </div>
        ) : (
          <>
            {/* HERO HEADER */}
            <div className="relative border-b bg-gradient-to-br from-slate-50 to-slate-100 px-6 py-6">
              <div className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-primary/60 via-primary to-primary/60" />
              <div className="absolute right-4 top-4 flex items-center gap-2">
                {canPrint && <Button size="sm" variant="outline" className="h-8 gap-1.5 text-xs" onClick={() => void printCandidate()}>
                  <Printer className="h-3.5 w-3.5" /> Print
                </Button>}
                {canEditCandidate && <Button size="sm" className="h-8 gap-1.5 text-xs" onClick={() => setEditOpen(true)}>
                  <Pencil className="h-3.5 w-3.5" /> Edit
                </Button>}
              </div>

              <div className="flex items-start gap-5">
                <div className="grid h-24 w-24 shrink-0 place-items-center overflow-hidden rounded-2xl border bg-white text-3xl font-bold text-primary shadow-md ring-4 ring-white">
                  {c.photo_url ? <img src={c.photo_url} alt="" className="h-full w-full object-cover" /> : initials}
                </div>
                <div className="min-w-0 flex-1 pt-1">
                  <h2 className="truncate text-2xl font-bold text-slate-800">{c.name}</h2>
                  <div className="mt-0.5 text-sm text-slate-500">{c.father_name ? `S/O ${c.father_name}` : ""}</div>
                  <div className="mt-3 flex flex-wrap gap-2 text-xs">
                    <span className="flex items-center gap-1.5 rounded-md border bg-white px-2.5 py-1 font-mono font-semibold text-slate-700 shadow-sm">
                      # {c.passport_no || c.cnic || c.legacy_id || "—"}
                    </span>
                    <span className="flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-semibold capitalize text-emerald-800 shadow-sm">
                      <Flag className="h-3 w-3" /> {String(c.status ?? "pending").replace(/_/g, " ")}
                    </span>
                  </div>
                </div>
              </div>

              {/* WORKFLOW TRACKER */}
              <div className="mt-6 rounded-lg border bg-white p-3 shadow-sm">
                <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Workflow Progress</div>
                <div className="flex items-center justify-between gap-1">
                  {WORKFLOW_STAGES.map((s, i) => (
                    <div key={s.key} className="flex flex-1 items-center">
                      <div className="flex flex-col items-center gap-1">
                        <span className={cn(
                          "grid h-7 w-7 place-items-center rounded-full text-[11px] font-bold",
                          i <= stage ? "bg-primary text-primary-foreground" : "bg-slate-200 text-slate-500",
                        )}>{i + 1}</span>
                        <span className={cn("text-[9px] font-medium", i <= stage ? "text-primary" : "text-slate-400")}>{s.label}</span>
                      </div>
                      {i < WORKFLOW_STAGES.length - 1 && (
                        <div className={cn("mx-1 h-0.5 flex-1", i < stage ? "bg-primary" : "bg-slate-200")} />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* TAB STRIP */}
            <nav className="flex gap-1 overflow-x-auto border-b bg-card px-4 pt-3">
              {TABS.map((t) => {
                const Icon = t.icon;
                const active = tab === t.key;
                return (
                  <button
                    key={t.key}
                    onClick={() => setTab(t.key)}
                    className={cn(
                      "flex items-center gap-1.5 whitespace-nowrap rounded-t-md border-b-2 px-3 py-2 text-sm font-medium transition",
                      active ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <Icon className="h-4 w-4" /> {t.label}
                  </button>
                );
              })}
            </nav>

            {/* TAB CONTENT */}
            <div className="space-y-4 bg-muted/20 p-6">
              {tab === "profile" && (
                <>
                  <InfoCard icon={User} title="Personal Information" tint="bg-blue-100 text-blue-600">
                    <InfoCell label="Full Name" value={c.name} />
                    <InfoCell label="Name (Arabic)" value={c.name_arabic} rtl />
                    <InfoCell label="Father's Name" value={c.father_name} />
                    <InfoCell label="Mother's Name" value={c.mother_name} />
                    <InfoCell label="Date of Birth" value={c.date_of_birth} />
                    <InfoCell label="Place of Birth" value={c.place_of_birth} />
                    <InfoCell label="Gender" value={c.gender} />
                    <InfoCell label="Marital Status" value={c.marital_status} />
                    <InfoCell label="Nationality" value={c.nationality} />
                    <InfoCell label="Religion" value={c.religion} />
                    <InfoCell label="Qualification" value={c.qualification} />
                  </InfoCard>

                  <InfoCard icon={BookUser} title="Identity & Passport" tint="bg-blue-100 text-blue-600">
                    <InfoCell label="CNIC" value={c.cnic} mono />
                    <InfoCell label="Passport No." value={c.passport_no} mono />
                    <InfoCell label="Passport Issue Date" value={c.passport_issue_date} />
                    <InfoCell label="Passport Expiry" value={c.passport_expiry_date} />
                    <InfoCell label="Issue Place" value={c.passport_issue_place} />
                    <InfoCell label="NICOP" value={c.nicop} mono />
                  </InfoCard>

                  <InfoCard icon={MapPin} title="Contact & Address" tint="bg-emerald-100 text-emerald-600">
                    <InfoCell label="Phone" value={c.phone} />
                    <InfoCell label="Tehsil" value={c.tehsil} />
                    <InfoCell label="District" value={c.district} />
                    <InfoCell label="Province" value={c.province} />
                    <InfoCell label="Full Address" value={c.address} className="col-span-2" />
                  </InfoCard>

                  <InfoCard icon={Users2} title="Next of Kin" tint="bg-amber-100 text-amber-600">
                    <InfoCell label="Name" value={c.next_of_kin_name} />
                    <InfoCell label="CNIC" value={c.next_of_kin_nic} mono />
                    <InfoCell label="Relationship" value={c.next_of_kin_relation} />
                    <InfoCell label="Phone" value={c.next_of_kin_phone} />
                  </InfoCard>

                  <InfoCard
                    icon={FolderOpen} title="Linked Demand File" tint="bg-blue-100 text-blue-600"
                    action={df ? (
                      <Button asChild size="sm" variant="link" className="h-auto p-0 text-xs">
                        <Link to="/demand-files/$id" params={{ id: df.id }}>Open file <ExternalLink className="ml-0.5 h-3 w-3" /></Link>
                      </Button>
                    ) : null}
                  >
                    <InfoCell label="File Number" value={df?.file_number} mono className="[&_.font-medium]:text-primary" />
                    <InfoCell label="Client / Customer" value={df?.clients?.name} />
                    <InfoCell label="Sponsor" value={df?.sponsor_name} />
                    <InfoCell label="Visa Number" value={df?.visa_number} mono />
                    <InfoCell label="Country" value={df?.country} />
                    <InfoCell label="Embassy" value={c.embassy ?? df?.embassy} />
                    <InfoCell label="Visa Form" value={c.visa_form} />
                    <InfoCell label="Bataq No." value={c.bataq_no || candidateBarcodeFallback(c)} mono />
                  </InfoCard>

                  <InfoCard icon={Briefcase} title="Visa Category" tint="bg-slate-100 text-slate-700 border">
                    <InfoCell label="Trade / Profession" value={c.visa_categories?.name ?? c._tradeName} />
                    <InfoCell label="Status" value={String(c.status ?? "").replace(/_/g, " ")} />
                  </InfoCard>
                </>
              )}

              {tab === "documents" && (
                <div className="space-y-3">
                  <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                    Documents use the <b>real-image coordinate overlay engine</b>. Each button merges this
                    candidate's data onto the actual scanned form image, then prints.
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {DOC_TEMPLATES.filter((t) => isTemplateAvailableForEmbassy(t, c.embassy ?? df?.embassy)).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        disabled={!canPrint}
                        onClick={() => void printCandidate(t.id)}
                        className="flex items-center justify-between rounded-lg border bg-card px-4 py-3 text-left text-sm shadow-sm transition hover:border-primary hover:bg-primary/5 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <span className="flex items-center gap-2 font-medium">
                          <FileText className="h-4 w-4 text-primary" /> {t.name}
                        </span>
                        <Printer className="h-4 w-4 text-muted-foreground" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {tab === "checklist" && (
                                    <ChecklistTab candidateId={c.id} canEdit={can("candidate.checklist") && !readOnlyStaff} />

              )}

              {tab === "status" && (
                <StatusTab
                  candidateId={c.id}
                  currentStatus={c.status ?? "pending"}
                  stage={stage}
                  canChange={can("candidate.status") && canEditCandidate}
                  onChanged={() => {
                    qc.invalidateQueries({ queryKey: ["candidate-drawer", c.id] });
                    qc.invalidateQueries({ queryKey: ["candidates"] });
                  }}
                />
              )}

              {tab === "activity" && (
                <ActivityTab candidateId={c.id} canRead={can("audit.read")} createdAt={c.created_at} updatedAt={c.updated_at} />
              )}
            </div>
          </>
        )}
      </SheetContent>
      </Sheet>
      <EditCandidateDialog candidate={c} open={editOpen} onOpenChange={setEditOpen} onSaved={() => { qc.invalidateQueries({ queryKey: ["candidate-drawer", c?.id] }); qc.invalidateQueries({ queryKey: ["candidates"] }); }} />
    </>
  );
}

function renderCandidateDocument(template: DocTemplate, data: OverlayData): string {
  const escape = (value: unknown) => String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const fields = template.fields.map((field) => {
    const value = resolveToken(field.token, data);
    if (field.kind === "photo" || field.token === "candidate.photo") return value ? `<div style="position:absolute;overflow:hidden;left:${field.x}%;top:${field.y}%;width:${field.w ?? 15}%;height:${field.h ?? 18}%;"><img src="${escape(value)}" alt="Candidate" style="width:100%;height:100%;object-fit:cover;" /></div>` : "";
    if (field.kind === "barcode") {
      const code = value || candidateBarcodeFallback(data.candidate);
      return `<div style="position:absolute;left:${field.x}%;top:${field.y}%;width:${field.w ?? 52}%;height:${field.h ?? 14}%;background:#fff;">${barcodeSvgMarkup(code, { label: `* ${code} *` })}</div>`;
    }
    const text = field.uppercase ? value.toUpperCase() : value;
    return `<span style="position:absolute;left:${field.x}%;top:${field.y}%;white-space:pre;font-weight:500;line-height:1;color:#000;font-size:${field.size ?? 1.6}cqw;${field.align === "center" ? "transform:translateX(-50%);" : ""}">${escape(text)}</span>`;
  }).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escape(template.name)} · Dogar OEP</title><style>*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}html,body{margin:0;padding:0;background:#fff}.sheet{position:relative;width:210mm;height:297mm;overflow:hidden;container-type:inline-size;background:#fff}.sheet>.background{position:absolute;inset:0;width:100%;height:100%;object-fit:fill}.sheet>.overlay{position:absolute;inset:0}@page{size:A4 portrait;margin:0}@media screen{body{background:#525659}.sheet{margin:18px auto;background:#fff;box-shadow:0 4px 18px rgba(0,0,0,.35)}}</style></head><body><section class="sheet">${template.image ? `<img class="background" src="${escape(template.image)}" alt="">` : ""}<div class="overlay">${fields}</div></section></body></html>`;
}

function isTemplateAvailableForEmbassy(template: DocTemplate, embassy: unknown): boolean {
  const value = String(embassy ?? "").toUpperCase();
  if (template.id === "karachi-visa-application") return value.includes("KARACHI") || value.includes("KHI");
  if (template.id === "saudi-visa-application") return value.includes("ISLAMABAD") || value.includes("ISB");
  return true;
}

function EditCandidateDialog({ candidate, open, onOpenChange, onSaved }: { candidate: any; open: boolean; onOpenChange: (open: boolean) => void; onSaved: () => void }) {
  const [form, setForm] = useState({ name: "", father_name: "", phone: "", passport_no: "", address: "", status: "pending" });
  const [initializedId, setInitializedId] = useState<string | null>(null);
  useEffect(() => {
    if (open && candidate && initializedId !== candidate.id) {
      setForm({ name: candidate.name ?? "", father_name: candidate.father_name ?? "", phone: candidate.phone ?? "", passport_no: candidate.passport_no ?? "", address: candidate.address ?? "", status: candidate.status ?? "pending" });
      setInitializedId(candidate.id);
    }
    if (!open) setInitializedId(null);
  }, [candidate, initializedId, open]);
  const save = useMutation({ mutationFn: async () => { if (!form.name.trim()) throw new Error("Candidate name is required"); const { error } = await supabase.from("candidates").update({ ...form, name: form.name.trim() } as never).eq("id", candidate.id); if (error) throw new Error(error.message); }, onSuccess: () => { toast.success("Candidate updated"); onSaved(); onOpenChange(false); }, onError: (error: any) => toast.error(error?.message ?? "Could not update candidate") });
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent><DialogHeader><DialogTitle>Edit candidate</DialogTitle><DialogDescription>Update the core profile details without leaving the demand context.</DialogDescription></DialogHeader><div className="grid gap-4 py-2 sm:grid-cols-2"><div className="space-y-1.5 sm:col-span-2"><Label>Full name</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div><div className="space-y-1.5"><Label>Father's name</Label><Input value={form.father_name} onChange={(e) => setForm({ ...form, father_name: e.target.value })} /></div><div className="space-y-1.5"><Label>Phone</Label><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div><div className="space-y-1.5"><Label>Passport no</Label><Input value={form.passport_no} onChange={(e) => setForm({ ...form, passport_no: e.target.value.toUpperCase() })} /></div><div className="space-y-1.5"><Label>Status</Label><select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}><option value="pending">Pending</option><option value="selected">Selected</option><option value="processing">Processing</option><option value="visa_issued">Visa issued</option><option value="protector">Protector</option><option value="deployed">Deployed</option></select></div><div className="space-y-1.5 sm:col-span-2"><Label>Address</Label><Textarea rows={3} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div></div><DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button><Button onClick={() => save.mutate()} disabled={save.isPending}>{save.isPending ? "Saving…" : "Save changes"}</Button></DialogFooter></DialogContent></Dialog>;
}

/* ------------------------------------------------------------------ */
/* Checklist tab — reads/writes candidate_checklists                   */
/* ------------------------------------------------------------------ */
function ChecklistTab({ candidateId, canEdit }: { candidateId: string; canEdit: boolean }) {
  const qc = useQueryClient();
  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["candidate-checklist", candidateId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("candidate_checklists")
        .select("*")
        .eq("candidate_id", candidateId);
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });

  const byKey = new Map<string, any>();
  for (const r of rows) byKey.set(r.item_key, r);

  const toggle = useMutation({
    mutationFn: async ({ item, verified }: { item: { key: string; label: string }; verified: boolean }) => {
      const existing = byKey.get(item.key);
      if (existing) {
        const { error } = await supabase
          .from("candidate_checklists")
          .update({ is_verified: verified })
          .eq("id", existing.id);
        if (error) throw new Error(error.message);
      } else {
        const { error } = await supabase.from("candidate_checklists").insert({
          candidate_id: candidateId,
          item_key: item.key,
          item_label: item.label,
          is_verified: verified,
        } as never);
        if (error) throw new Error(error.message);
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["candidate-checklist", candidateId] });
    },
    onError: (e: any) => toast.error(e.message || "Could not update checklist"),
  });

  const done = CHECKLIST_ITEMS.filter((i) => byKey.get(i.key)?.is_verified).length;

  return (
    <div className="rounded-xl border bg-card p-5 shadow-sm">
      <div className="mb-4 flex items-center justify-between">
        <h4 className="text-sm font-semibold">Document Checklist</h4>
        <span className="text-xs font-medium text-muted-foreground">
          {done}/{CHECKLIST_ITEMS.length} verified
        </span>
      </div>
      {isLoading ? (
        <div className="py-6 text-center text-sm text-muted-foreground">
          <Loader2 className="mx-auto h-4 w-4 animate-spin" />
        </div>
      ) : (
        <ul className="space-y-1.5 text-sm">
          {CHECKLIST_ITEMS.map((item) => {
            const rec = byKey.get(item.key);
            const verified = !!rec?.is_verified;
            return (
              <li key={item.key} className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2">
                <div className="flex items-center gap-2">
                  <span className={cn("grid h-5 w-5 place-items-center rounded-full text-[10px]", verified ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-400")}>
                    {verified ? <Check className="h-3 w-3" /> : "•"}
                  </span>
                  <div>
                    <span className={verified ? "font-medium text-foreground" : "text-muted-foreground"}>{item.label}</span>
                    {rec?.verified_at && (
                      <div className="text-[10px] text-muted-foreground">Verified {fmtTs(rec.verified_at)}</div>
                    )}
                  </div>
                </div>
                <Switch
                  checked={verified}
                  disabled={!canEdit || toggle.isPending}
                  onCheckedChange={(v) => toggle.mutate({ item, verified: v })}
                />
              </li>
            );
          })}
        </ul>
      )}
      {!canEdit && (
        <p className="mt-3 text-xs text-muted-foreground">You do not have permission to change the checklist.</p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Status tab — timeline from candidate_status_history + change action */
/* ------------------------------------------------------------------ */
function StatusTab({
  candidateId, currentStatus, stage, canChange, onChanged,
}: {
  candidateId: string;
  currentStatus: string;
  stage: number;
  canChange: boolean;
  onChanged: () => void;
}) {
  const qc = useQueryClient();
  const [next, setNext] = useState<string>("");
  const [note, setNote] = useState("");

  const { data: history = [], isLoading } = useQuery({
    queryKey: ["candidate-status-history", candidateId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("candidate_status_history")
        .select("*")
        .eq("candidate_id", candidateId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });

  const change = useMutation({
    mutationFn: async () => {
      if (!next) throw new Error("Choose a new status");
      if (next === currentStatus) throw new Error("Status unchanged");
      // 1. update the candidate status
      const upd = await supabase.from("candidates").update({ status: next } as never).eq("id", candidateId);
      if (upd.error) throw new Error(upd.error.message);
      // 2. record the transition in history (server stamps changed_by/created_at)
      const hist = await supabase.from("candidate_status_history").insert({
        candidate_id: candidateId,
        from_status: currentStatus,
        to_status: next,
        note: note.trim() || null,
      } as never);
      if (hist.error) throw new Error(hist.error.message);
    },
    onSuccess: () => {
      toast.success("Status updated");
      setNote("");
      setNext("");
      qc.invalidateQueries({ queryKey: ["candidate-status-history", candidateId] });
      onChanged();
    },
    onError: (e: any) => toast.error(e.message || "Could not update status"),
  });

  return (
    <div className="space-y-4">
      {canChange && (
        <div className="rounded-xl border bg-card p-5 shadow-sm">
          <h4 className="mb-3 text-sm font-semibold">Change status</h4>
          <div className="grid gap-3 sm:grid-cols-[220px_1fr]">
            <Select value={next} onValueChange={setNext}>
              <SelectTrigger><SelectValue placeholder="New status" /></SelectTrigger>
              <SelectContent>
                {WORKFLOW_STAGES.map((s) => (
                  <SelectItem key={s.key} value={s.key} disabled={s.key === currentStatus}>
                    {s.label}{s.key === currentStatus ? " (current)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional note (reason / remarks)…"
              rows={1}
              className="min-h-[38px]"
            />
          </div>
          <div className="mt-3 flex justify-end">
            <Button size="sm" disabled={!next || change.isPending} onClick={() => change.mutate()}>
              {change.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Update status
            </Button>
          </div>
        </div>
      )}

      <div className="rounded-xl border bg-card p-5 shadow-sm">
        <h4 className="mb-3 text-sm font-semibold">Workflow progress</h4>
        <ol className="mb-5 space-y-3">
          {WORKFLOW_STAGES.map((s, i) => (
            <li key={s.key} className="flex items-center gap-3">
              <span className={cn("grid h-6 w-6 place-items-center rounded-full text-[11px] font-bold", i <= stage ? "bg-primary text-primary-foreground" : "bg-slate-200 text-slate-500")}>{i + 1}</span>
              <span className={cn("text-sm", i <= stage ? "font-medium text-foreground" : "text-muted-foreground")}>{s.label}</span>
              {i === stage && <span className="ml-auto text-xs font-semibold text-primary">Current</span>}
            </li>
          ))}
        </ol>

        <h4 className="mb-3 text-sm font-semibold">Status history</h4>
        {isLoading ? (
          <div className="py-4 text-center"><Loader2 className="mx-auto h-4 w-4 animate-spin text-muted-foreground" /></div>
        ) : history.length === 0 ? (
          <p className="text-sm text-muted-foreground">No status changes recorded yet.</p>
        ) : (
          <ul className="space-y-3">
            {history.map((h) => (
              <li key={h.id} className="flex gap-3 border-l-2 border-primary/30 pl-3">
                <div className="flex-1">
                  <div className="text-sm">
                    <span className="font-medium capitalize">{String(h.to_status ?? "").replace(/_/g, " ")}</span>
                    {h.from_status && (
                      <span className="text-muted-foreground"> ← {String(h.from_status).replace(/_/g, " ")}</span>
                    )}
                  </div>
                  {h.note && <div className="text-xs text-muted-foreground">{h.note}</div>}
                  <div className="text-[10px] text-muted-foreground">{fmtTs(h.created_at)}</div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Activity tab — audit_log entries for this candidate                 */
/* ------------------------------------------------------------------ */
function ActivityTab({
  candidateId, canRead, createdAt, updatedAt,
}: { candidateId: string; canRead: boolean; createdAt: unknown; updatedAt: unknown }) {
  const { data: logs = [], isLoading } = useQuery({
    enabled: canRead,
    queryKey: ["candidate-activity", candidateId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("audit_log")
        .select("*")
        .eq("entity_id", candidateId)
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });

  return (
    <div className="rounded-xl border bg-card p-5 text-sm shadow-sm">
      <h4 className="mb-3 font-semibold">Activity</h4>
      <div className="mb-4 space-y-1 text-xs text-muted-foreground">
        <p>Created: {fmtTs(createdAt)}</p>
        <p>Last updated: {fmtTs(updatedAt)}</p>
      </div>
      {!canRead ? (
        <p className="text-xs text-muted-foreground">You do not have permission to view the audit trail.</p>
      ) : isLoading ? (
        <div className="py-4 text-center"><Loader2 className="mx-auto h-4 w-4 animate-spin text-muted-foreground" /></div>
      ) : logs.length === 0 ? (
        <p className="text-xs text-muted-foreground">No recorded actions for this candidate.</p>
      ) : (
        <ul className="space-y-2">
          {logs.map((l) => (
            <li key={l.id} className="flex items-start gap-2 border-b pb-2 last:border-0">
              <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <div className="min-w-0">
                <div className="text-xs">
                  <span className="font-medium">{l.action}</span>
                  {l.actor_email && <span className="text-muted-foreground"> · {l.actor_email}</span>}
                </div>
                <div className="text-[10px] text-muted-foreground">{fmtTs(l.created_at)}{l.outcome ? ` · ${l.outcome}` : ""}</div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
