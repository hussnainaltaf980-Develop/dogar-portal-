import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, FileText, UserRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/PageHeader";
import { useRealtimeQuery } from "@/hooks/use-realtime-query";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_app/candidates/$id")({
  head: () => ({ meta: [{ title: "Candidate profile · Dogar OEP" }, { name: "description", content: "Candidate identity, passport, family and demand-file information." }, { property: "og:title", content: "Candidate profile · Dogar OEP" }, { property: "og:description", content: "Candidate identity, passport, family and demand-file information." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: CandidateDetail,
});

const show = (value: unknown) => value ? String(value) : "—";

function CandidateDetail() {
  const { id } = Route.useParams();
  useRealtimeQuery("candidates", [["candidate", id]]);
  const { data: candidate, isLoading } = useQuery({ queryKey: ["candidate", id], queryFn: async () => { const { data, error } = await supabase.from("candidates").select("*, demand_files(id,file_number,sponsor_name), visa_categories(name)").eq("id", id).maybeSingle(); if (error) throw error; return data as any; } });
  if (isLoading) return <div className="py-16 text-center text-sm text-muted-foreground">Loading candidate…</div>;
  if (!candidate) return <div className="py-16 text-center"><p>Candidate not found.</p><Button asChild variant="link"><Link to="/candidates">Back to candidates</Link></Button></div>;
  const groups = [
    ["Personal information", [["Full name", candidate.name], ["Arabic name", candidate.name_arabic], ["Father", candidate.father_name], ["Mother", candidate.mother_name], ["Gender", candidate.gender], ["Date of birth", candidate.date_of_birth], ["Place of birth", candidate.place_of_birth], ["Nationality", candidate.nationality], ["Religion", candidate.religion], ["Marital status", candidate.marital_status]]],
    ["Passport & identity", [["Passport no", candidate.passport_no], ["Issue date", candidate.passport_issue_date], ["Expiry date", candidate.passport_expiry_date], ["Issue place", candidate.passport_issue_place], ["CNIC", candidate.cnic], ["NICOP", candidate.nicop], ["Qualification", candidate.qualification]]],
    ["Contact & family", [["Phone", candidate.phone], ["Address", candidate.address], ["Tehsil", candidate.tehsil], ["District", candidate.district], ["Province", candidate.province], ["Next of kin", candidate.next_of_kin_name], ["Relationship", candidate.next_of_kin_relation], ["Next-of-kin phone", candidate.next_of_kin_phone]]],
  ] as const;
  return <><PageHeader title={candidate.name} subtitle={candidate.passport_no ? `Passport ${candidate.passport_no}` : "Candidate profile"} actions={<div className="flex gap-2"><Button asChild variant="outline" size="sm"><Link to="/candidates"><ArrowLeft className="h-4 w-4" /> All candidates</Link></Button><Button asChild size="sm"><Link to="/documents/preview" search={{ candidateId: id, template: undefined }}><FileText className="h-4 w-4" /> Documents</Link></Button></div>} /><div className="grid gap-6 lg:grid-cols-[240px_1fr]"><Card className="p-5 text-center">{candidate.photo_url ? <img src={candidate.photo_url} alt={`${candidate.name} portrait`} className="mx-auto aspect-[3/4] w-full max-w-44 rounded-md object-cover" /> : <div className="mx-auto grid aspect-[3/4] w-full max-w-44 place-items-center rounded-md bg-muted"><UserRound className="h-14 w-14 text-muted-foreground" /></div>}<h2 className="mt-4 font-bold">{candidate.name}</h2><Badge className="mt-2 capitalize">{candidate.status}</Badge>{candidate.demand_files && <Button asChild variant="link" className="mt-3 w-full"><Link to="/demand-files/$id" params={{ id: candidate.demand_files.id }}>File {candidate.demand_files.file_number}</Link></Button>}</Card><div className="space-y-6">{groups.map(([title, rows]) => <Card key={title} className="p-5"><h2 className="mb-4 font-bold">{title}</h2><dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">{rows.map(([label, value]) => <div key={label} className="border-b pb-3"><dt className="text-xs font-semibold uppercase text-muted-foreground">{label}</dt><dd className="mt-1 text-sm font-medium">{show(value)}</dd></div>)}</dl></Card>)}</div></div></>;
}