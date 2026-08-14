import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { KeyRound } from "lucide-react";
import { toast } from "sonner";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/reset-password")({
  head: () => ({ meta: [
    { title: "Set new password · Dogar OEP" },
    { name: "description", content: "Choose a new password for your Dogar OEP portal account." },
    { property: "og:title", content: "Set new password · Dogar OEP" },
    { property: "og:description", content: "Choose a new password for your Dogar OEP portal account." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const nav = useNavigate();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [recoveryReady, setRecoveryReady] = useState(false);

  useEffect(() => {
    if (window.location.hash.includes("type=recovery")) setRecoveryReady(true);
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") setRecoveryReady(true);
    });
    supabase.auth.getSession().then(({ data: sessionData }) => {
      if (sessionData.session) setRecoveryReady(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (password.length < 8) return toast.error("Use at least 8 characters.");
    if (password !== confirm) return toast.error("Passwords do not match.");
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) return toast.error("Password could not be changed", { description: error.message });
    toast.success("Password updated. You can now continue to the portal.");
    nav({ to: "/dashboard" });
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-grid bg-secondary/40 p-6">
      <section className="w-full max-w-md rounded-xl border bg-card p-8 card-elevated">
        <Logo />
        <div className="mt-8 inline-flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-primary-foreground"><KeyRound className="h-5 w-5" /></div>
        <h1 className="mt-4 text-2xl font-bold">Set a new password</h1>
        {!recoveryReady ? <p className="mt-4 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">Open this page from the newest password reset email. The recovery link may have expired.</p> : (
          <form onSubmit={submit} className="mt-6 space-y-4">
            <div className="space-y-1.5"><Label htmlFor="password">New password</Label><Input id="password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="confirm">Confirm password</Label><Input id="confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} /></div>
            <Button type="submit" className="w-full" disabled={busy}>{busy ? "Updating…" : "Update password"}</Button>
          </form>
        )}
      </section>
    </main>
  );
}