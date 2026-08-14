import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Hospital, MapPin, Phone } from "lucide-react";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/PageHeader";
import { supabase } from "@/integrations/supabase/client";

type MedicalCenterRow = { id: string; name: string; code: string | null; city: string | null; phone: string | null; address: string | null };

export const Route = createFileRoute("/_app/medical-centers/")({
  head: () => ({ meta: [{ title: "Medical Centers · Dogar OEP" }, { name: "description", content: "Approved medical center directory and contact details." }, { property: "og:title", content: "Medical Centers · Dogar OEP" }, { property: "og:description", content: "Approved medical center directory and contact details." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: MedicalCentersPage,
});

function MedicalCentersPage() {
  const { data = [], isLoading } = useQuery({ queryKey: ["medical-centers"], queryFn: async () => { const { data, error } = await supabase.from("medical_centers").select("*").order("name"); if (error) throw error; return (data ?? []) as MedicalCenterRow[]; } });
  return <><PageHeader title="Medical Centers" subtitle={`${data.length} approved center records`} /><Card className="p-0"><div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-muted/50 text-left text-xs uppercase text-muted-foreground"><tr><th className="px-4 py-3">Center</th><th className="px-4 py-3">Code</th><th className="px-4 py-3">City</th><th className="px-4 py-3">Contact</th><th className="px-4 py-3">Address</th></tr></thead><tbody>{isLoading ? <tr><td colSpan={5} className="p-10 text-center text-muted-foreground">Loading…</td></tr> : data.map((item) => <tr key={item.id} className="border-t"><td className="px-4 py-3"><span className="flex items-center gap-2 font-bold"><Hospital className="h-4 w-4 text-primary" />{item.name}</span></td><td className="px-4 py-3 font-mono text-xs">{item.code ?? "—"}</td><td className="px-4 py-3"><span className="flex gap-2"><MapPin className="h-4 w-4 text-muted-foreground" />{item.city ?? "—"}</span></td><td className="px-4 py-3"><span className="flex gap-2"><Phone className="h-4 w-4 text-muted-foreground" />{item.phone ?? "—"}</span></td><td className="px-4 py-3 text-muted-foreground">{item.address ?? "—"}</td></tr>)}</tbody></table></div></Card></>;
}
