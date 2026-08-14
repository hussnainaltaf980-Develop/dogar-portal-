import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/PageHeader";
import { CandidateDrawer } from "@/components/CandidateDrawer";
import { Stepper } from "@/components/Stepper";
import { PhotoUpload } from "@/components/PhotoUpload";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ArrowLeft, ArrowRight, Check, FileStack, FileText, Flag, Loader2, Pencil, Printer, RotateCcw, Sparkles, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import { useRealtimeQuery } from "@/hooks/use-realtime-query";
import { useAuth } from "@/lib/auth";
import {
  DEMAND_DOCUMENTS,
  openDemandDocument,
  type DemandDoc,
  type DemandLetterKey,
} from "@/lib/demandDocuments";
import { logPrint } from "@/lib/templateStore";

const ACTIVE_ASSIGNMENTS = new Set(["assigned", "pending", "selected", "active", "deployed", "processing"]);

type TradeRow = { id: string; visa_category_name: string; quantity: number | string | null; salary: number | string | null };
type AssignmentRow = { candidate_id: string; trade_id: string; status: string };
type CandidateRow = { id: string; name: string; passport_no: string | null; phone: string | null; status: string; photo_url: string | null };

type CandidateForm = {
  name: string; name_arabic: string; gender: string; marital_status: string; religion: string;
  date_of_birth: string; place_of_birth: string; nationality: string; qualification: string;
  father_name: string; father_name_arabic: string; mother_name: string;
  next_of_kin_name: string; next_of_kin_relation: string; next_of_kin_phone: string; next_of_kin_nic: string;
  address: string; phone: string; tehsil: string; district: string; province: string;
  passport_no: string; passport_issue_date: string; passport_expiry_date: string; passport_issue_place: string;
  cnic: string; nicop: string; photo_url: string | null;
};

const INITIAL_FORM: CandidateForm = {
  name: "", name_arabic: "", gender: "", marital_status: "", religion: "Islam",
  date_of_birth: "", place_of_birth: "", nationality: "PAKISTANI", qualification: "",
  father_name: "", father_name_arabic: "", mother_name: "", next_of_kin_name: "",
  next_of_kin_relation: "", next_of_kin_phone: "", next_of_kin_nic: "", address: "",
  phone: "", tehsil: "", district: "", province: "", passport_no: "", passport_issue_date: "",
  passport_expiry_date: "", passport_issue_place: "", cnic: "", nicop: "", photo_url: null,
};

const ASSIGN_STEPS = [
  { id: "personal", title: "Personal", description: "Name, gender, DOB and identity." },
  { id: "family", title: "Family", description: "Parent and next-of-kin details." },
  { id: "address", title: "Address", description: "Location and contact details." },
  { id: "passport", title: "Passport", description: "Passport and national IDs." },
  { id: "photo", title: "Photo & review", description: "Attach a photo and confirm." },
];

export const Route = createFileRoute("/_app/demand-files/$id")({
  head: () => ({
    meta: [
      { title: "Demand file · Dogar OEP" },
      { name: "description", content: "Demand file details, sponsor information and assigned candidates." },
    ],
  }),
  component: DemandFileDetail,
});

function DemandFileDetail() {
  const { id } = Route.useParams();
  const { can, roles } = useAuth();
  const readOnlyStaff = roles.includes("staff") && !roles.includes("admin") && !roles.includes("manager");
  const canAssign = can("candidates.assign") && !readOnlyStaff;
  const [detailTab, setDetailTab] = useState<"overview" | "trades" | "documents">("overview");
  const [openCandidateId, setOpenCandidateId] = useState<string | null>(null);
  const [assignTrade, setAssignTrade] = useState<TradeRow | null>(null);
  useRealtimeQuery("demand_files", [["demand-file", id]]);
  useRealtimeQuery("demand_trades", [["demand-file-trades", id]]);
  useRealtimeQuery("trade_assignments", [["demand-file-assignments", id]]);

  const { data: file, isLoading } = useQuery({
    queryKey: ["demand-file", id],
    queryFn: async () => {
      const { data, error } = await supabase.from("demand_files").select("*, clients(id, name, country, phone)").eq("id", id).maybeSingle();
      if (error) throw error;
      return data as any;
    },
  });

  const { data: trades = [] } = useQuery({
    queryKey: ["demand-file-trades", id],
    queryFn: async () => {
      const { data, error } = await supabase.from("demand_trades").select("*").eq("demand_file_id", id).order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as TradeRow[];
    },
  });

  const tradeIds = trades.map((t) => t.id);
  const { data: assignments = [] } = useQuery({
    enabled: tradeIds.length > 0,
    queryKey: ["demand-file-assignments", id, tradeIds.join(",")],
    queryFn: async () => {
      const { data, error } = await supabase.from("trade_assignments").select("candidate_id, trade_id, status").in("trade_id", tradeIds);
      if (error) throw error;
      return (data ?? []) as AssignmentRow[];
    },
  });

  const candidateIds = [...new Set(assignments.filter((a) => ACTIVE_ASSIGNMENTS.has(a.status)).map((a) => a.candidate_id))];
  const { data: candidates = [] } = useQuery({
    enabled: candidateIds.length > 0,
    queryKey: ["demand-file-candidates", id, candidateIds.join(",")],
    queryFn: async () => {
      const { data, error } = await supabase.from("candidates").select("id, name, passport_no, phone, status, photo_url").in("id", candidateIds);
      if (error) throw error;
      return (data ?? []) as CandidateRow[];
    },
  });

  const candidateById = useMemo(() => new Map(candidates.map((candidate) => [candidate.id, candidate])), [candidates]);
  const assignmentsByTrade = useMemo(() => {
    const map = new Map<string, AssignmentRow[]>();
    for (const assignment of assignments) {
      if (!ACTIVE_ASSIGNMENTS.has(assignment.status)) continue;
      const rows = map.get(assignment.trade_id) ?? [];
      rows.push(assignment);
      map.set(assignment.trade_id, rows);
    }
    return map;
  }, [assignments]);
  const positions = trades.reduce((sum, trade) => sum + (Number(trade.quantity) || 0), 0);
  const assigned = [...assignmentsByTrade.values()].reduce((sum, rows) => sum + rows.length, 0);
  const available = Math.max(0, positions - assigned);
  const kpis = [
    { label: "Trades", value: trades.length },
    { label: "Positions", value: positions },
    { label: "Assigned", value: assigned },
    { label: "Available", value: available },
  ];

  const docData: DemandDoc = {
    file_number: file?.file_number,
    sponsor_name: file?.sponsor_name,
    sponsor_name_arabic: file?.sponsor_name_arabic,
    sponsor_address: file?.sponsor_address,
    sponsor_phone: file?.sponsor_phone,
    visa_number: file?.visa_number,
    permission_no: file?.permission_no,
    permission_date: file?.permission_date,
    country: file?.country,
    receiving_date: file?.receiving_date,
    client_name: file?.clients?.name,
    trades: trades.map((trade) => ({ visa_category_name: trade.visa_category_name, quantity: trade.quantity == null ? null : Number(trade.quantity), salary: trade.salary == null ? null : Number(trade.salary) })),
  };
  const allKeys = DEMAND_DOCUMENTS.map((x) => x.key) as DemandLetterKey[];

  return (
    <>
      <PageHeader
        title={file ? `File ${file.file_number}` : "Demand file"}
        subtitle={file?.clients?.name ?? "Loading…"}
        actions={<Button asChild variant="outline" size="sm"><Link to="/demand-files"><ArrowLeft className="h-4 w-4" /> All files</Link></Button>}
      />

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {kpis.map((k) => <Card key={k.label} className="p-4"><div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{k.label}</div><div className="mt-1 text-2xl font-bold tabular-nums">{k.value}</div></Card>)}
      </div>

      <nav className="mb-6 flex gap-1 overflow-x-auto rounded-xl border bg-card p-1.5" aria-label="Demand file detail sections">
        <button type="button" onClick={() => setDetailTab("overview")} className={`flex min-h-10 items-center gap-2 whitespace-nowrap rounded-lg px-4 text-sm font-semibold transition ${detailTab === "overview" ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}><FileText className="h-4 w-4" /> Overview</button>
        <button type="button" onClick={() => setDetailTab("trades")} className={`flex min-h-10 items-center gap-2 whitespace-nowrap rounded-lg px-4 text-sm font-semibold transition ${detailTab === "trades" ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}><Flag className="h-4 w-4" /> Trades & Candidates <Badge variant="secondary" className="ml-1">{trades.length}</Badge></button>
        <button type="button" onClick={() => setDetailTab("documents")} className={`flex min-h-10 items-center gap-2 whitespace-nowrap rounded-lg px-4 text-sm font-semibold transition ${detailTab === "documents" ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}><FileStack className="h-4 w-4" /> Documents</button>
      </nav>

      <div className={detailTab === "overview" ? "grid gap-6 lg:grid-cols-[360px_1fr]" : "space-y-6"}>
        <Card className={detailTab === "overview" ? "p-6" : "hidden"}>
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold"><FileText className="h-4 w-4 text-primary" /> File details</div>
          {isLoading || !file ? <div className="text-sm text-muted-foreground">Loading…</div> : <dl className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-x-4 gap-y-3 text-sm">
            <dt className="text-muted-foreground">File no</dt><dd className="font-medium">{file.file_number}</dd>
            <dt className="text-muted-foreground">Receiving date</dt><dd className="font-medium">{file.receiving_date ?? "—"}</dd>
            <dt className="text-muted-foreground">Client</dt><dd className="font-medium">{file.client_id ? <Link to="/clients/$id" params={{ id: file.client_id }} className="text-primary hover:underline">{file.clients?.name ?? "—"}</Link> : "—"}</dd>
            <dt className="text-muted-foreground">Sponsor</dt><dd className="font-medium">{file.sponsor_name ?? "—"}</dd>
            <dt className="text-muted-foreground">Country</dt><dd className="font-medium">{file.country ?? "—"}</dd>
            <dt className="text-muted-foreground">Visa no</dt><dd className="font-medium">{file.visa_number ?? "—"}</dd>
            <dt className="text-muted-foreground">Permission no</dt><dd className="font-medium">{file.permission_no ?? "—"}</dd>
            <dt className="text-muted-foreground">Status</dt><dd><Badge variant={file.status === "active" ? "default" : "secondary"} className="capitalize">{file.status}</Badge></dd>
          </dl>}
        </Card>

        <div className="space-y-6">
          {detailTab === "overview" && <Card className="p-0">
            <div className="border-b p-5"><div className="flex items-center gap-2 text-sm font-semibold"><Flag className="h-4 w-4 text-primary" /> Sponsor, visa and processing context</div><p className="mt-1 text-xs text-muted-foreground">Core demand information remains visible without collapsing the recruitment workflow.</p></div>
            {isLoading || !file ? <div className="p-6 text-sm text-muted-foreground">Loading demand details…</div> : <dl className="grid gap-x-8 gap-y-5 p-6 sm:grid-cols-2"><div><dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Sponsor (Arabic)</dt><dd className="mt-1 text-sm font-medium" dir="rtl">{file.sponsor_name_arabic ?? "—"}</dd></div><div><dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Sponsor phone</dt><dd className="mt-1 text-sm font-medium">{file.sponsor_phone ?? "—"}</dd></div><div><dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Sponsor address</dt><dd className="mt-1 text-sm font-medium">{file.sponsor_address ?? "—"}</dd></div><div><dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Embassy</dt><dd className="mt-1 text-sm font-medium">{file.embassy ?? "Not selected"}</dd></div><div><dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Permission date</dt><dd className="mt-1 text-sm font-medium">{file.permission_date ?? "—"}</dd></div><div><dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Visa number</dt><dd className="mt-1 font-mono text-sm font-medium">{file.visa_number ?? "—"}</dd></div></dl>}
          </Card>}
          <Card className={detailTab === "trades" ? "p-0" : "hidden"}>
            <div className="border-b p-4"><div className="flex items-center justify-between gap-3"><div><div className="flex items-center gap-2 text-sm font-semibold"><Flag className="h-4 w-4 text-primary" /> Trades & assignment capacity</div><p className="mt-1 text-xs text-muted-foreground">Candidates can only be created from an available trade position.</p></div><Badge variant="outline">{trades.length} trade{trades.length === 1 ? "" : "s"}</Badge></div></div>
            <div className="grid gap-4 p-4 md:grid-cols-2">
              {trades.length === 0 ? <div className="col-span-full py-8 text-center text-sm text-muted-foreground">No trades recorded.</div> : trades.map((trade) => {
                const tradeAssignments = assignmentsByTrade.get(trade.id) ?? [];
                const assignedCount = tradeAssignments.length;
                const quantity = Math.max(0, Number(trade.quantity) || 0);
                const availableCount = Math.max(0, quantity - assignedCount);
                const progress = quantity ? Math.min(100, Math.round((assignedCount / quantity) * 100)) : 0;
                const tradeCandidates = tradeAssignments.map((assignment) => candidateById.get(assignment.candidate_id)).filter(Boolean) as CandidateRow[];
                return <Card key={trade.id} className="overflow-hidden border bg-background shadow-sm">
                  <div className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-3"><div><h3 className="font-semibold">{trade.visa_category_name}</h3><p className="mt-0.5 text-xs text-muted-foreground">Salary: {Number(trade.salary || 0).toLocaleString()}</p></div><Badge variant={availableCount > 0 ? "secondary" : "default"}>{availableCount > 0 ? `${availableCount} available` : "Fully assigned"}</Badge></div>
                    <div><div className="mb-1 flex items-center justify-between text-xs text-muted-foreground"><span>{assignedCount} of {quantity} assigned</span><span>{progress}%</span></div><div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${progress}%` }} /></div></div>
                    {canAssign && availableCount > 0 && <Button size="sm" className="w-full" onClick={() => setAssignTrade(trade)}><UserPlus className="h-4 w-4" /> Assign candidate</Button>}
                  </div>
                  <div className="border-t bg-muted/20 p-3">
                    {tradeCandidates.length === 0 ? <div className="px-1 py-1 text-xs text-muted-foreground">No candidates assigned to this trade yet.</div> : <div className="space-y-2">{tradeCandidates.map((candidate) => <button type="button" key={candidate.id} onClick={() => setOpenCandidateId(candidate.id)} className="flex w-full items-center gap-3 rounded-lg border bg-card px-3 py-2 text-left transition hover:border-primary hover:bg-primary/5"><div className="grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-full bg-muted">{candidate.photo_url ? <img src={candidate.photo_url} alt="" className="h-full w-full object-cover" /> : <span className="text-xs font-bold text-muted-foreground">{candidate.name.slice(0, 1).toUpperCase()}</span>}</div><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-primary">{candidate.name}</span><span className="block truncate text-xs text-muted-foreground">{candidate.passport_no ?? "No passport"} · {candidate.phone ?? "No phone"}</span></span><Badge variant="outline" className="shrink-0 text-[10px] capitalize">{candidate.status.replace(/_/g, " ")}</Badge></button>)}</div>}
                  </div>
                </Card>;
              })}
            </div>
          </Card>

          <Card className={detailTab === "trades" ? "p-0" : "hidden"}>
            <div className="flex items-center gap-2 border-b p-4 text-sm font-semibold"><Users className="h-4 w-4 text-primary" /> All assigned candidates <span className="text-muted-foreground">({assigned})</span></div>
            <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground"><tr><th className="px-4 py-3">Candidate</th><th className="px-4 py-3">Passport</th><th className="px-4 py-3">Phone</th><th className="px-4 py-3">Status</th></tr></thead><tbody>{candidates.length === 0 ? <tr><td colSpan={4} className="px-4 py-10 text-center text-muted-foreground">No candidates assigned to this file yet.</td></tr> : candidates.map((candidate) => <tr key={candidate.id} className="cursor-pointer border-t hover:bg-muted/30" onClick={() => setOpenCandidateId(candidate.id)}><td className="px-4 py-3"><div className="flex items-center gap-3">{candidate.photo_url ? <img src={candidate.photo_url} alt="" className="h-9 w-9 rounded-full object-cover" /> : <div className="grid h-9 w-9 place-items-center rounded-full bg-muted text-xs font-bold text-muted-foreground">{candidate.name.slice(0, 1).toUpperCase()}</div>}<span className="font-medium text-primary hover:underline">{candidate.name}</span></div></td><td className="px-4 py-3 font-mono text-xs">{candidate.passport_no ?? "—"}</td><td className="px-4 py-3 text-muted-foreground">{candidate.phone ?? "—"}</td><td className="px-4 py-3"><Badge variant="secondary" className="capitalize"><Flag className="mr-1 h-3 w-3" /> {candidate.status.replace(/_/g, " ")}</Badge></td></tr>)}</tbody></table></div>
          </Card>

          <Card className={detailTab === "documents" ? "p-0" : "hidden"}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b p-4"><div className="flex items-center gap-2 text-sm font-semibold"><FileStack className="h-4 w-4 text-primary" /> Permission Documents <span className="text-muted-foreground">({DEMAND_DOCUMENTS.length})</span></div><Button size="sm" onClick={() => { void logPrint({ demandFileId: id, docKind: "demand", templateName: "Permission Packet" }); openDemandDocument(allKeys, docData); }} disabled={!file}><Printer className="h-4 w-4" /> Print All (Packet)</Button></div>
            <div className="p-4"><div className="mb-3 rounded-md border border-blue-100 bg-blue-50 px-3 py-2 text-xs text-blue-800">Documents are rendered on the company letterhead with this demand&rsquo;s sponsor, visa and trade data filled in automatically. Click a document to open and print it, or use <b>Print All</b> for the full packet.</div><div className="divide-y rounded-lg border">{DEMAND_DOCUMENTS.map((doc) => <button key={doc.key} type="button" onClick={() => { void logPrint({ demandFileId: id, docKind: "demand", templateId: doc.key, templateName: doc.name }); openDemandDocument(doc.key, docData); }} disabled={!file} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-primary/5 disabled:opacity-50"><span className="min-w-0"><span className="flex items-center gap-2 font-medium"><FileText className="h-4 w-4 text-primary" /> {doc.name}</span><span className="mt-0.5 block truncate text-xs text-muted-foreground">{doc.description}</span></span><Printer className="h-4 w-4 shrink-0 text-muted-foreground" /></button>)}</div></div>
          </Card>
        </div>
      </div>

      <CandidateDrawer candidateId={openCandidateId} open={!!openCandidateId} onOpenChange={(value) => !value && setOpenCandidateId(null)} />
      <AssignCandidateDialog trade={assignTrade} fileNumber={file?.file_number ?? ""} onOpenChange={(value) => !value && setAssignTrade(null)} onSuccess={() => { setAssignTrade(null); }} />
    </>
  );
}

function AssignCandidateDialog({ trade, fileNumber, onOpenChange, onSuccess }: { trade: TradeRow | null; fileNumber: string; onOpenChange: (open: boolean) => void; onSuccess: () => void }) {
  const qc = useQueryClient();
  const open = !!trade;
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<CandidateForm>(INITIAL_FORM);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [croppedPreview, setCroppedPreview] = useState<string | null>(null);
  const [croppedBlob, setCroppedBlob] = useState<Blob | null>(null);
  const [cropping, setCropping] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setStep(0);
      setForm({ ...INITIAL_FORM });
      setPhotoFile(null);
      setCroppedPreview(null);
      setCroppedBlob(null);
      setSubmitError(null);
    }
  }, [trade?.id, open]);

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;
    if (!photoFile) { setCroppedPreview(null); setCroppedBlob(null); return; }
    setCropping(true);
    (async () => {
      try {
        const { cropToJpeg } = await import("@/lib/image");
        const blob = await cropToJpeg(photoFile);
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setCroppedBlob(blob);
        setCroppedPreview(objectUrl);
      } catch {
        if (!cancelled) { setCroppedBlob(null); setCroppedPreview(null); toast.error("Could not prepare the photo preview. Try another image."); }
      } finally { if (!cancelled) setCropping(false); }
    })();
    return () => { cancelled = true; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [photoFile]);

  const set = <K extends keyof CandidateForm>(key: K, value: CandidateForm[K]) => setForm((current) => ({ ...current, [key]: value }));
  const errors = useMemo(() => validateAssignStep(step, form), [step, form]);
  const canNext = Object.keys(errors).length === 0;
  const assign = useMutation({
    mutationFn: async () => {
      if (!trade) throw new Error("Choose a trade first.");
      setSubmitError(null);
      let finalPhotoUrl = form.photo_url;
      if (photoFile) {
        let blob = croppedBlob;
        if (!blob) {
          const { cropToJpeg } = await import("@/lib/image");
          blob = await cropToJpeg(photoFile);
        }
        const path = `${crypto.randomUUID()}.jpg`;
        const upload = await supabase.storage.from("candidate-photos").upload(path, blob, { contentType: "image/jpeg", upsert: false });
        if (upload.error) throw new Error(`Photo upload failed: ${upload.error.message}`);
        const signed = await supabase.storage.from("candidate-photos").createSignedUrl(path, 60 * 60 * 24 * 365);
        if (signed.error || !signed.data?.signedUrl) throw new Error(`Photo link could not be created: ${signed.error?.message ?? "unknown error"}`);
        finalPhotoUrl = signed.data.signedUrl;
      }
      const payload: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(form)) payload[key] = key === "photo_url" ? finalPhotoUrl : (typeof value === "string" && value.trim() === "" ? null : value);
      for (const key of ["date_of_birth", "passport_issue_date", "passport_expiry_date"]) if (payload[key] === "") payload[key] = null;
      const { data, error } = await supabase.rpc("assign", { trade_id: trade.id, candidate: payload });
      if (error) throw new Error(error.message);
      return data;
    },
    onSuccess: () => {
      toast.success(`Candidate assigned to ${trade?.visa_category_name ?? "trade"}.`);
      qc.invalidateQueries({ queryKey: ["demand-file-trades"] });
      qc.invalidateQueries({ queryKey: ["demand-file-assignments"] });
      qc.invalidateQueries({ queryKey: ["demand-file-candidates"] });
      qc.invalidateQueries({ queryKey: ["candidates"] });
      onSuccess();
    },
    onError: (error: any) => { const message = error?.message ?? "Could not assign candidate."; setSubmitError(message); toast.error(message); },
  });

  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-4xl"><DialogHeader><DialogTitle>Assign candidate to {trade?.visa_category_name ?? "trade"}</DialogTitle><DialogDescription>{fileNumber ? `Demand file ${fileNumber}. ` : ""}This position is capacity-checked when you submit.</DialogDescription></DialogHeader><div className="py-2"><Stepper steps={ASSIGN_STEPS} current={step} onJump={setStep} /></div><Card className="border-muted bg-muted/20 p-5"><div className="mb-5 flex items-center gap-2 text-sm font-semibold text-primary"><Sparkles className="h-4 w-4" /> Step {step + 1} of {ASSIGN_STEPS.length} — {ASSIGN_STEPS[step].title}</div>{step === 0 && <AssignPersonal form={form} set={set} errors={errors} />}{step === 1 && <AssignFamily form={form} set={set} errors={errors} />}{step === 2 && <AssignAddress form={form} set={set} errors={errors} />}{step === 3 && <AssignPassport form={form} set={set} errors={errors} />}{step === 4 && <AssignPhoto form={form} set={set} errors={errors} onPhotoFile={setPhotoFile} croppedPreview={croppedPreview} cropping={cropping} />}{submitError && <div role="alert" className="mt-5 rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive"><div className="font-semibold">Assignment was not completed.</div><div className="mt-0.5">{submitError}</div><Button variant="outline" size="sm" className="mt-3" onClick={() => assign.mutate()} disabled={assign.isPending}><RotateCcw className="mr-1 h-3.5 w-3.5" /> Try again</Button></div>}</Card><Separator className="my-5" /><DialogFooter className="flex-col-reverse gap-3 sm:flex-row sm:justify-between"><Button variant="outline" onClick={() => setStep((current) => Math.max(0, current - 1))} disabled={step === 0 || assign.isPending}><ArrowLeft className="h-4 w-4" /> Previous</Button>{step < ASSIGN_STEPS.length - 1 ? <Button onClick={() => canNext && setStep((current) => current + 1)} disabled={!canNext}>Next step <ArrowRight className="h-4 w-4" /></Button> : <Button onClick={() => canNext && assign.mutate()} disabled={!canNext || assign.isPending}>{assign.isPending ? <><Loader2 className="h-4 w-4 animate-spin" /> Assigning…</> : <><Check className="h-4 w-4" /> Create & assign</>}</Button>}</DialogFooter></DialogContent></Dialog>;
}

type StepProps = { form: CandidateForm; set: <K extends keyof CandidateForm>(key: K, value: CandidateForm[K]) => void; errors: Record<string, string> };

function Field({ label, required, error, hint, children }: { label: string; required?: boolean; error?: string; hint?: string; children: React.ReactNode }) { return <div className="space-y-1.5"><Label className="flex items-center gap-1 text-sm">{label}{required && <span className="text-destructive">*</span>}</Label>{children}{error ? <p className="text-xs font-medium text-destructive">{error}</p> : hint ? <p className="text-[11px] text-muted-foreground">{hint}</p> : null}</div>; }

function AssignPersonal({ form, set, errors }: StepProps) { return <div className="grid gap-5 md:grid-cols-2"><Field label="Full name (English)" required error={errors.name} hint="As written in the passport."><Input value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Muhammad Ali Khan" /></Field><Field label="Full name (Arabic)"><Input dir="rtl" value={form.name_arabic} onChange={(e) => set("name_arabic", e.target.value)} /></Field><Field label="Gender" required error={errors.gender}><select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={form.gender} onChange={(e) => set("gender", e.target.value)}><option value="">Select gender</option><option value="Male">Male</option><option value="Female">Female</option></select></Field><Field label="Marital status"><select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={form.marital_status} onChange={(e) => set("marital_status", e.target.value)}><option value="">Select status</option><option value="Single">Single</option><option value="Married">Married</option><option value="Divorced">Divorced</option><option value="Widowed">Widowed</option></select></Field><Field label="Religion"><Input value={form.religion} onChange={(e) => set("religion", e.target.value)} /></Field><Field label="Date of birth" required error={errors.date_of_birth}><Input type="date" value={form.date_of_birth} onChange={(e) => set("date_of_birth", e.target.value)} /></Field><Field label="Place of birth"><Input value={form.place_of_birth} onChange={(e) => set("place_of_birth", e.target.value)} /></Field><Field label="Qualification"><Input value={form.qualification} onChange={(e) => set("qualification", e.target.value)} placeholder="Matric / Bachelor / Skilled" /></Field></div>; }

function AssignFamily({ form, set, errors }: StepProps) { return <div className="grid gap-5 md:grid-cols-2"><Field label="Father's name" required error={errors.father_name}><Input value={form.father_name} onChange={(e) => set("father_name", e.target.value)} /></Field><Field label="Father's name (Arabic)"><Input dir="rtl" value={form.father_name_arabic} onChange={(e) => set("father_name_arabic", e.target.value)} /></Field><Field label="Mother's name"><Input value={form.mother_name} onChange={(e) => set("mother_name", e.target.value)} /></Field><div className="space-y-4 rounded-lg border bg-background p-4 md:col-span-2"><div className="text-sm font-semibold">Next of kin</div><div className="grid gap-4 md:grid-cols-2"><Field label="Name" required error={errors.next_of_kin_name}><Input value={form.next_of_kin_name} onChange={(e) => set("next_of_kin_name", e.target.value)} /></Field><Field label="Relation"><Input value={form.next_of_kin_relation} onChange={(e) => set("next_of_kin_relation", e.target.value)} placeholder="Father / Brother / Spouse" /></Field><Field label="Phone"><Input value={form.next_of_kin_phone} onChange={(e) => set("next_of_kin_phone", e.target.value)} /></Field><Field label="CNIC"><Input value={form.next_of_kin_nic} onChange={(e) => set("next_of_kin_nic", e.target.value)} /></Field></div></div></div>; }

function AssignAddress({ form, set, errors }: StepProps) { return <div className="grid gap-5 md:grid-cols-2"><Field label="Phone number" required error={errors.phone}><Input value={form.phone} onChange={(e) => set("phone", e.target.value)} placeholder="+92 3xx xxxxxxx" /></Field><Field label="Province"><Input value={form.province} onChange={(e) => set("province", e.target.value)} /></Field><Field label="District"><Input value={form.district} onChange={(e) => set("district", e.target.value)} /></Field><Field label="Tehsil"><Input value={form.tehsil} onChange={(e) => set("tehsil", e.target.value)} /></Field><div className="md:col-span-2"><Field label="Full postal address"><Textarea rows={3} value={form.address} onChange={(e) => set("address", e.target.value)} /></Field></div></div>; }

function AssignPassport({ form, set, errors }: StepProps) { return <div className="grid gap-5 md:grid-cols-2"><Field label="Passport number" required error={errors.passport_no} hint="Enter exactly as printed on the passport."><Input value={form.passport_no} onChange={(e) => set("passport_no", e.target.value.toUpperCase())} placeholder="AB1234567" /></Field><Field label="Place of issue"><Input value={form.passport_issue_place} onChange={(e) => set("passport_issue_place", e.target.value)} /></Field><Field label="Passport issue date"><Input type="date" value={form.passport_issue_date} onChange={(e) => set("passport_issue_date", e.target.value)} /></Field><Field label="Passport expiry date" error={errors.passport_expiry_date}><Input type="date" value={form.passport_expiry_date} onChange={(e) => set("passport_expiry_date", e.target.value)} /></Field><Field label="CNIC"><Input value={form.cnic} onChange={(e) => set("cnic", e.target.value)} placeholder="xxxxx-xxxxxxx-x" /></Field><Field label="NICOP"><Input value={form.nicop} onChange={(e) => set("nicop", e.target.value)} /></Field></div>; }

function AssignPhoto({ form, set, errors, onPhotoFile, croppedPreview, cropping }: StepProps & { onPhotoFile: (file: File | null) => void; croppedPreview: string | null; cropping: boolean }) { return <div className="grid gap-6 md:grid-cols-[minmax(0,260px)_1fr]"><div className="space-y-4"><PhotoUpload value={form.photo_url} onChange={(url, file) => { set("photo_url", url); onPhotoFile(file); }} />{(cropping || croppedPreview) && <div className="rounded-lg border bg-background p-3"><div className="mb-2 text-xs font-semibold">Stored photo preview</div>{cropping ? <div className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Preparing passport crop…</div> : <img src={croppedPreview!} alt="Cropped candidate preview" className="h-32 w-24 rounded-md object-cover" />}</div>}</div><div className="space-y-4"><div className="rounded-lg border bg-background p-4"><div className="mb-3 flex items-center gap-2 text-sm font-semibold"><Check className="h-4 w-4 text-primary" /> Assignment summary</div><dl className="grid grid-cols-2 gap-y-2 text-xs"><dt className="text-muted-foreground">Name</dt><dd className="font-medium">{form.name || "—"}</dd><dt className="text-muted-foreground">Father</dt><dd className="font-medium">{form.father_name || "—"}</dd><dt className="text-muted-foreground">Passport</dt><dd className="font-medium">{form.passport_no || "—"}</dd><dt className="text-muted-foreground">Phone</dt><dd className="font-medium">{form.phone || "—"}</dd><dt className="text-muted-foreground">DOB</dt><dd className="font-medium">{form.date_of_birth || "—"}</dd></dl></div><p className="text-xs text-muted-foreground">Submitting creates the candidate and assignment atomically. Capacity is checked again by the server.</p></div></div>; }

function validateAssignStep(step: number, form: CandidateForm): Record<string, string> { const errors: Record<string, string> = {}; if (step === 0) { if (!form.name.trim()) errors.name = "Full name is required."; if (!form.gender) errors.gender = "Please select gender."; if (!form.date_of_birth) errors.date_of_birth = "Date of birth is required."; } if (step === 1) { if (!form.father_name.trim()) errors.father_name = "Father's name is required."; if (!form.next_of_kin_name.trim()) errors.next_of_kin_name = "Next of kin is required."; } if (step === 2 && !form.phone.trim()) errors.phone = "Contact phone is required."; if (step === 3) { if (!form.passport_no.trim()) errors.passport_no = "Passport number is required."; if (form.passport_expiry_date && new Date(form.passport_expiry_date) < new Date()) errors.passport_expiry_date = "Passport has already expired."; } return errors; }
