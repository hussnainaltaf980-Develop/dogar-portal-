import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Loader2, Plus, KeyRound, ShieldCheck, Copy } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";

export const Route = createFileRoute("/_app/users/")({
  head: () => ({ meta: [{ title: "Users · Dogar OEP" }] }),
  validateSearch: (s: Record<string, unknown>) => ({
    tab: (s.tab as string | undefined) ?? undefined,
  }),
  component: UsersPage,
});

const ROLES = ["admin", "manager", "staff"] as const;
type Role = (typeof ROLES)[number];

interface UserRow {
  id: string;
  full_name: string | null;
  email: string;
  avatar_url: string | null;
  created_at: string | null;
  is_active: number;
  must_change_password: number;
  roles: string[];
  last_login: string | null;
}

function fmt(ts: string | null | undefined) {
  if (!ts) return "—";
  const d = new Date(ts.includes("T") ? ts : ts.replace(" ", "T") + "Z");
  if (isNaN(d.getTime())) return ts;
  return d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function roleBadgeVariant(role: string): "default" | "secondary" | "outline" {
  if (role === "admin") return "default";
  if (role === "manager") return "secondary";
  return "outline";
}

function UsersPage() {
  const search = Route.useSearch();
  const nav = Route.useNavigate();
  const tab = search.tab ?? "manage";

  return (
    <>
      <PageHeader
        title="Users"
        subtitle="Portal staff, access control, and audit of sign-ins"
      />
      <Tabs
        value={tab}
        onValueChange={(v) => nav({ search: { tab: v === "manage" ? undefined : v } })}
      >
        <TabsList>
          <TabsTrigger value="manage">Manage Users</TabsTrigger>
          <TabsTrigger value="history">Login History</TabsTrigger>
          <TabsTrigger value="roles">Roles</TabsTrigger>
        </TabsList>

        <TabsContent value="manage" className="mt-4">
          <ManageUsers />
        </TabsContent>
        <TabsContent value="history" className="mt-4">
          <LoginHistory />
        </TabsContent>
        <TabsContent value="roles" className="mt-4">
          <RolesCatalogue />
        </TabsContent>
      </Tabs>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Manage Users                                                        */
/* ------------------------------------------------------------------ */
function ManageUsers() {
  const { can, user: me } = useAuth();
  const qc = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [rolesFor, setRolesFor] = useState<UserRow | null>(null);
  const [resetInfo, setResetInfo] = useState<{ user: UserRow; token: string } | null>(null);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["users-list"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("users_list");
      if (error) throw new Error(error.message || "Failed to load users");
      return (data?.users ?? []) as UserRow[];
    },
  });

  const toggleActive = useMutation({
    mutationFn: async (row: UserRow) => {
      const { error } = await supabase.rpc("user_update", {
        id: row.id,
        is_active: !(row.is_active),
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["users-list"] });
      toast.success("User updated");
    },
    onError: (e: any) => toast.error(e.message || "Update failed"),
  });

  const resetPw = useMutation({
    mutationFn: async (row: UserRow) => {
      const { data, error } = await supabase.rpc("user_reset_password", { id: row.id });
      if (error) throw new Error(error.message);
      return { row, token: data?.reset_token as string };
    },
    onSuccess: ({ row, token }) => setResetInfo({ user: row, token }),
    onError: (e: any) => toast.error(e.message || "Reset failed"),
  });

  const canCreate = can("users.create");
  const canUpdate = can("users.update");
  const canRoles = can("users.roles");

  const rows = data ?? [];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          {rows.length} {rows.length === 1 ? "user" : "users"}
        </p>
        {canCreate && (
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" /> Add User
          </Button>
        )}
      </div>

      <Card className="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Roles</th>
                <th className="px-4 py-3">Last Login</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {isLoading && (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                  <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                </td></tr>
              )}
              {isError && (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-destructive">
                  {(error as Error)?.message || "Failed to load users."}
                </td></tr>
              )}
              {!isLoading && !isError && rows.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">No users.</td></tr>
              )}
              {rows.map((r) => (
                <tr key={r.id} className="border-t hover:bg-muted/30">
                  <td className="px-4 py-3 font-medium">
                    {r.full_name || "—"}
                    {r.id === me?.id && <span className="ml-2 text-xs text-muted-foreground">(you)</span>}
                    {r.must_change_password ? (
                      <Badge variant="outline" className="ml-2 text-[10px]">must reset</Badge>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{r.email}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      {r.roles.length === 0 && <span className="text-xs text-muted-foreground">none</span>}
                      {r.roles.map((role) => (
                        <Badge key={role} variant={roleBadgeVariant(role)} className="capitalize">{role}</Badge>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{fmt(r.last_login)}</td>
                  <td className="px-4 py-3">
                    {r.is_active ? (
                      <Badge variant="secondary" className="bg-emerald-100 text-emerald-700">Active</Badge>
                    ) : (
                      <Badge variant="outline" className="text-muted-foreground">Inactive</Badge>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-3">
                      {canUpdate && (
                        <div className="flex items-center gap-1.5" title="Active / inactive">
                          <Switch
                            checked={!!r.is_active}
                            disabled={r.id === me?.id || toggleActive.isPending}
                            onCheckedChange={() => toggleActive.mutate(r)}
                          />
                        </div>
                      )}
                      {canRoles && (
                        <Button variant="ghost" size="sm" onClick={() => setRolesFor(r)} title="Assign roles">
                          <ShieldCheck className="h-4 w-4" />
                        </Button>
                      )}
                      {canUpdate && (
                        <Button
                          variant="ghost" size="sm"
                          disabled={resetPw.isPending}
                          onClick={() => resetPw.mutate(r)}
                          title="Issue password reset token"
                        >
                          <KeyRound className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <CreateUserDialog open={createOpen} onOpenChange={setCreateOpen} />
      <RolesDialog key={rolesFor?.id ?? "closed"} row={rolesFor} onClose={() => setRolesFor(null)} meId={me?.id} />
      <ResetTokenDialog info={resetInfo} onClose={() => setResetInfo(null)} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Create user                                                         */
/* ------------------------------------------------------------------ */
function CreateUserDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState({ full_name: "", email: "", role: "staff" as Role, password: "" });
  const [temp, setTemp] = useState<string | null>(null);

  const reset = () => { setForm({ full_name: "", email: "", role: "staff", password: "" }); setTemp(null); };

  const create = useMutation({
    mutationFn: async () => {
      const payload: any = { full_name: form.full_name, email: form.email, role: form.role };
      if (form.password.trim()) payload.password = form.password.trim();
      const { data, error } = await supabase.rpc("user_create", payload);
      if (error) throw new Error(error.message);
      return data as { id: string; temp_password?: string };
    },
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["users-list"] });
      if (data?.temp_password) {
        setTemp(data.temp_password);
        toast.success("User created — share the temporary password below");
      } else {
        toast.success("User created");
        onOpenChange(false);
        reset();
      }
    },
    onError: (e: any) => toast.error(e.message || "Create failed"),
  });

  return (
    <Dialog open={open} onOpenChange={(v) => { onOpenChange(v); if (!v) reset(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add user</DialogTitle>
          <DialogDescription>
            Create a portal account. Leave the password blank to auto-generate a one-time
            password the user must change at first login.
          </DialogDescription>
        </DialogHeader>

        {temp ? (
          <div className="space-y-2 rounded-md border bg-muted/40 p-3 text-sm">
            <p className="font-medium">Temporary password</p>
            <div className="flex items-center gap-2">
              <code className="rounded bg-background px-2 py-1 font-mono">{temp}</code>
              <Button size="sm" variant="outline" onClick={() => { navigator.clipboard?.writeText(temp); toast.success("Copied"); }}>
                <Copy className="h-3.5 w-3.5" /> Copy
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Hand this to the user securely. It will not be shown again.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Full name</Label>
              <Input value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} placeholder="e.g. Ali Raza" />
            </div>
            <div className="space-y-1.5">
              <Label>Email</Label>
              <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="name@dogar.local" />
            </div>
            <div className="space-y-1.5">
              <Label>Role</Label>
              <Select value={form.role} onValueChange={(v) => setForm({ ...form, role: v as Role })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {ROLES.map((r) => <SelectItem key={r} value={r} className="capitalize">{r}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Password <span className="text-muted-foreground">(optional)</span></Label>
              <Input type="text" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Auto-generate if blank" />
              <p className="text-xs text-muted-foreground">Min 8 chars with upper, lower & digit if set manually.</p>
            </div>
          </div>
        )}

        <DialogFooter>
          {temp ? (
            <Button onClick={() => { onOpenChange(false); reset(); }}>Done</Button>
          ) : (
            <>
              <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button
                disabled={create.isPending || !form.email.trim()}
                onClick={() => create.mutate()}
              >
                {create.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Create
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Assign roles                                                        */
/* ------------------------------------------------------------------ */
function RolesDialog({ row, onClose, meId }: { row: UserRow | null; onClose: () => void; meId?: string }) {
  const qc = useQueryClient();
  const [sel, setSel] = useState<Set<Role>>(() => new Set((row?.roles as Role[] | undefined) ?? []));

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("user_set_roles", { id: row!.id, roles: [...sel] });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["users-list"] });
      toast.success("Roles updated");
      onClose();
    },
    onError: (e: any) => toast.error(e.message || "Failed to update roles"),
  });

  const toggle = (r: Role) => {
    const next = new Set(sel);
    if (next.has(r)) next.delete(r);
    else next.add(r);
    setSel(next);
  };

  return (
    <Dialog open={!!row} onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Assign roles</DialogTitle>
          <DialogDescription>{row?.full_name || row?.email}</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          {ROLES.map((r) => (
            <label key={r} className="flex items-center justify-between rounded-md border p-3">
              <div>
                <p className="font-medium capitalize">{r}</p>
                <p className="text-xs text-muted-foreground">
                  {r === "admin" ? "Full access to every module." :
                   r === "manager" ? "Manage clients, demands, candidates & documents." :
                   "Front-desk candidate processing."}
                </p>
              </div>
              <Switch checked={sel.has(r)} onCheckedChange={() => toggle(r)} />
            </label>
          ))}
          {row?.id === meId && (
            <p className="text-xs text-amber-600">
              You cannot remove your own admin role.
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={save.isPending} onClick={() => save.mutate()}>
            {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Reset-token result                                                  */
/* ------------------------------------------------------------------ */
function ResetTokenDialog({ info, onClose }: { info: { user: UserRow; token: string } | null; onClose: () => void }) {
  return (
    <Dialog open={!!info} onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Password reset token</DialogTitle>
          <DialogDescription>
            One-time token for {info?.user.email}. It expires shortly — hand it over securely.
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-2 rounded-md border bg-muted/40 p-3">
          <code className="flex-1 break-all rounded bg-background px-2 py-1 font-mono text-xs">{info?.token}</code>
          <Button size="sm" variant="outline" onClick={() => { navigator.clipboard?.writeText(info!.token); toast.success("Copied"); }}>
            <Copy className="h-3.5 w-3.5" /> Copy
          </Button>
        </div>
        <DialogFooter>
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Login History                                                       */
/* ------------------------------------------------------------------ */
function LoginHistory() {
  const { can } = useAuth();
  const [q, setQ] = useState("");
  const [outcome, setOutcome] = useState<"all" | "success" | "failed">("all");

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["login-history"],
    enabled: can("audit.read"),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("login_history")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw new Error(error.message);
      return (data ?? []) as any[];
    },
  });

  if (!can("audit.read")) {
    return <Card className="p-8 text-center text-muted-foreground">You do not have permission to view login history.</Card>;
  }

  const rows = (data ?? []).filter((r) => {
    if (outcome === "success" && !r.success) return false;
    if (outcome === "failed" && r.success) return false;
    if (q && !String(r.email ?? "").toLowerCase().includes(q.toLowerCase())) return false;
    return true;
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          className="max-w-xs"
          placeholder="Filter by email…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <Select value={outcome} onValueChange={(v) => setOutcome(v as any)}>
          <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All outcomes</SelectItem>
            <SelectItem value="success">Success only</SelectItem>
            <SelectItem value="failed">Failed only</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <Card className="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Time</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Outcome</th>
                <th className="px-4 py-3">IP</th>
                <th className="px-4 py-3">User Agent</th>
              </tr>
            </thead>
            <tbody>
              {isLoading && (
                <tr><td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">
                  <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                </td></tr>
              )}
              {isError && (
                <tr><td colSpan={5} className="px-4 py-10 text-center text-destructive">
                  {(error as Error)?.message || "Failed to load login history."}
                </td></tr>
              )}
              {!isLoading && !isError && rows.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">No sign-in records.</td></tr>
              )}
              {rows.map((r) => (
                <tr key={r.id} className="border-t hover:bg-muted/30">
                  <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">{fmt(r.created_at)}</td>
                  <td className="px-4 py-3">{r.email || "—"}</td>
                  <td className="px-4 py-3">
                    {r.success ? (
                      <Badge variant="secondary" className="bg-emerald-100 text-emerald-700">Success</Badge>
                    ) : (
                      <Badge variant="secondary" className="bg-red-100 text-red-700">Failed</Badge>
                    )}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{r.ip || "—"}</td>
                  <td className="px-4 py-3 max-w-xs truncate text-xs text-muted-foreground" title={r.user_agent || ""}>
                    {r.user_agent || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Roles / permission catalogue                                        */
/* ------------------------------------------------------------------ */
function RolesCatalogue() {
  const { data, isLoading, isError } = useQuery({
    queryKey: ["permission-catalogue"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("permission_catalogue");
      if (error) throw new Error(error.message);
      return (data?.roles ?? {}) as Record<string, string[]>;
    },
  });

  const catalogue = useMemo(() => data ?? {}, [data]);
  const allPerms = useMemo(() => {
    const s = new Set<string>();
    for (const list of Object.values(catalogue)) for (const p of list) s.add(p);
    return [...s].sort();
  }, [catalogue]);
  const roleNames = Object.keys(catalogue);

  if (isLoading) return <Card className="p-10 text-center"><Loader2 className="mx-auto h-5 w-5 animate-spin" /></Card>;
  if (isError) return <Card className="p-8 text-center text-destructive">Failed to load permission catalogue.</Card>;

  return (
    <Card className="p-0">
      <div className="border-b p-4">
        <h3 className="font-semibold">Role permission matrix</h3>
        <p className="text-sm text-muted-foreground">
          Server-enforced permissions per role (from <code>server/policy.ts</code>). Read-only reference.
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Permission</th>
              {roleNames.map((r) => <th key={r} className="px-4 py-3 text-center capitalize">{r}</th>)}
            </tr>
          </thead>
          <tbody>
            {allPerms.map((perm) => (
              <tr key={perm} className="border-t hover:bg-muted/30">
                <td className="px-4 py-2 font-mono text-xs">{perm}</td>
                {roleNames.map((r) => (
                  <td key={r} className="px-4 py-2 text-center">
                    {catalogue[r]?.includes(perm) ? (
                      <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" title="granted" />
                    ) : (
                      <span className="inline-block h-2 w-2 rounded-full bg-muted-foreground/25" title="denied" />
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
