import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Bell, KeyRound, LogOut, Menu, Search, UserRound } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useTenant } from "@/lib/tenant";

const notificationReadKey = (tenantId: string) => `oep.${tenantId}.notifications.readAt`;

function fmtTime(value: unknown): string {
  if (!value) return "—";
  const date = new Date(String(value).includes("T") ? String(value) : `${String(value).replace(" ", "T")}Z`);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export function AppTopbar({ onMenu }: { onMenu?: () => void }) {
  const { user, roles, signOut } = useAuth();
  const tenant = useTenant();
  const qc = useQueryClient();
  const [profileOpen, setProfileOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const storageKey = notificationReadKey(tenant.id);
  const [readState, setReadState] = useState(() => ({ key: storageKey, value: localStorage.getItem(storageKey) ?? "" }));
  const readAt = readState.key === storageKey ? readState.value : (localStorage.getItem(storageKey) ?? "");
  const name = (user?.user_metadata?.full_name as string) || user?.email?.split("@")[0] || "User";
  const initial = name.slice(0, 1).toUpperCase();

  const { data: profile } = useQuery({
    enabled: !!user?.id,
    queryKey: ["topbar-profile", tenant.id, user?.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("id, full_name, email, avatar_url, created_at").eq("id", user!.id).maybeSingle();
      if (error) throw error;
      return data as any;
    },
  });

  const { data: notifications = [] } = useQuery({
    enabled: !!user?.id,
    queryKey: ["topbar-notifications", tenant.id, user?.id],
    refetchInterval: 30_000,
    queryFn: async () => {
      const cutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
      const { data: history, error } = await supabase.from("candidate_status_history").select("id, candidate_id, from_status, to_status, note, changed_by, created_at").gt("created_at", cutoff).order("created_at", { ascending: false }).limit(25);
      if (error) throw error;
      const candidateIds = [...new Set((history ?? []).map((row: any) => row.candidate_id))];
      if (!candidateIds.length) return [] as any[];
      const { data: candidates, error: candidateError } = await supabase.from("candidates").select("id, name, passport_no").in("id", candidateIds);
      if (candidateError) throw candidateError;
      const byId = new Map((candidates ?? []).map((candidate: any) => [candidate.id, candidate]));
      return (history ?? []).map((row: any) => ({ ...row, candidate: byId.get(row.candidate_id) ?? null }));
    },
  });

  const unreadCount = useMemo(() => notifications.filter((item: any) => !readAt || String(item.created_at) > readAt).length, [notifications, readAt]);
  useEffect(() => {
    const onStorage = () => setReadState({ key: storageKey, value: localStorage.getItem(storageKey) ?? "" });
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [storageKey]);
  const markAllRead = () => {
    const timestamp = new Date().toISOString();
    localStorage.setItem(storageKey, timestamp);
    setReadState({ key: storageKey, value: timestamp });
  };
  const displayName = profile?.full_name || name;

  return (
    <>
      <nav className="app-topbar no-print sticky top-0 z-10 flex h-16 items-center gap-3 border-b bg-card/80 px-4 backdrop-blur sm:px-6">
        <button type="button" aria-label="Open menu" onClick={onMenu} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border bg-background text-muted-foreground transition hover:text-foreground md:hidden"><Menu className="h-4 w-4" /></button>
        <div className="relative hidden max-w-md flex-1 md:block"><Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" /><Input className="h-9 rounded-lg border-transparent bg-muted pl-9 focus-visible:border-input focus-visible:bg-background" placeholder="Global search (candidate, passport, file…)" /></div>
        <div className="flex-1 md:hidden" />
        <DropdownMenu>
          <DropdownMenuTrigger asChild><button type="button" aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ""}`} className="relative grid h-9 w-9 shrink-0 place-items-center rounded-lg border bg-background text-muted-foreground transition hover:text-foreground"><Bell className="h-4 w-4" />{unreadCount > 0 && <span className="absolute -right-1 -top-1 grid min-h-4 min-w-4 place-items-center rounded-full bg-destructive px-1 text-[9px] font-bold text-destructive-foreground ring-2 ring-card">{unreadCount > 9 ? "9+" : unreadCount}</span>}</button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-96 max-w-[calc(100vw-2rem)]">
            <div className="flex items-center justify-between px-2 py-1.5"><DropdownMenuLabel className="p-0">Recent activity</DropdownMenuLabel><button type="button" className="text-[11px] font-medium text-primary hover:underline" onClick={markAllRead}>Mark all read</button></div>
            <DropdownMenuSeparator />
            {notifications.length === 0 ? <div className="px-3 py-6 text-center text-xs text-muted-foreground">No candidate status changes in the last 7 days.</div> : notifications.slice(0, 12).map((item: any) => <DropdownMenuItem key={item.id} className="items-start gap-3 py-3"><div className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"><UserRound className="h-3.5 w-3.5" /></div><div className="min-w-0 flex-1"><div className="truncate text-xs font-semibold">{item.candidate?.name ?? "Candidate"}</div><div className="mt-0.5 text-[11px] text-muted-foreground"><span className="capitalize">{String(item.from_status ?? "new").replace(/_/g, " ")}</span> <span aria-hidden>→</span> <span className="font-medium text-foreground capitalize">{String(item.to_status ?? "updated").replace(/_/g, " ")}</span></div><div className="mt-1 text-[10px] text-muted-foreground">{fmtTime(item.created_at)}</div></div>{(!readAt || String(item.created_at) > readAt) && <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />}</DropdownMenuItem>)}
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><button type="button" className="flex items-center gap-3 rounded-lg border bg-background px-2.5 py-1.5 text-left transition hover:bg-muted"><div className="grid h-8 w-8 place-items-center overflow-hidden rounded-md bg-primary text-sm font-semibold text-primary-foreground">{profile?.avatar_url ? <img src={profile.avatar_url} alt="" className="h-full w-full object-cover" /> : initial}</div><div className="hidden leading-tight sm:block"><div className="max-w-36 truncate text-sm font-semibold text-foreground">{displayName}</div><div className="text-[11px] capitalize text-muted-foreground">{roles[0] ?? "user"}</div></div></button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56"><DropdownMenuLabel><div className="truncate">{displayName}</div><div className="mt-0.5 truncate text-xs font-normal text-muted-foreground">{user?.email}</div></DropdownMenuLabel><DropdownMenuSeparator /><DropdownMenuItem onSelect={() => setProfileOpen(true)}><UserRound className="h-4 w-4" /> My Profile</DropdownMenuItem><DropdownMenuItem onSelect={() => setPasswordOpen(true)}><KeyRound className="h-4 w-4" /> Change Password</DropdownMenuItem><DropdownMenuSeparator /><DropdownMenuItem onSelect={() => { void signOut(); toast.success("Signed out"); }} className="text-destructive focus:text-destructive"><LogOut className="h-4 w-4" /> Sign Out</DropdownMenuItem></DropdownMenuContent>
        </DropdownMenu>
      </nav>
      <ProfileDialog open={profileOpen} onOpenChange={setProfileOpen} profile={profile} userId={user?.id} onSaved={() => qc.invalidateQueries({ queryKey: ["topbar-profile", user?.id] })} />
      <PasswordDialog open={passwordOpen} onOpenChange={setPasswordOpen} onSignedOut={signOut} />
    </>
  );
}

function ProfileDialog({ open, onOpenChange, profile, userId, onSaved }: { open: boolean; onOpenChange: (open: boolean) => void; profile: any; userId?: string; onSaved: () => void }) {
  const [fullName, setFullName] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [initializedId, setInitializedId] = useState<string | undefined>();
  useEffect(() => { if (open && profile && initializedId !== userId) { setFullName(profile.full_name ?? ""); setAvatarUrl(profile.avatar_url ?? ""); setInitializedId(userId); } if (!open) setInitializedId(undefined); }, [avatarUrl, fullName, initializedId, open, profile, userId]);
  const save = useMutation({ mutationFn: async () => { const { error } = await supabase.rpc("profile_update", { full_name: fullName.trim(), avatar_url: avatarUrl.trim() || null }); if (error) throw new Error(error.message); }, onSuccess: () => { toast.success("Profile updated"); onSaved(); onOpenChange(false); }, onError: (error: any) => toast.error(error?.message ?? "Could not update profile") });
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent><DialogHeader><DialogTitle>My profile</DialogTitle><DialogDescription>Update the name and avatar displayed across the portal.</DialogDescription></DialogHeader><div className="space-y-4 py-2"><div className="space-y-1.5"><Label>Full name</Label><Input value={fullName} onChange={(e) => setFullName(e.target.value)} /></div><div className="space-y-1.5"><Label>Email</Label><Input value={profile?.email ?? ""} disabled /></div><div className="space-y-1.5"><Label>Avatar URL</Label><Input value={avatarUrl} onChange={(e) => setAvatarUrl(e.target.value)} placeholder="https://…" /></div></div><DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button><Button onClick={() => save.mutate()} disabled={save.isPending || !userId}>{save.isPending ? "Saving…" : "Save profile"}</Button></DialogFooter></DialogContent></Dialog>;
}

function PasswordDialog({ open, onOpenChange, onSignedOut }: { open: boolean; onOpenChange: (open: boolean) => void; onSignedOut: () => Promise<void> }) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const change = useMutation({ mutationFn: async () => { if (newPassword !== confirmPassword) throw new Error("New passwords do not match"); const { error } = await supabase.rpc("password_change", { current_password: currentPassword, new_password: newPassword }); if (error) throw new Error(error.message); }, onSuccess: async () => { toast.success("Password changed. Please sign in again."); onOpenChange(false); setCurrentPassword(""); setNewPassword(""); setConfirmPassword(""); await onSignedOut(); }, onError: (error: any) => toast.error(error?.message ?? "Could not change password") });
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent><DialogHeader><DialogTitle>Change password</DialogTitle><DialogDescription>Use at least eight characters with at least one letter and one number.</DialogDescription></DialogHeader><div className="space-y-4 py-2"><div className="space-y-1.5"><Label>Current password</Label><Input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} /></div><div className="space-y-1.5"><Label>New password</Label><Input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} /></div><div className="space-y-1.5"><Label>Confirm new password</Label><Input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} /></div></div><DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button><Button onClick={() => change.mutate()} disabled={change.isPending || !currentPassword || !newPassword || !confirmPassword}>{change.isPending ? "Changing…" : "Change password"}</Button></DialogFooter></DialogContent></Dialog>;
}
