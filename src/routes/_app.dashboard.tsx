import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Link } from "@tanstack/react-router";
import { Building2, FolderOpen, Users, Briefcase, Plus, UserPlus, FilePlus2 } from "lucide-react";
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid,
  PieChart, Pie, Cell, Legend,
} from "recharts";

export const Route = createFileRoute("/_app/dashboard")({
  head: () => ({ meta: [{ title: "Dashboard · Dogar OEP" }] }),
  component: Dashboard,
});

function Dashboard() {
  const { user, can } = useAuth();
  const canAddUser = can("users.create");
  const canAddClient = can("clients.create");
  const canAddDemand = can("demand.create");
  const canAssignCandidate = can("candidates.assign");
  const canOpenSettings = can("settings.read");
  const greeting = (() => {
    const h = new Date().getHours();
    if (h < 12) return "Good Morning";
    if (h < 17) return "Good Afternoon";
    return "Good Evening";
  })();
  const name = (user?.user_metadata?.full_name as string) || user?.email?.split("@")[0] || "there";

  const { data: analytics, isLoading, isError } = useQuery({
    queryKey: ["dashboard-analytics"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("dashboard");
      if (error) throw new Error(error.message);
      return data as {
        counts: { users: number; clients: number; files: number; trades: number; candidates: number };
        monthly: { month: string; files: number; candidates: number }[];
        topCategories: { name: string; value: number }[];
        statusBreakdown: { name: string; value: number }[];
        year: number;
      };
    },
  });

  const counts = analytics?.counts;
  const tiles = [
    { label: "Clients", value: counts?.clients ?? 0, icon: Building2 },
    { label: "Demand Files", value: counts?.files ?? 0, icon: FolderOpen },
    { label: "Candidates", value: counts?.candidates ?? 0, icon: Users },
    { label: "Total Trades", value: counts?.trades ?? 0, icon: Briefcase },
  ];

  const chartData = analytics?.monthly ?? [];
  const STATUS_COLORS = [
    "var(--color-chart-1)", "var(--color-chart-2)", "var(--color-chart-3)",
    "var(--color-chart-4)", "var(--color-chart-5)", "var(--color-primary)",
  ];
  const statusData = (analytics?.statusBreakdown ?? []).map((s, i) => ({
    ...s, color: STATUS_COLORS[i % STATUS_COLORS.length],
  }));
  const topCategories = analytics?.topCategories ?? [];
  const topMax = Math.max(1, ...topCategories.map((t) => t.value));

  return (
    <div>
      <div className="mb-6 overflow-hidden rounded-2xl border bg-grid bg-card p-6 card-elevated">
        <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-primary">Dashboard</div>
        <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">{greeting}, {name}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Here's an overview of Dogar Overseas Employment Promoters.
        </p>
      </div>

      <h2 className="mb-3 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Quick Actions</h2>
      <div className="mb-8 flex flex-wrap gap-2">
        {canAddUser && <Button asChild><Link to="/users" search={{ tab: undefined }}><UserPlus /> Add User</Link></Button>}
        {canAddClient && <Button asChild variant="outline"><Link to="/clients"><Plus /> Add Client</Link></Button>}
        {canAddDemand && <Button asChild variant="outline"><Link to="/demand-files"><FilePlus2 /> New Demand File</Link></Button>}
        {canAssignCandidate && <Button asChild variant="outline"><Link to="/candidates">Quick Assign Visa</Link></Button>}
        {canOpenSettings && <Button asChild variant="outline"><Link to="/settings" search={{ tab: undefined }}>Settings</Link></Button>}
      </div>


      {isError && (
        <Card className="mb-6 border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive">
          Failed to load dashboard analytics. Please refresh.
        </Card>
      )}

      <div className="mb-6 grid gap-4 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-1">
          <div className="mb-1 text-sm font-semibold">Recruitment overview</div>
          <div className="mb-3 text-xs text-muted-foreground">
            New demand files and candidates created — {analytics?.year ?? new Date().getFullYear()}
          </div>
          <div className="h-56">
            {isLoading ? (
              <div className="flex h-full items-center justify-center text-sm text-muted-foreground">Loading…</div>
            ) : (
            <ResponsiveContainer>
              <AreaChart data={chartData}>
                <defs>
                  <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--color-chart-1)" stopOpacity={0.4} />
                    <stop offset="100%" stopColor="var(--color-chart-1)" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="g2" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--color-chart-3)" stopOpacity={0.4} />
                    <stop offset="100%" stopColor="var(--color-chart-3)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="var(--color-border)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="month" stroke="var(--color-muted-foreground)" fontSize={11} />
                <YAxis stroke="var(--color-muted-foreground)" fontSize={11} />
                <Tooltip />
                <Area type="monotone" dataKey="files" stroke="var(--color-chart-1)" fill="url(#g1)" />
                <Area type="monotone" dataKey="candidates" stroke="var(--color-chart-3)" fill="url(#g2)" />
              </AreaChart>
            </ResponsiveContainer>
            )}
          </div>
        </Card>

        <Card className="p-5">
          <div className="mb-1 text-sm font-semibold">Top job categories</div>
          <div className="mb-3 text-xs text-muted-foreground">By assigned candidates</div>
          <div className="space-y-3">
            {isLoading ? (
              <div className="text-sm text-muted-foreground">Loading…</div>
            ) : topCategories.length === 0 ? (
              <div className="text-sm text-muted-foreground">No assignments yet.</div>
            ) : topCategories.map((t, i) => (
              <div key={t.name}>
                <div className="mb-1 flex items-center justify-between text-sm">
                  <span className="truncate pr-2">{i + 1}. {t.name}</span>
                  <span className="font-medium">{t.value}</span>
                </div>
                <div className="h-1.5 rounded-full bg-muted">
                  <div className="h-full rounded-full bg-primary" style={{ width: `${Math.round((t.value / topMax) * 100)}%` }} />
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-5">
          <div className="mb-1 text-sm font-semibold">Status breakdown</div>
          <div className="mb-3 text-xs text-muted-foreground">Candidates by workflow status</div>
          <div className="h-44">
            {isLoading ? (
              <div className="flex h-full items-center justify-center text-sm text-muted-foreground">Loading…</div>
            ) : statusData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-muted-foreground">No candidates yet.</div>
            ) : (
            <ResponsiveContainer>
              <PieChart>
                <Pie data={statusData} dataKey="value" nameKey="name" innerRadius={40} outerRadius={70}>
                  {statusData.map((s, i) => <Cell key={i} fill={s.color} />)}
                </Pie>
                <Tooltip />
                <Legend verticalAlign="bottom" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
              </PieChart>
            </ResponsiveContainer>
            )}
          </div>
        </Card>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {tiles.map((t) => {
          const Icon = t.icon;
          return (
            <Card key={t.label} className="p-5 transition hover:shadow-md card-elevated">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{t.label}</div>
                  <div className="mt-2 text-3xl font-bold tracking-tight">{t.value}</div>
                </div>
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary ring-1 ring-primary/15">
                  <Icon className="h-5 w-5" />
                </div>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
