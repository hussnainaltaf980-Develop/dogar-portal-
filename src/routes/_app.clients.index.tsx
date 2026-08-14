import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { ChevronLeft, ChevronRight, Eye, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth";

type ClientRow = {
  id: string;
  name: string;
  city: string | null;
  country: string | null;
  phone: string | null;
  status: string;
};

const PAGE_SIZE = 25;

export const Route = createFileRoute("/_app/clients/")({
  head: () => ({ meta: [{ title: "Clients · Dogar OEP" }] }),
  component: ClientsList,
});

function ClientMobileCard({ client }: { client: ClientRow }) {
  return (
    <article className="rounded-xl border bg-card p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="break-words text-sm font-semibold leading-5 text-foreground">{client.name}</p>
          <p className="mt-1 text-xs text-muted-foreground">Client profile</p>
        </div>
        <Badge variant={client.status === "active" ? "default" : "secondary"} className="shrink-0 capitalize">
          {client.status}
        </Badge>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
        <div className="min-w-0">
          <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">City</dt>
          <dd className="mt-0.5 break-words text-foreground">{client.city || "—"}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Country</dt>
          <dd className="mt-0.5 break-words text-foreground">{client.country || "—"}</dd>
        </div>
        <div className="col-span-2 min-w-0">
          <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Phone</dt>
          <dd className="mt-0.5 break-all text-foreground">{client.phone || "—"}</dd>
        </div>
      </dl>

      <Button asChild size="sm" variant="outline" className="mt-4 w-full">
        <Link to="/clients/$id" params={{ id: client.id }}>
          <Eye className="mr-2 h-4 w-4" /> Open client profile
        </Link>
      </Button>
    </article>
  );
}

function ClientsList() {
  const qc = useQueryClient();
  const { can } = useAuth();
  const canCreate = can("clients.create");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", city: "", country: "Pakistan", phone: "", email: "" });

  useEffect(() => setPage(0), [q]);

  const { data: result, isLoading, isError, error } = useQuery({
    queryKey: ["clients", q, page],
    queryFn: async () => {
      let query = supabase
        .from("clients")
        .select("*", { count: "exact" })
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);
      if (q.trim()) query = query.ilike("name", `%${q.trim()}%`);
      const response = await query;
      if (response.error) throw response.error;
      return { rows: (response.data ?? []) as ClientRow[], total: response.count ?? 0 };
    },
  });

  const clients = result?.rows ?? [];
  const total = result?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const visiblePage = Math.min(page, pageCount - 1);

  useEffect(() => {
    if (page !== visiblePage) setPage(visiblePage);
  }, [page, visiblePage]);

  const create = useMutation({
    mutationFn: async () => {
      if (!form.name.trim()) throw new Error("Client name is required");
      const { error: insertError } = await supabase.from("clients").insert({ ...form });
      if (insertError) throw insertError;
    },
    onSuccess: () => {
      toast.success("Client added");
      setForm({ name: "", city: "", country: "Pakistan", phone: "", email: "" });
      setOpen(false);
      qc.invalidateQueries({ queryKey: ["clients"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
    },
    onError: (reason: unknown) => toast.error(reason instanceof Error ? reason.message : "Failed to add client"),
  });

  const paginationStart = pageCount <= 7 ? 0 : Math.max(0, Math.min(pageCount - 7, visiblePage - 3));
  const pageNumbers = Array.from({ length: Math.min(pageCount, 7) }, (_, index) => paginationStart + index);
  const emptyMessage = isLoading ? "Loading…" : isError ? `Unable to load clients. ${error instanceof Error ? error.message : "Please retry or contact support."}` : "No clients match your search.";

  return (
    <>
      <PageHeader
        title="Clients"
        subtitle={`${total.toLocaleString()} client${total === 1 ? "" : "s"} on record · newest first`}
        actions={
          canCreate ? (
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild><Button><Plus /> Add Client</Button></DialogTrigger>
              <DialogContent>
                <DialogHeader><DialogTitle>New client</DialogTitle></DialogHeader>
                <div className="space-y-4 py-2">
                  <div className="space-y-1.5"><Label>Company / Client name *</Label><Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5"><Label>City</Label><Input value={form.city} onChange={(event) => setForm({ ...form, city: event.target.value })} /></div>
                    <div className="space-y-1.5"><Label>Country</Label><Input value={form.country} onChange={(event) => setForm({ ...form, country: event.target.value })} /></div>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5"><Label>Phone</Label><Input value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></div>
                    <div className="space-y-1.5"><Label>Email</Label><Input type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></div>
                  </div>
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                  <Button onClick={() => create.mutate()} disabled={create.isPending}>{create.isPending ? "Saving…" : "Create client"}</Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          ) : <span className="text-xs text-muted-foreground">Read-only access</span>
        }
      />

      <Card className="overflow-hidden p-0">
        <div className="border-b p-4">
          <div className="relative max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="pl-9" placeholder="Search client name…" value={q} onChange={(event) => setQ(event.target.value)} />
          </div>
        </div>

        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr><th className="px-4 py-3">Name</th><th className="px-4 py-3">City</th><th className="px-4 py-3">Country</th><th className="px-4 py-3">Phone</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Actions</th></tr>
            </thead>
            <tbody>
              {(isLoading || isError || clients.length === 0) && <tr><td colSpan={6} className={`px-4 py-10 text-center ${isError ? "text-destructive" : "text-muted-foreground"}`}>{emptyMessage}</td></tr>}
              {!isLoading && !isError && clients.map((client) => <tr key={client.id} className="border-t hover:bg-muted/30"><td className="px-4 py-3 font-medium">{client.name}</td><td className="px-4 py-3 text-muted-foreground">{client.city || "—"}</td><td className="px-4 py-3 text-muted-foreground">{client.country || "—"}</td><td className="px-4 py-3 text-muted-foreground">{client.phone || "—"}</td><td className="px-4 py-3"><Badge variant={client.status === "active" ? "default" : "secondary"} className="capitalize">{client.status}</Badge></td><td className="px-4 py-3 text-right"><Button asChild variant="ghost" size="sm"><Link to="/clients/$id" params={{ id: client.id }}><Eye className="mr-1 h-4 w-4" /> Open</Link></Button></td></tr>)}
            </tbody>
          </table>
        </div>

        <div className="space-y-3 p-3 md:hidden">
          {(isLoading || isError || clients.length === 0) && <p className={`py-10 text-center text-sm ${isError ? "text-destructive" : "text-muted-foreground"}`}>{emptyMessage}</p>}
          {!isLoading && !isError && clients.map((client) => <ClientMobileCard key={client.id} client={client} />)}
        </div>

        <div className="flex flex-col gap-3 border-t px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-xs text-muted-foreground">Page {visiblePage + 1} of {pageCount}</span>
          <div className="w-full overflow-x-auto sm:w-auto">
            <div className="flex min-w-max items-center gap-1">
              <button type="button" className="inline-flex h-9 items-center gap-1 rounded-md border px-3 text-sm disabled:cursor-not-allowed disabled:opacity-50" onClick={() => setPage(Math.max(0, visiblePage - 1))} disabled={visiblePage === 0}><ChevronLeft className="h-4 w-4" /> Previous</button>
              {pageNumbers.map((pageNumber) => <button type="button" key={pageNumber} className={`h-9 min-w-9 rounded-md border px-2 text-sm ${pageNumber === visiblePage ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"}`} onClick={() => setPage(pageNumber)}>{pageNumber + 1}</button>)}
              <button type="button" className="inline-flex h-9 items-center gap-1 rounded-md border px-3 text-sm disabled:cursor-not-allowed disabled:opacity-50" onClick={() => setPage(Math.min(pageCount - 1, visiblePage + 1))} disabled={visiblePage >= pageCount - 1}>Next <ChevronRight className="h-4 w-4" /></button>
            </div>
          </div>
        </div>
      </Card>
    </>
  );
}
