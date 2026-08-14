import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowLeft, Mail } from "lucide-react";
import { toast } from "sonner";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/forgot-password")({
  head: () => ({ meta: [
    { title: "Recover access · Dogar OEP" },
    { name: "description", content: "Request a secure password reset link for the Dogar OEP portal." },
    { property: "og:title", content: "Recover access · Dogar OEP" },
    { property: "og:description", content: "Request a secure password reset link for the Dogar OEP portal." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: ForgotPasswordPage,
});

function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email)) return toast.error("Enter a valid email address.");
    setBusy(true);
    const resetResult = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    const error = resetResult.error as { message?: string } | null;
    setBusy(false);
    if (error) return toast.error("Reset link could not be sent", { description: error.message });
    setSent(true);
    toast.success("Password reset link sent");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-grid bg-secondary/40 p-6">
      <section className="w-full max-w-md rounded-xl border bg-card p-8 card-elevated">
        <Logo />
        <div className="mt-8 inline-flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-primary-foreground"><Mail className="h-5 w-5" /></div>
        <h1 className="mt-4 text-2xl font-bold">Recover your account</h1>
        <p className="mt-2 text-sm text-muted-foreground">Enter your account email and we’ll send a secure reset link.</p>
        {sent ? (
          <div className="mt-6 rounded-lg border bg-muted/40 p-4 text-sm">
            Check <strong>{email}</strong> for the reset link. You can close this page after opening it.
          </div>
        ) : (
          <form onSubmit={submit} className="mt-6 space-y-4">
            <div className="space-y-1.5"><Label htmlFor="email">Email address</Label><Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
            <Button type="submit" className="w-full" disabled={busy}>{busy ? "Sending…" : "Send reset link"}</Button>
          </form>
        )}
        <Button asChild variant="ghost" className="mt-4 w-full"><Link to="/login"><ArrowLeft className="h-4 w-4" /> Back to sign in</Link></Button>
      </section>
    </main>
  );
}