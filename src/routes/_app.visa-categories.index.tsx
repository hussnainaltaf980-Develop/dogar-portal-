import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth";

export const Route = createFileRoute("/_app/visa-categories/")({
  head: () => ({ meta: [{ title: "Visa Categories · Dogar OEP" }, { name: "description", content: "Manage visa trades and employment categories." }, { property: "og:title", content: "Visa Categories · Dogar OEP" }, { property: "og:description", content: "Manage visa trades and employment categories." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: VisaCats,
});

function VisaCats() {
  const qc = useQueryClient();
  const { can } = useAuth();
  const canManage = can("reference-data.manage");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", description: "" });
  const { data: rows = [], isLoading, isError, error } = useQuery({
    queryKey: ["visa_categories"],
    queryFn: async () => (await supabase.from("visa_categories").select("*").order("name")).data ?? [],
  });
  const create = useMutation({
    mutationFn: async () => {
      if (!form.name.trim()) throw new Error("Name required");
      const { error } = await supabase.from("visa_categories").insert(form);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Added"); setForm({ name: "", description: "" }); setOpen(false); qc.invalidateQueries({ queryKey: ["visa_categories"] }); },
    onError: (e: any) => toast.error(e.message),
  });
  const del = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from("visa_categories").delete().eq("id", id); if (error) throw error; },
    onSuccess: () => { toast.success("Removed"); qc.invalidateQueries({ queryKey: ["visa_categories"] }); },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <>
      <PageHeader title="Visa Categories" subtitle={`${rows.length} categories`} actions={canManage ? (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button><Plus /> Add</Button></DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>New visa category</DialogTitle></DialogHeader>
            <div className="space-y-3 py-2">
              <div className="space-y-1.5"><Label>Name *</Label>
                <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Query Clerk, Web Developer…" /></div>
              <div className="space-y-1.5"><Label>Description</Label>
                <Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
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
              <tr><th className="px-4 py-3">Name</th><th className="px-4 py-3">Arabic name</th><th className="px-4 py-3">Description</th>{canManage && <th className="px-4 py-3 text-right">Actions</th>}</tr>
            </thead>
            <tbody>
              {isLoading && <tr><td colSpan={canManage ? 4 : 3} className="px-4 py-10 text-center text-muted-foreground">Loading…</td></tr>}
              {isError && <tr><td colSpan={canManage ? 4 : 3} className="px-4 py-10 text-center text-destructive">Unable to load visa categories. {error instanceof Error ? error.message : "Please retry or contact support."}</td></tr>}
              {!isLoading && !isError && rows.length === 0 && <tr><td colSpan={canManage ? 4 : 3} className="px-4 py-10 text-center text-muted-foreground">No categories yet.</td></tr>}
              {!isLoading && !isError && rows.map((r: any) => (
                <tr key={r.id} className="border-t hover:bg-muted/30">
                  <td className="px-4 py-3 font-medium">{r.name}</td>
                  <td className="px-4 py-3 text-muted-foreground" dir="rtl">{r.name_arabic || "—"}</td>
                  <td className="px-4 py-3 text-muted-foreground">{r.description || "—"}</td>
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
}
