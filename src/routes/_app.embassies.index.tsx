import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Building2, Mail, MapPin, Phone } from "lucide-react";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/PageHeader";
import { supabase } from "@/integrations/supabase/client";

type EmbassyRow = { id: string; name: string; country: string | null; city: string | null; phone: string | null; email: string | null };

export const Route = createFileRoute("/_app/embassies/")({
  head: () => ({ meta: [{ title: "Embassies · Dogar OEP" }, { name: "description", content: "Embassy directory and contact details." }, { property: "og:title", content: "Embassies · Dogar OEP" }, { property: "og:description", content: "Embassy directory and contact details." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: EmbassiesPage,
});

function EmbassiesPage() {
  const { data = [], isLoading } = useQuery({ queryKey: ["embassies"], queryFn: async () => { const { data, error } = await supabase.from("embassies").select("*").order("name"); if (error) throw error; return (data ?? []) as EmbassyRow[]; } });
  return <><PageHeader title="Embassies" subtitle={`${data.length} embassy records`} /><div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : data.map((item) => <Card key={item.id} className="p-5"><div className="flex items-start gap-3"><div className="grid h-10 w-10 place-items-center rounded-lg bg-primary/10 text-primary"><Building2 className="h-5 w-5" /></div><div><h2 className="font-bold">{item.name}</h2><p className="text-sm text-muted-foreground">{item.country}</p></div></div><div className="mt-5 space-y-2 text-sm text-muted-foreground">{item.city && <p className="flex gap-2"><MapPin className="h-4 w-4 shrink-0" /> {item.city}</p>}{item.phone && <p className="flex gap-2"><Phone className="h-4 w-4 shrink-0" /> {item.phone}</p>}{item.email && <p className="flex gap-2"><Mail className="h-4 w-4 shrink-0" /> {item.email}</p>}</div></Card>)}</div></>;
}
