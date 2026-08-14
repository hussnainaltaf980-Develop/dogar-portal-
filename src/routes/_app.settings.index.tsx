import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Loader2, Save } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";

export const Route = createFileRoute("/_app/settings/")({
  head: () => ({ meta: [{ title: "Settings · Dogar OEP" }] }),
  validateSearch: (s: Record<string, unknown>) => ({
    tab: (s.tab as string | undefined) ?? undefined,
  }),
  component: SettingsPage,
});

type SettingRow = { setting: string; value: string };

/** Fetch every settings key/value as a plain object. */
function useSettings() {
  return useQuery({
    queryKey: ["settings"],
    queryFn: async () => {
      const { data } = await supabase.from("settings").select("setting, value");
      const map: Record<string, string> = {};
      for (const r of (data ?? []) as SettingRow[]) map[r.setting] = r.value ?? "";
      return map;
    },
  });
}

function SettingsPage() {
  const search = Route.useSearch();
  const nav = Route.useNavigate();
  const tab = search.tab ?? "general";

  return (
    <>
      <PageHeader title="Settings" subtitle="Agency profile, depositor identity and default service charges." />
      <Tabs value={tab} onValueChange={(v) => nav({ search: { tab: v } })}>
        <TabsList>
          <TabsTrigger value="general">General</TabsTrigger>
          <TabsTrigger value="depositors">Depositors</TabsTrigger>
          <TabsTrigger value="charges">Service Charges</TabsTrigger>
        </TabsList>
        <TabsContent value="general"><GeneralTab /></TabsContent>
        <TabsContent value="depositors"><DepositorsTab /></TabsContent>
        <TabsContent value="charges"><ChargesTab /></TabsContent>
      </Tabs>
    </>
  );
}

/** Reusable key/value settings form. */
function SettingsForm({
  fields,
  intro,
}: {
  intro?: string;
  fields: Array<{ key: string; label: string; placeholder?: string; textarea?: boolean; type?: string; hint?: string }>;
}) {
  const qc = useQueryClient();
  const { can } = useAuth();
  const canUpdate = can("settings.update");
  const { data: settings, isLoading } = useSettings();
  const [form, setForm] = useState<Record<string, string>>({});

  useEffect(() => {
    if (settings) {
      const next: Record<string, string> = {};
      for (const f of fields) next[f.key] = settings[f.key] ?? "";
      setForm(next);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings]);

  const save = useMutation({
    mutationFn: async () => {
      const rows = fields.map((f) => ({
        id: `setting:${f.key}`,
        setting: f.key,
        value: form[f.key] ?? "",
        updated_at: new Date().toISOString(),
      }));
      const { error } = await supabase.from("settings").upsert(rows, { onConflict: "setting" });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Settings saved.");
      qc.invalidateQueries({ queryKey: ["settings"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not save settings"),
  });

  if (isLoading) {
    return (
      <Card className="flex h-40 items-center justify-center">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </Card>
    );
  }

  return (
    <Card className="space-y-5 p-6">
      {intro && <p className="text-sm text-muted-foreground">{intro}</p>}
      <div className="grid gap-5 sm:grid-cols-2">
        {fields.map((f) => (
          <div key={f.key} className={f.textarea ? "space-y-1.5 sm:col-span-2" : "space-y-1.5"}>
            <Label>{f.label}</Label>
            {f.textarea ? (
              <Textarea
                rows={3}
                value={form[f.key] ?? ""}
                placeholder={f.placeholder}
                disabled={!canUpdate}
                onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
              />
            ) : (
              <Input
                type={f.type ?? "text"}
                value={form[f.key] ?? ""}
                placeholder={f.placeholder}
                disabled={!canUpdate}
                onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
              />
            )}
            {f.hint && <p className="text-xs text-muted-foreground">{f.hint}</p>}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        {!canUpdate && <p className="text-xs text-muted-foreground">Read-only view. Settings changes require administrator access.</p>}
        {canUpdate && (
          <Button onClick={() => save.mutate()} disabled={save.isPending}>
            {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save changes
          </Button>
        )}
      </div>
    </Card>
  );
}

function GeneralTab() {
  return (
    <SettingsForm
      intro="Agency profile used on printed documents and letterheads."
      fields={[
        { key: "agency_name", label: "Agency name (English)", placeholder: "Dogar Overseas Employment Promoters" },
        { key: "agency_name_ar", label: "Agency name (Arabic)", placeholder: "شركة دوغار" },
        { key: "license_number", label: "OEP license number", placeholder: "OEP/xxxx" },
        { key: "agency_phone", label: "Phone", placeholder: "+92 ..." },
        { key: "agency_email", label: "Email", type: "email", placeholder: "office@dogar.local" },
        { key: "file_prefix", label: "File number prefix", placeholder: "DGR", hint: "Prepended to new demand file numbers." },
        { key: "agency_address", label: "Office address", textarea: true },
      ]}
    />
  );
}

function DepositorsTab() {
  return (
    <div className="space-y-6">
      <SettingsForm
        intro="Primary depositor whose identity is stamped on protector forms and receipts."
        fields={[
          { key: "depositor_name", label: "Depositor name" },
          { key: "depositor_father", label: "Father's name" },
          { key: "depositor_cnic", label: "CNIC" },
          { key: "depositor_phone", label: "Mobile" },
        ]}
      />
      <DepositorsRegister />
    </div>
  );
}

function DepositorsRegister() {
  const qc = useQueryClient();
  const { can } = useAuth();
  const canManage = can("depositors.manage");
  const [form, setForm] = useState({ name: "", cnic: "", mobile: "" });
  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["depositors"],
    queryFn: async () => (await supabase.from("depositors").select("*").order("created_at")).data ?? [],
  });
  const add = useMutation({
    mutationFn: async () => {
      if (!form.name.trim()) throw new Error("Name is required");
      const { error } = await supabase.from("depositors").insert({ ...form, status: "active" });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Depositor added");
      setForm({ name: "", cnic: "", mobile: "" });
      qc.invalidateQueries({ queryKey: ["depositors"] });
    },
    onError: (e: any) => toast.error(e.message),
  });
  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("depositors").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Removed");
      qc.invalidateQueries({ queryKey: ["depositors"] });
    },
  });

  return (
    <Card className="p-0">
      <div className="flex flex-wrap items-end gap-3 border-b p-4">
        <div className="min-w-40 flex-1 space-y-1.5">
          <Label className="text-xs">Name</Label>
          <Input disabled={!canManage} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="h-9" />
        </div>
        <div className="min-w-32 flex-1 space-y-1.5">
          <Label className="text-xs">CNIC</Label>
          <Input disabled={!canManage} value={form.cnic} onChange={(e) => setForm({ ...form, cnic: e.target.value })} className="h-9" />
        </div>
        <div className="min-w-32 flex-1 space-y-1.5">
          <Label className="text-xs">Mobile</Label>
          <Input disabled={!canManage} value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} className="h-9" />
        </div>
        {canManage ? <Button onClick={() => add.mutate()} disabled={add.isPending}>Add depositor</Button> : <span className="text-xs text-muted-foreground">Read-only view</span>}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">CNIC</th>
              <th className="px-4 py-3">Mobile</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {isLoading && <tr><td colSpan={4} className="px-4 py-8 text-center text-muted-foreground">Loading…</td></tr>}
            {!isLoading && rows.length === 0 && (
              <tr><td colSpan={4} className="px-4 py-8 text-center text-muted-foreground">No additional depositors yet.</td></tr>
            )}
            {rows.map((r: any) => (
              <tr key={r.id} className="border-t hover:bg-muted/30">
                <td className="px-4 py-3 font-medium">{r.name}</td>
                <td className="px-4 py-3 text-muted-foreground">{r.cnic || "—"}</td>
                <td className="px-4 py-3 text-muted-foreground">{r.mobile || "—"}</td>
                <td className="px-4 py-3 text-right">
                  {canManage && <Button size="sm" variant="ghost" onClick={() => { if (confirm("Delete depositor?")) del.mutate(r.id); }}>
                    Remove
                  </Button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function ChargesTab() {
  const { data: cats } = useQuery({
    queryKey: ["visa_categories", "count"],
    queryFn: async () => (await supabase.from("visa_categories").select("id").limit(1000)).data ?? [],
  });
  const count = useMemo(() => (cats ?? []).length, [cats]);
  return (
    <SettingsForm
      intro={`Default service charges applied to new demand files. ${count} visa categories can override these per record.`}
      fields={[
        { key: "charge_service", label: "Service charge (PKR)", type: "number" },
        { key: "charge_visa", label: "Visa stamping (PKR)", type: "number" },
        { key: "charge_medical", label: "Medical (PKR)", type: "number" },
        { key: "charge_protector", label: "Protector fee (PKR)", type: "number" },
        { key: "charge_ticket", label: "Air ticket (PKR)", type: "number" },
        { key: "charge_misc", label: "Miscellaneous (PKR)", type: "number" },
      ]}
    />
  );
}
