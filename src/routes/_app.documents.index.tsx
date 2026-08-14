import { createFileRoute, Link } from "@tanstack/react-router";
import { PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DOC_TEMPLATES } from "@/lib/documentTemplates";
import { registerBuiltInTemplates } from "@/lib/templateStore";
import { FileText, SlidersHorizontal } from "lucide-react";
import { useEffect } from "react";
import { useAuth } from "@/lib/auth";

export const Route = createFileRoute("/_app/documents/")({
  head: () => ({
    meta: [
      { title: "Document templates · Dogar OEP" },
      {
        name: "description",
        content: "Scanned form templates with coordinate-mapped candidate data overlays for printing.",
      },
    ],
  }),
  component: DocumentsIndex,
});

function DocumentsIndex() {
  const { can } = useAuth();
  const canDesign = can("documents.design");
  // Register all built-in forms server-side (idempotent, best-effort).
  useEffect(() => {
    void registerBuiltInTemplates();
  }, []);
  return (
    <>
      <PageHeader
        title="Documents"
        subtitle="Printable form templates. Candidate and demand-file data is overlaid at fixed coordinates."
        actions={canDesign ? (
          <Button asChild size="sm">
            <Link to="/documents/editor" search={{ template: DOC_TEMPLATES[0].id, candidateId: undefined }}>
              <SlidersHorizontal className="h-4 w-4" /> Template editor
            </Link>
          </Button>
        ) : <span className="text-xs text-muted-foreground">Preview-only access</span>}
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {DOC_TEMPLATES.map((t) => (
          <Card key={t.id} className="overflow-hidden">
            <div className="aspect-[4/3] overflow-hidden bg-muted">
              <img src={t.image} alt={t.name} className="h-full w-full object-cover object-top" loading="lazy" />
            </div>
            <div className="space-y-2 p-4">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <FileText className="h-4 w-4 text-primary" /> {t.name}
              </div>
              <p className="text-xs text-muted-foreground">{t.description}</p>
              <div className="grid grid-cols-2 gap-2">
                <Button asChild size="sm" variant="outline">
                  <Link to="/documents/preview" search={{ template: t.id, candidateId: undefined }}>
                    Preview
                  </Link>
                </Button>
                {canDesign ? <Button asChild size="sm" variant="outline">
                  <Link to="/documents/editor" search={{ template: t.id, candidateId: undefined }}>
                    <SlidersHorizontal className="h-3.5 w-3.5" /> Edit
                  </Link>
                </Button> : <span className="flex items-center justify-center rounded-md border px-2 text-xs text-muted-foreground">View only</span>}
              </div>
            </div>
          </Card>
        ))}
      </div>
    </>
  );
}
