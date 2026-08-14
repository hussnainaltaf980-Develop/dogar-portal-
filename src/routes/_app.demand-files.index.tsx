import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ChevronLeft, ChevronRight, Loader2, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { useRealtimeQuery } from "@/hooks/use-realtime-query";
import { useAuth } from "@/lib/auth";

const PAGE_SIZE = 25;
type DemandFileRow = { id: string; file_number: string; client_id: string | null; receiving_date: string | null; sponsor_name: string | null; country: string | null; visa_number: string | null; embassy: string | null; status: string; clients?: { name?: string | null } | null };
type ClientMini = { id: string; name: string };
type EmbassyMini = { id: string; name: string; city: string | null };
type NewDemandForm = { client_id: string; receiving_date: string; sponsor_name: string; sponsor_address: string; sponsor_phone: string; country: string; embassy: string; visa_number: string; permission_no: string };

const newDemandDefaults = (): NewDemandForm => ({
  client_id: "", receiving_date: new Date().toISOString().slice(0, 10), sponsor_name: "", sponsor_address: "", sponsor_phone: "", country: "Saudi Arabia", embassy: "", visa_number: "", permission_no: "",
});

export const Route = createFileRoute("/_app/demand-files/")({
  head: () => ({ meta: [{ title: "Demand Files · Dogar OEP" }] }),
  component: DemandFiles,
});

function DemandFiles() {
  const qc = useQueryClient();
  const { can } = useAuth();
  const canCreate = can("demand.create");
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [form, setForm] = useState<NewDemandForm>(newDemandDefaults);
  useRealtimeQuery("demand_files", [["demand-files"], ["dashboard-stats"]]);
  useRealtimeQuery("demand_trades", [["demand-files"]]);
  useEffect(() => setPage(0), [q]);

  const { data: result, isLoading, isError, error } = useQuery({
    queryKey: ["demand-files", q, page],
    queryFn: async () => {
      let query = supabase.from("demand_files").select("*, clients(name)", { count: "exact" }).order("created_at", { ascending: false }).order("id", { ascending: false }).range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);
      if (q.trim()) query = query.ilike("file_number", `%${q.trim()}%`);
      const response = await query;
      if (response.error) throw response.error;
      return { rows: (response.data ?? []) as DemandFileRow[], total: response.count ?? 0 };
    },
  });
  const files = result?.rows ?? [];
  const total = result?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const visiblePage = Math.min(page, pageCount - 1);
  useEffect(() => { if (page !== visiblePage) setPage(visiblePage); }, [page, visiblePage]);

  const { data: clients = [] } = useQuery({
    queryKey: ["clients-mini"],
    queryFn: async () => ((await supabase.from("clients").select("id,name").order("name")).data ?? []) as ClientMini[],
  });
  const { data: embassies = [] } = useQuery({
    queryKey: ["embassies-mini"],
    queryFn: async () => ((await supabase.from("embassies").select("id,name,city").order("name")).data ?? []) as EmbassyMini[],
  });
  const { data: nextFileData, isFetching: isFetchingNext } = useQuery({
    enabled: open && canCreate,
    queryKey: ["demand-file-next-number"],
    queryFn: async () => {
      const { data, error: rpcError } = await supabase.rpc("demand_file_next_number", {});
      if (rpcError) throw rpcError;
      return data as { next_file_number?: string };
    },
  });
  const nextFileNumber = nextFileData?.next_file_number ?? "";

  const create = useMutation({
    mutationFn: async () => {
      const { data, error: rpcError } = await supabase.rpc("demand_file_create", form);
      if (rpcError) throw rpcError;
      return data as { id?: string; file_number?: string };
    },
    onSuccess: (data) => {
      toast.success(`Demand file ${data?.file_number ?? ""} created.`.trim());
      setOpen(false);
      setForm(newDemandDefaults());
      qc.invalidateQueries({ queryKey: ["demand-files"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
      qc.invalidateQueries({ queryKey: ["demand-file-next-number"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not create the demand file."),
  });

  const set = <K extends keyof NewDemandForm>(key: K, value: NewDemandForm[K]) => setForm((current) => ({ ...current, [key]: value }));
  const requiredMissing = !form.client_id || !form.receiving_date || !form.sponsor_name.trim() || !form.country.trim() || !form.embassy || !form.visa_number.trim();

  return (
    <>
      <PageHeader
        title="Demand Files"
        subtitle={`${total.toLocaleString()} file${total === 1 ? "" : "s"} · newest first`}
        actions={canCreate ? (
          <Dialog open={open} onOpenChange={(value) => { setOpen(value); if (value) setForm(newDemandDefaults()); }}>
            <DialogTrigger asChild><Button><Plus /> New Demand File</Button></DialogTrigger>
            <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
              <DialogHeader>
                <DialogTitle>New Demand File</DialogTitle>
                <DialogDescription>File numbers are allocated securely by the Dogar tenant server when you create the file. Fields marked * are required.</DialogDescription>
              </DialogHeader>
              <div className="grid gap-5 py-3 sm:grid-cols-2">
                <div className="space-y-1.5"><Label>Next file number</Label><div className="flex h-10 items-center rounded-md border bg-muted/40 px-3 font-mono text-sm font-semibold">{isFetchingNext ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Allocating…</> : nextFileNumber || "Unavailable"}</div><p className="text-[11px] text-muted-foreground">Generated by the server; it cannot be edited.</p></div>
                <div className="space-y-1.5"><Label>Receiving date *</Label><Input type="date" value={form.receiving_date} onChange={(e) => set("receiving_date", e.target.value)} /></div>
                <div className="space-y-1.5 sm:col-span-2"><Label>Client *</Label><select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={form.client_id} onChange={(e) => set("client_id", e.target.value)}><option value="">Select client…</option>{clients.map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}</select></div>
                <div className="space-y-1.5"><Label>Sponsor name *</Label><Input value={form.sponsor_name} onChange={(e) => set("sponsor_name", e.target.value)} placeholder="As printed on the visa / permission" /></div>
                <div className="space-y-1.5"><Label>Country *</Label><Input value={form.country} onChange={(e) => set("country", e.target.value)} /></div>
                <div className="space-y-1.5"><Label>Embassy *</Label><select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={form.embassy} onChange={(e) => set("embassy", e.target.value)}><option value="">Select embassy…</option>{embassies.map((embassy) => <option key={embassy.id} value={embassy.id}>{embassy.name}{embassy.city ? ` · ${embassy.city}` : ""}</option>)}</select><p className="text-[11px] text-muted-foreground">This controls the available candidate visa form later.</p></div>
                <div className="space-y-1.5"><Label>Visa number *</Label><Input value={form.visa_number} onChange={(e) => set("visa_number", e.target.value)} /></div>
                <div className="space-y-1.5"><Label>Permission No.</Label><Input value={form.permission_no} onChange={(e) => set("permission_no", e.target.value)} /></div>
                <div className="space-y-1.5"><Label>Sponsor phone</Label><Input value={form.sponsor_phone} onChange={(e) => set("sponsor_phone", e.target.value)} /></div>
                <div className="space-y-1.5 sm:col-span-2"><Label>Sponsor address</Label><Input value={form.sponsor_address} onChange={(e) => set("sponsor_address", e.target.value)} /></div>
              </div>
              <DialogFooter><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button onClick={() => create.mutate()} disabled={create.isPending || requiredMissing || !nextFileNumber}>{create.isPending ? <><Loader2 className="h-4 w-4 animate-spin" /> Creating…</> : "Create Demand File"}</Button></DialogFooter>
            </DialogContent>
          </Dialog>
        ) : <span className="text-xs text-muted-foreground">Read-only access</span>}
      />
      <Card className="p-0">
        <div className="border-b p-4"><div className="relative max-w-sm"><Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" /><Input className="pl-9" placeholder="Search file number…" value={q} onChange={(e) => setQ(e.target.value)} /></div></div>
        <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-sm"><thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground"><tr><th className="px-4 py-3">File No</th><th className="px-4 py-3">Date</th><th className="px-4 py-3">Client</th><th className="px-4 py-3">Sponsor</th><th className="px-4 py-3">Visa No</th><th className="px-4 py-3">Embassy</th><th className="px-4 py-3">Country</th><th className="px-4 py-3">Status</th></tr></thead><tbody>{isLoading && <tr><td colSpan={8} className="px-4 py-10 text-center text-muted-foreground">Loading…</td></tr>}{isError && <tr><td colSpan={8} className="px-4 py-10 text-center text-destructive">Unable to load demand files. {error instanceof Error ? error.message : "Please retry or contact support."}</td></tr>}{!isLoading && !isError && files.length === 0 && <tr><td colSpan={8} className="px-4 py-10 text-center text-muted-foreground">No demand files match your search.</td></tr>}{!isLoading && !isError && files.map((file) => <tr key={file.id} className="border-t hover:bg-muted/30"><td className="px-4 py-3 font-medium"><Link to="/demand-files/$id" params={{ id: file.id }} className="text-primary hover:underline">{file.file_number}</Link></td><td className="px-4 py-3 text-muted-foreground">{file.receiving_date ?? "—"}</td><td className="px-4 py-3">{file.client_id ? <Link to="/clients/$id" params={{ id: file.client_id }} className="text-primary hover:underline">{file.clients?.name ?? "—"}</Link> : <span className="text-muted-foreground">Unassigned</span>}</td><td className="px-4 py-3 text-muted-foreground">{file.sponsor_name ?? "—"}</td><td className="px-4 py-3 text-muted-foreground">{file.visa_number ?? "—"}</td><td className="px-4 py-3 text-muted-foreground">{file.embassy ?? "—"}</td><td className="px-4 py-3 text-muted-foreground">{file.country ?? "—"}</td><td className="px-4 py-3"><Badge variant={file.status === "active" ? "default" : "secondary"} className="capitalize">{file.status}</Badge></td></tr>)}</tbody></table></div>
        <ListPager page={visiblePage} pageCount={pageCount} onPageChange={setPage} />
      </Card>
    </>
  );
}

function ListPager({ page, pageCount, onPageChange }: { page: number; pageCount: number; onPageChange: (page: number) => void }) {
  return <div className="flex flex-col gap-3 border-t px-4 py-3 sm:flex-row sm:items-center sm:justify-between"><span className="text-xs text-muted-foreground">Page {page + 1} of {pageCount}</span><div className="flex items-center gap-1"><button type="button" className="inline-flex h-9 items-center gap-1 rounded-md border px-3 text-sm disabled:cursor-not-allowed disabled:opacity-50" onClick={() => onPageChange(Math.max(0, page - 1))} disabled={page === 0}><ChevronLeft className="h-4 w-4" /> Previous</button>{Array.from({ length: Math.min(pageCount, 7) }, (_, i) => { const pageNumber = pageCount <= 7 ? i : Math.max(0, Math.min(pageCount - 7, page - 3)) + i; return <button type="button" key={pageNumber} className={`h-9 min-w-9 rounded-md border px-2 text-sm ${pageNumber === page ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"}`} onClick={() => onPageChange(pageNumber)}>{pageNumber + 1}</button>; })}<button type="button" className="inline-flex h-9 items-center gap-1 rounded-md border px-3 text-sm disabled:cursor-not-allowed disabled:opacity-50" onClick={() => onPageChange(Math.min(pageCount - 1, page + 1))} disabled={page >= pageCount - 1}>Next <ChevronRight className="h-4 w-4" /></button></div></div>;
}
