import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth";

function makeLookupRoute(opts: {
  table: "cities" | "visa_categories" | "embassies" | "medical_centers";
  title: string;
  fields: Array<{ key: string; label: string; required?: boolean; type?: string }>;
  columns: Array<{ key: string; label: string }>;
}) {
  return function Page() {
    const qc = useQueryClient();
    const { can } = useAuth();
    const canManage = can("reference-data.manage");
    const [open, setOpen] = useState(false);
    const [form, setForm] = useState<Record<string, string>>({});
    const { data: rows = [], isLoading, isError, error } = useQuery({
      queryKey: [opts.table],
      queryFn: async () => (await supabase.from(opts.table).select("*").order("name")).data ?? [],
    });
    const create = useMutation({
      mutationFn: async () => {
        for (const f of opts.fields) if (f.required && !form[f.key]?.trim()) throw new Error(`${f.label} is required`);
        const { error } = await supabase.from(opts.table).insert(form as any);
        if (error) throw error;
      },
      onSuccess: () => { toast.success("Added"); setOpen(false); setForm({}); qc.invalidateQueries({ queryKey: [opts.table] }); },
      onError: (e: any) => toast.error(e.message),
    });
    const del = useMutation({
      mutationFn: async (id: string) => {
        const { error } = await supabase.from(opts.table).delete().eq("id", id);
        if (error) throw error;
      },
      onSuccess: () => { toast.success("Removed"); qc.invalidateQueries({ queryKey: [opts.table] }); },
      onError: (e: any) => toast.error(e.message),
    });

    return (
      <>
        <PageHeader title={opts.title} subtitle={`${rows.length} record${rows.length === 1 ? "" : "s"}`} actions={canManage ? (
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild><Button><Plus /> Add</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>New {opts.title.slice(0, -1)}</DialogTitle></DialogHeader>
              <div className="space-y-3 py-2">
                {opts.fields.map((f) => (
                  <div key={f.key} className="space-y-1.5">
                    <Label>{f.label}{f.required && " *"}</Label>
                    <Input type={f.type ?? "text"} value={form[f.key] ?? ""}
                      onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
                  </div>
                ))}
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                <Button onClick={() => create.mutate()} disabled={create.isPending}>Save</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        ) : <span className="text-xs text-muted-foreground">Read-only access</span>} />
        <Card className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  {opts.columns.map((c) => <th key={c.key} className="px-4 py-3">{c.label}</th>)}
                  {canManage && <th className="px-4 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody>
                                  {isLoading && <tr><td colSpan={opts.columns.length + (canManage ? 1 : 0)} className="px-4 py-10 text-center text-muted-foreground">Loading…</td></tr>}
                  {isError && <tr><td colSpan={opts.columns.length + (canManage ? 1 : 0)} className="px-4 py-10 text-center text-destructive">Unable to load records. {error instanceof Error ? error.message : "Please retry or contact support."}</td></tr>}
                                  {!isLoading && !isError && rows.length === 0 && (
                  <tr><td colSpan={opts.columns.length + (canManage ? 1 : 0)} className="px-4 py-10 text-center text-muted-foreground">No records yet.</td></tr>
                )}
                {!isLoading && !isError && rows.map((r: any) => (
                  <tr key={r.id} className="border-t hover:bg-muted/30">
                    {opts.columns.map((c) => <td key={c.key} className="px-4 py-3">{r[c.key] || "—"}</td>)}
                    {canManage && <td className="px-4 py-3 text-right">
                      <Button size="sm" variant="ghost" onClick={() => { if (confirm("Delete?")) del.mutate(r.id); }}>
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </>
    );
  };
}

export const Route = createFileRoute("/_app/cities/")({
  head: () => ({ meta: [{ title: "Cities · Dogar OEP" }] }),
  component: makeLookupRoute({
    table: "cities",
    title: "Cities",
    fields: [
      { key: "name", label: "City name", required: true },
      { key: "country", label: "Country" },
    ],
    columns: [
      { key: "name", label: "Name" },
      { key: "country", label: "Country" },
    ],
  }),
});
