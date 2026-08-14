import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DocumentOverlay } from "@/components/DocumentOverlay";
import { DOC_TEMPLATES, getTemplate, type DocTemplate } from "@/lib/documentTemplates";
import { loadTemplate, logPrint } from "@/lib/templateStore";
import { supabase } from "@/integrations/supabase/client";
import { ArrowLeft, Loader2, Printer, SlidersHorizontal } from "lucide-react";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";

export const Route = createFileRoute("/_app/documents/preview")({
  head: () => ({
    meta: [
      { title: "Document preview · Dogar OEP" },
      {
        name: "description",
        content: "Preview government forms with candidate data mapped onto the coordinate overlay engine.",
      },
    ],
  }),
  validateSearch: (s: Record<string, unknown>) => ({
    candidateId: (s.candidateId as string | undefined) ?? undefined,
    template: (s.template as string | undefined) ?? undefined,
  }),
  component: DocumentPreview,
});

function DocumentPreview() {
  const search = Route.useSearch();
  const nav = Route.useNavigate();
  const { can } = useAuth();
  const canDesign = can("documents.design");
  const canPrint = can("documents.print");
  const [guides, setGuides] = useState(true);
  // Start from the built-in defaults, then swap in saved editor coordinates.
  const [template, setTemplate] = useState<DocTemplate>(() => getTemplate(search.template));
  useEffect(() => {
    let alive = true;
    loadTemplate(search.template).then((t) => {
      if (alive) setTemplate(t);
    });
    return () => {
      alive = false;
    };
  }, [search.template]);

  const { data, isLoading } = useQuery({
    queryKey: ["candidate-doc", search.candidateId],
    enabled: !!search.candidateId,
    queryFn: async () => {
      const { data: c, error } = await supabase
        .from("candidates")
        .select("*")
        .eq("id", search.candidateId!)
        .maybeSingle();
      if (error) throw error;

      // Resolve the linked demand file + client through the assignment chain:
      // candidate → trade_assignments → demand_trades → demand_files → clients.
      // (The legacy import stores the link here, not on candidates.demand_file_id.)
      let file: any = null;
      let client: any = null;
      let demandFileId: string | null = null;

      const { data: asg } = await supabase
        .from("trade_assignments")
        .select("trade_id")
        .eq("candidate_id", search.candidateId!)
        .limit(1);
      const tradeId = asg?.[0]?.trade_id;
      if (tradeId) {
        const { data: trade } = await supabase
          .from("demand_trades")
          .select("demand_file_id, position_title, visa_category_name")
          .eq("id", tradeId)
          .maybeSingle();
        demandFileId = (trade as any)?.demand_file_id ?? null;
      }
      // Fallback to a direct demand_file_id if present.
      if (!demandFileId && c?.demand_file_id) demandFileId = c.demand_file_id;

      if (demandFileId) {
        const { data: df } = await supabase
          .from("demand_files")
          .select("file_number, position_title, permission_no, visa_number, client:clients(name)")
          .eq("id", demandFileId)
          .maybeSingle();
        file = df ?? null;
        client = (df as any)?.client ?? null;
      }
      return { candidate: c, file, client };
    },
  });

  return (
    <>
      <PageHeader
        title="Document preview"
        subtitle="Candidate data mapped onto the scanned form using the coordinate overlay engine."
        actions={
          <div className="flex items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <Link to="/documents">
                <ArrowLeft className="h-4 w-4" /> Templates
              </Link>
            </Button>
            {canDesign && <Button asChild variant="outline" size="sm">
              <Link to="/documents/editor" search={{ template: template.id, candidateId: search.candidateId }}>
                <SlidersHorizontal className="h-4 w-4" /> Edit layout
              </Link>
            </Button>}
            {canPrint && <Button
              size="sm"
              onClick={() => {
                void logPrint({
                  templateId: template.id,
                  templateName: template.name,
                  candidateId: search.candidateId ?? null,
                  docKind: "candidate",
                });
                window.print();
              }}
            >
              <Printer className="h-4 w-4" /> Print
            </Button>}
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
        <Card className="doc-editor-canvas p-4">
          {isLoading ? (
            <div className="flex h-64 items-center justify-center text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
          ) : (
            <DocumentOverlay
              template={template}
              data={{
                candidate: data?.candidate ?? null,
                file: data?.file ?? null,
                client: data?.client ?? null,
              }}
              showGuides={guides}
            />
          )}
        </Card>

        <div className="space-y-4 no-print doc-editor-aside">
          <Card className="space-y-4 p-4">
            <div className="space-y-1.5">
              <Label className="text-sm">Template</Label>
              <Select
                value={template.id}
                onValueChange={(v) =>
                  nav({ search: { candidateId: search.candidateId, template: v } })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DOC_TEMPLATES.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center justify-between">
              <Label className="text-sm">Show field guides</Label>
              <Switch checked={guides} onCheckedChange={setGuides} />
            </div>
          </Card>

          <Card className="p-4 text-sm">
            <div className="mb-2 font-semibold">Mapped tokens</div>
            <ul className="max-h-72 space-y-1 overflow-auto text-xs text-muted-foreground">
              {template.fields.map((f) => (
                <li key={f.token} className="flex items-center justify-between gap-2">
                  <span className="truncate">{f.label}</span>
                  <code className="shrink-0 rounded bg-muted px-1 py-0.5">{`{{${f.token}}}`}</code>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
