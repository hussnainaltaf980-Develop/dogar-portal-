import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { CandidateDrawer } from "@/components/CandidateDrawer";
import { supabase } from "@/integrations/supabase/client";
import { ChevronLeft, ChevronRight, Search, Users } from "lucide-react";
import { useRealtimeQuery } from "@/hooks/use-realtime-query";

const PAGE_SIZE = 25;

export const Route = createFileRoute("/_app/candidates/")({
  head: () => ({ meta: [{ title: "Candidates · Dogar OEP" }] }),
  component: CandidatesList,
});

function CandidatesList() {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const [demandId, setDemandId] = useState("all");
  const [page, setPage] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  useRealtimeQuery("candidates", [["candidates"]]);

  useEffect(() => setPage(0), [q, status, demandId]);

  const { data: demandOptions = [] } = useQuery({
    queryKey: ["candidate-demand-options"],
    queryFn: async () => {
      const { data, error } = await supabase.from("demand_files").select("id, file_number").order("created_at", { ascending: false }).limit(500);
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: result, isLoading, isError, error } = useQuery({
    queryKey: ["candidates", q, status, demandId, page],
    queryFn: async () => {
      let query = supabase.from("candidates").select("id, name, passport_no, phone, status, photo_url, demand_file_id, embassy, visa_form, bataq_no", { count: "exact" }).order("created_at", { ascending: false }).order("id", { ascending: false }).range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);
      if (q.trim()) query = query.ilike("name", `%${q.trim()}%`);
      if (status !== "all") query = query.eq("status", status);
      if (demandId !== "all") query = query.eq("demand_file_id", demandId);
      const response = await query;
      if (response.error) throw response.error;
      return { rows: response.data ?? [], total: response.count ?? 0 };
    },
  });

  const rows = result?.rows ?? [];
  const total = result?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const visiblePage = Math.min(page, pageCount - 1);

  useEffect(() => {
    if (page !== visiblePage) setPage(visiblePage);
  }, [page, visiblePage]);

  return (
    <>
      <PageHeader title="Candidates" subtitle="Review candidate profiles, photos, passports and demand-file assignments." actions={<span className="text-xs text-muted-foreground">Created via Demand File → Trade → Assign</span>} />
      <Card className="p-4">
        <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative max-w-sm flex-1"><Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by candidate name…" className="pl-9" /></div>
          <select className="h-10 rounded-md border bg-background px-3 text-sm" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter candidates by status"><option value="all">All statuses</option><option value="pending">Pending</option><option value="selected">Selected</option><option value="processing">Processing</option><option value="deployed">Deployed</option><option value="visa_issued">Visa issued</option></select>
          <select className="h-10 min-w-48 rounded-md border bg-background px-3 text-sm" value={demandId} onChange={(e) => setDemandId(e.target.value)} aria-label="Filter candidates by demand file"><option value="all">All demand files</option>{demandOptions.map((d: any) => <option key={d.id} value={d.id}>{d.file_number}</option>)}</select>
        </div>
        <div className="mb-3 flex items-center justify-between text-xs text-muted-foreground"><span>{total.toLocaleString()} candidate{total === 1 ? "" : "s"}</span><span>Newest assignments first</span></div>
        {isLoading ? <div className="p-10 text-center text-sm text-muted-foreground">Loading…</div> : isError ? <div className="p-10 text-center text-sm text-destructive">Unable to load candidates. {error instanceof Error ? error.message : "Please retry or contact support."}</div> : rows.length === 0 ? <div className="flex flex-col items-center gap-3 p-12 text-center"><div className="grid h-12 w-12 place-items-center rounded-full bg-primary/10 text-primary"><Users className="h-6 w-6" /></div><div className="text-sm font-medium">No candidates match these filters</div><p className="max-w-md text-sm text-muted-foreground">Candidates are created only from an available Demand File trade position.</p></div> : <div className="overflow-x-auto rounded-lg border"><table className="w-full min-w-[940px] text-sm"><thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground"><tr><th className="px-4 py-3">Candidate</th><th className="px-4 py-3">Passport</th><th className="px-4 py-3">Phone</th><th className="hidden px-4 py-3 lg:table-cell">Embassy</th><th className="hidden px-4 py-3 lg:table-cell">Visa Form</th><th className="hidden px-4 py-3 xl:table-cell">Bataq No.</th><th className="px-4 py-3">Status</th><th className="px-4 py-3"></th></tr></thead><tbody className="divide-y">{rows.map((c: any) => <tr key={c.id} className="cursor-pointer hover:bg-muted/30" onClick={() => setOpenId(c.id)}><td className="px-4 py-3"><div className="flex items-center gap-3">{c.photo_url ? <img src={c.photo_url} alt="" className="h-9 w-9 rounded-full object-cover" /> : <div className="grid h-9 w-9 place-items-center rounded-full bg-muted text-xs font-semibold text-muted-foreground">{(c.name ?? "?").slice(0, 1)}</div>}<button type="button" onClick={(e) => { e.stopPropagation(); setOpenId(c.id); }} className="text-left font-semibold text-primary hover:underline">{c.name}</button></div></td><td className="px-4 py-3 font-mono text-xs">{c.passport_no ?? "—"}</td><td className="px-4 py-3">{c.phone ?? "—"}</td><td className="hidden px-4 py-3 lg:table-cell">{c.embassy ?? "—"}</td><td className="hidden px-4 py-3 lg:table-cell">{c.visa_form ?? "—"}</td><td className="hidden px-4 py-3 font-mono text-xs xl:table-cell">{c.bataq_no ?? "—"}</td><td className="px-4 py-3"><Badge variant="secondary" className="capitalize">{String(c.status ?? "").replace(/_/g, " ")}</Badge></td><td className="px-4 py-3 text-right"><span className="text-xs font-semibold text-primary">Open →</span></td></tr>)}</tbody></table></div>}
        <div className="mt-4 flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between"><div className="text-xs text-muted-foreground">Page {visiblePage + 1} of {pageCount}</div><div className="flex items-center gap-1"><button type="button" className="inline-flex h-9 items-center gap-1 rounded-md border px-3 text-sm disabled:cursor-not-allowed disabled:opacity-50" onClick={() => setPage((current) => Math.max(0, current - 1))} disabled={visiblePage === 0}><ChevronLeft className="h-4 w-4" /> Previous</button>{Array.from({ length: Math.min(pageCount, 7) }, (_, i) => { const pageNumber = pageCount <= 7 ? i : Math.max(0, Math.min(pageCount - 7, visiblePage - 3)) + i; return <button type="button" key={pageNumber} className={`h-9 min-w-9 rounded-md border px-2 text-sm ${pageNumber === visiblePage ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"}`} onClick={() => setPage(pageNumber)}>{pageNumber + 1}</button>; })}<button type="button" className="inline-flex h-9 items-center gap-1 rounded-md border px-3 text-sm disabled:cursor-not-allowed disabled:opacity-50" onClick={() => setPage((current) => Math.min(pageCount - 1, current + 1))} disabled={visiblePage >= pageCount - 1}>Next <ChevronRight className="h-4 w-4" /></button></div></div>
      </Card>
      <CandidateDrawer candidateId={openId} open={!!openId} onOpenChange={(v) => !v && setOpenId(null)} />
    </>
  );
}
