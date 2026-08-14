import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { User, Lock, Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/login")({
  head: () => ({ meta: [{ title: "Sign In · Dogar Trading Corporation" }] }),
  component: LoginPage,
});

/** Default email domain for the migrated staff accounts (admin@dogar.local …). */
const DEFAULT_DOMAIN = "dogar.local";

/** Turn a typed username into the email the backend expects. */
function toEmail(username: string): string {
  const u = username.trim();
  if (!u) return u;
  return u.includes("@") ? u.toLowerCase() : `${u.toLowerCase()}@${DEFAULT_DOMAIN}`;
}

function LoginPage() {
  const nav = useNavigate();
  const { session, loading } = useAuth();
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fieldErr, setFieldErr] = useState<{ username?: string; password?: string }>({});

  useEffect(() => {
    if (!loading && session) nav({ to: "/dashboard" });
  }, [session, loading, nav]);

  function validate(): boolean {
    const errs: typeof fieldErr = {};
    if (!username.trim()) errs.username = "Please enter your username.";
    if (password.length < 1) errs.password = "Please enter your password.";
    setFieldErr(errs);
    return Object.keys(errs).length === 0;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!validate()) return;
    setBusy(true);
    try {
      const email = toEmail(username);
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      toast.success("Signed in", { description: "Redirecting to your dashboard…" });
    } catch (err: any) {
      const msg = err?.message ?? "Authentication failed";
      const friendly = /invalid login|invalid credentials|not found|incorrect/i.test(msg)
        ? "Incorrect username or password. Please try again."
        : msg;
      toast.error("Sign in failed", { description: friendly });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-slate-100">
      <div className="relative z-10 flex min-h-screen flex-col">
        {/* Split area — 50/50 */}
        <div className="flex flex-1 flex-col lg:flex-row">
          {/* LEFT — real branded office photo (frosted glass wall + 3D logo) */}
          <div
            className="relative hidden min-h-[240px] flex-1 bg-cover bg-center lg:block"
            style={{ backgroundImage: "url(/brand/office-left.jpg)" }}
            aria-label="Dogar Trading Corporation"
          />

          {/* RIGHT — real blurred office background + white login card */}
          <div
            className="relative flex w-full items-center justify-center bg-cover bg-center p-6 lg:w-1/2"
            style={{ backgroundImage: "url(/brand/office-right.jpg)" }}
          >
            {/* soft wash so the card pops against the photo */}
            <div className="absolute inset-0 bg-white/30 backdrop-blur-[2px]" aria-hidden />
            <div className="relative w-full max-w-md rounded-2xl bg-white p-8 shadow-[0_30px_80px_-20px_rgba(15,40,90,0.35)] sm:p-10">
              <h1 className="text-2xl font-extrabold tracking-tight text-slate-800">Sign In</h1>
              <p className="mt-1 text-sm text-slate-500">
                Enter your credentials to access your account
              </p>

              <form onSubmit={submit} className="mt-7 space-y-5">
                {/* USERNAME */}
                <div className="space-y-1.5">
                  <Label htmlFor="username" className="text-sm font-semibold text-slate-700">
                    Username
                  </Label>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                    <Input
                      id="username"
                      autoComplete="username"
                      placeholder="Enter your username"
                      className="h-11 rounded-lg bg-slate-50 pl-10"
                      aria-invalid={!!fieldErr.username}
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                    />
                  </div>
                  {fieldErr.username && (
                    <p className="text-xs font-medium text-destructive">{fieldErr.username}</p>
                  )}
                </div>

                {/* PASSWORD */}
                <div className="space-y-1.5">
                  <Label htmlFor="password" className="text-sm font-semibold text-slate-700">
                    Password
                  </Label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                    <Input
                      id="password"
                      type={showPw ? "text" : "password"}
                      autoComplete="current-password"
                      placeholder="••••••••"
                      className="h-11 rounded-lg bg-slate-50 pl-10 pr-10"
                      aria-invalid={!!fieldErr.password}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPw((v) => !v)}
                      className="absolute right-3 top-3 text-slate-400 hover:text-slate-600"
                      aria-label={showPw ? "Hide password" : "Show password"}
                    >
                      {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {fieldErr.password && (
                    <p className="text-xs font-medium text-destructive">{fieldErr.password}</p>
                  )}
                </div>

                {/* remember + forgot */}
                <div className="flex items-center justify-between">
                  <label className="flex cursor-pointer select-none items-center gap-2 text-sm text-slate-600">
                    <input
                      type="checkbox"
                      checked={remember}
                      onChange={(e) => setRemember(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-primary accent-[var(--primary)]"
                    />
                    Remember me
                  </label>
                  <Link
                    to="/forgot-password"
                    className="text-sm font-semibold text-primary hover:underline"
                  >
                    Forgot password?
                  </Link>
                </div>

                {/* Sign In button */}
                <Button
                  type="submit"
                  className="h-11 w-full rounded-lg text-sm font-semibold shadow-md shadow-primary/25"
                  disabled={busy}
                >
                  {busy ? "Please wait…" : "Sign In"}
                </Button>
              </form>

              {/* Contact support */}
              <p className="mt-6 text-center text-sm text-slate-500">
                Need help?{" "}
                <a
                  href="mailto:support@dogartrading.com"
                  className="font-semibold text-primary hover:underline"
                >
                  Contact Support
                </a>
              </p>

              {/* footer links inside card */}
              <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4 text-[11px] text-slate-400">
                <a href="#" className="hover:text-slate-600 hover:underline">
                  Privacy Policy
                </a>
                <span>
                  Built by <span className="font-semibold text-slate-600">HussnainTechVertex</span>
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Full-width footer bar */}
        <footer className="relative z-10 bg-white py-3 text-center text-[12px] text-slate-500">
          © 2025 Dogar Trading Corporation · Powered by{" "}
          <span className="font-semibold text-slate-700">HussnainTechVertex Pvt Ltd.</span>
        </footer>
      </div>
    </div>
  );
}
