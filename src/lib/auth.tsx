import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session, User } from "@/integrations/supabase/shim";
import { supabase } from "@/integrations/supabase/client";
import { permissionsForRoles, type Permission } from "@/lib/permissions";

type Role = "admin" | "manager" | "staff";

interface AuthState {
  user: User | null;
  session: Session | null;
  loading: boolean;
  roles: Role[];
  isAdmin: boolean;
  can: (perm: Permission) => boolean;
  signOut: () => Promise<void>;
}

const AuthCtx = createContext<AuthState | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [roles, setRoles] = useState<Role[]>([]);

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s);
      if (s?.user) {
        // Defer role fetch to avoid blocking the auth callback
        setTimeout(() => fetchRoles(s.user.id), 0);
      } else {
        setRoles([]);
      }
    });
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      if (data.session?.user) fetchRoles(data.session.user.id);
      setLoading(false);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  async function fetchRoles(uid: string) {
    const { data } = await supabase.from("user_roles").select("role").eq("user_id", uid);
    setRoles((data ?? []).map((r: { role: string }) => r.role as Role));
  }

  const perms = permissionsForRoles(roles);
  const value: AuthState = {
    user: session?.user ?? null,
    session,
    loading,
    roles,
    isAdmin: roles.includes("admin"),
    can: (perm: Permission) => perms.has(perm),
    signOut: async () => {
      await supabase.auth.signOut();
    },
  };
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthCtx);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
