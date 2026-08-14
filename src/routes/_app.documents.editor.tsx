import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ArrowLeft,
  Loader2,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Trash2,
  AlignLeft,
  AlignCenter,
  Image as ImageIcon,
} from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import {
  DOC_TEMPLATES,
  TOKEN_GROUPS,
  resolveToken,
  type DocTemplate,
  type OverlayData,
  type TemplateField,
  type TokenKey,
} from "@/lib/documentTemplates";
import { loadTemplate, saveTemplate, defaultTemplate, logPrint } from "@/lib/templateStore";
import { useAuth } from "@/lib/auth";
import { barcodeSvgMarkup, candidateBarcodeFallback } from "@/lib/barcode";

export const Route = createFileRoute("/_app/documents/editor")({
  head: () => ({
    meta: [
      { title: "Template editor · Dogar OEP" },
      {
        name: "description",
        content:
          "Coordinate editor — place data tokens on scanned government forms, drag to position, then print live.",
      },
    ],
  }),
  validateSearch: (s: Record<string, unknown>) => ({
    template: (s.template as string | undefined) ?? undefined,
    candidateId: (s.candidateId as string | undefined) ?? undefined,
  }),
  component: TemplateEditor,
});

const clamp = (n: number, min = 0, max = 100) => Math.min(max, Math.max(min, n));
const round1 = (n: number) => Math.round(n * 10) / 10;

function TemplateEditor() {
  const search = Route.useSearch();
  const nav = Route.useNavigate();
  const { can } = useAuth();
  const canDesign = can("documents.design");
  const canPrint = can("documents.print");

  const [template, setTemplate] = useState<DocTemplate | null>(null);
  const [fields, setFields] = useState<TemplateField[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [hideBg, setHideBg] = useState(false);
  const [sampleOn, setSampleOn] = useState(true);
  const canvasRef = useRef<HTMLDivElement>(null);
  const dragState = useRef<{ index: number; moved: boolean } | null>(null);

  const templateId = search.template ?? DOC_TEMPLATES[0].id;

  // Load template with saved coordinates applied.
  useEffect(() => {
    let alive = true;
    setTemplate(null);
    loadTemplate(templateId).then((t) => {
      if (!alive) return;
      setTemplate(t);
      setFields(t.fields.map((f) => ({ ...f })));
      setSelected(null);
      setDirty(false);
    });
    return () => {
      alive = false;
    };
  }, [templateId]);

  // Sample candidate so placed tokens show real values while editing.
  const { data: sample } = useQuery({
    queryKey: ["editor-candidate", search.candidateId],
    queryFn: async () => {
      const base = supabase.from("candidates").select("*");
      const { data: c } = search.candidateId
        ? await base.eq("id", search.candidateId).maybeSingle()
        : await base.limit(1).maybeSingle();

      // Resolve the linked demand file + client through the assignment chain:
      // candidate → trade_assignments → demand_trades → demand_files → clients.
      let file: any = null;
      let client: any = null;
      let demandFileId: string | null = null;
      if (c?.id) {
        const { data: asg } = await supabase
          .from("trade_assignments")
          .select("trade_id")
          .eq("candidate_id", c.id)
          .limit(1);
        const tradeId = asg?.[0]?.trade_id;
        if (tradeId) {
          const { data: trade } = await supabase
            .from("demand_trades")
            .select("demand_file_id")
            .eq("id", tradeId)
            .maybeSingle();
          demandFileId = (trade as any)?.demand_file_id ?? null;
        }
      }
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
      return { candidate: c, file, client } as OverlayData;
    },
  });

  const overlayData: OverlayData = useMemo(() => {
    if (!sampleOn) return { candidate: null, file: null, client: null };
    return sample ?? { candidate: null, file: null, client: null };
  }, [sample, sampleOn]);

  const usedTokens = useMemo(() => new Set(fields.map((f) => f.token)), [fields]);

  const patchField = useCallback((index: number, patch: Partial<TemplateField>) => {
    if (!canDesign) return;
    setFields((prev) => prev.map((f, i) => (i === index ? { ...f, ...patch } : f)));
    setDirty(true);
  }, [canDesign]);

  const addToken = useCallback(
    (token: TokenKey, label: string) => {
      if (!canDesign) return;
      setFields((prev) => {
        const isPhoto = token === "candidate.photo";
        const isBarcode = token === "candidate.bataq_no";
        const next: TemplateField = isPhoto
          ? { token, label, x: 5, y: 5, w: 15, h: 18 }
          : isBarcode
            ? { token, label, x: 8, y: 12, w: 54, h: 14, kind: "barcode", barcodeFormat: "CODE39" }
          : { token, label, x: 20, y: 20, size: 1.6, align: "left" };
        const updated = [...prev, next];
        setSelected(updated.length - 1);
        return updated;
      });
      setDirty(true);
    },
    [canDesign],
  );

  const removeField = useCallback((index: number) => {
    if (!canDesign) return;
    setFields((prev) => prev.filter((_, i) => i !== index));
    setSelected(null);
    setDirty(true);
  }, [canDesign]);

  // ---- Drag to reposition -------------------------------------------------
  const pointFromEvent = (e: PointerEvent | React.PointerEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return {
      x: clamp(((e.clientX - rect.left) / rect.width) * 100),
      y: clamp(((e.clientY - rect.top) / rect.height) * 100),
    };
  };

  const onFieldPointerDown = (index: number) => (e: React.PointerEvent) => {
    if (!canDesign) return;
    e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    setSelected(index);
    dragState.current = { index, moved: false };
  };

  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (!dragState.current || !canvasRef.current) return;
      const { x, y } = pointFromEvent(e);
      dragState.current.moved = true;
      const i = dragState.current.index;
      setFields((prev) => prev.map((f, idx) => (idx === i ? { ...f, x: round1(x), y: round1(y) } : f)));
    };
    const up = () => {
      if (dragState.current?.moved) setDirty(true);
      dragState.current = null;
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, []);

  const onSave = async () => {
    if (!canDesign) return toast.error("Template design access is required to save changes.");
    if (!template) return;
    setSaving(true);
    const res = await saveTemplate({ ...template, fields });
    setSaving(false);
    setDirty(false);
    toast.success(
      res.via === "db" ? "Template saved." : "Template saved locally (offline).",
    );
  };

  const onReset = () => {
    if (!canDesign) return;
    if (!template) return;
    const def = defaultTemplate(template.id);
    if (!def) return;
    setFields(def.fields.map((f) => ({ ...f })));
    setSelected(null);
    setDirty(true);
    toast.info("Reverted to built-in layout. Save to keep it.");
  };

  const sel = selected != null ? fields[selected] : null;

  return (
    <>
      <PageHeader
        title="Template editor"
        subtitle="Place data tokens on the scanned form, drag to position, then print live over the real page."
        actions={
          <div className="flex items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <Link to="/documents">
                <ArrowLeft className="h-4 w-4" /> Templates
              </Link>
            </Button>
            {canDesign && <Button variant="outline" size="sm" onClick={onReset}>
              <RotateCcw className="h-4 w-4" /> Reset
            </Button>}
            {canDesign && <Button size="sm" onClick={onSave} disabled={saving || !dirty}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save
            </Button>}
            {canPrint && <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                if (template) {
                  void logPrint({
                    templateId: template.id,
                    templateName: template.name,
                    candidateId: search.candidateId ?? null,
                    docKind: "candidate",
                  });
                }
                window.print();
              }}
            >
              <Printer className="h-4 w-4" /> Print
            </Button>}
            {!canDesign && <span className="text-xs text-muted-foreground">Read-only layout</span>}
          </div>
        }
      />

      <div className="grid gap-4 xl:grid-cols-[240px_minmax(0,1fr)_260px] lg:grid-cols-[220px_minmax(0,1fr)]">
        {/* ---- Token palette --------------------------------------------- */}
        <Card className="doc-editor-aside p-0">
          <div className="border-b px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Field palette
          </div>
          <ScrollArea className="h-[calc(100vh-260px)]">
            <div className="space-y-3 p-3">
              {TOKEN_GROUPS.map((g) => (
                <div key={g.group}>
                  <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {g.group}
                  </div>
                  <div className="space-y-1">
                    {g.tokens.map((t) => {
                      const used = usedTokens.has(t.token);
                      return (
                        <button
                          key={t.token}
                          type="button"
                          onClick={() => addToken(t.token, t.label)}
                          disabled={!canDesign || used}
                          className={cn(
                            "flex w-full items-center justify-between gap-2 rounded-md border px-2 py-1.5 text-left text-xs transition-colors hover:border-primary hover:bg-primary/5",
                            used && "opacity-60",
                          )}
                        >
                          <span className="flex items-center gap-1.5 truncate">
                            {t.token === "candidate.photo" && (
                              <ImageIcon className="h-3 w-3 shrink-0 text-muted-foreground" />
                            )}
                            <span className="truncate">{t.label}</span>
                          </span>
                          {used ? (
                            <Badge variant="secondary" className="h-4 px-1 text-[9px]">on</Badge>
                          ) : (
                            <Plus className="h-3 w-3 shrink-0 text-muted-foreground" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </ScrollArea>
        </Card>

        {/* ---- Canvas ----------------------------------------------------- */}
        <Card className="doc-editor-canvas p-3">
          <div className="mb-3 flex flex-wrap items-center gap-x-6 gap-y-2 doc-editor-toolbar">
            <div className="w-full max-w-xs space-y-1">
              <Label className="text-xs">Template</Label>
              <Select
                value={templateId}
                onValueChange={(v) => nav({ search: { ...search, template: v } })}
              >
                <SelectTrigger className="h-8">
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
            <label className="flex items-center gap-2 text-xs">
              <Switch checked={sampleOn} onCheckedChange={setSampleOn} />
              Live sample data
            </label>
            <label className="flex items-center gap-2 text-xs">
              <Switch checked={hideBg} onCheckedChange={setHideBg} />
              Hide background when printing
            </label>
          </div>

          {!template ? (
            <div className="flex h-96 items-center justify-center text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
          ) : (
            <div
              ref={canvasRef}
              onPointerDown={() => setSelected(null)}
              className={cn(
                "doc-canvas relative w-full select-none overflow-hidden rounded-lg border bg-white shadow-sm [container-type:inline-size]",
                hideBg && "doc-hide-bg",
              )}
            >
              {template.image ? <img src={template.image} alt={template.name} className="doc-bg block w-full select-none" draggable={false} /> : <div className="doc-bg w-full bg-white" style={{ aspectRatio: "210 / 297" }} />}
              <div className="absolute inset-0">
                {fields.map((f, i) => {
                  const isPhoto = f.kind === "photo" || f.token === "candidate.photo";
                  const isBarcode = f.kind === "barcode";
                  const value = resolveToken(f.token, overlayData);
                  const active = i === selected;
                  if (isPhoto) {
                    return (
                      <div
                        key={`${f.token}-${i}`}
                        onPointerDown={onFieldPointerDown(i)}
                        className={cn(
                          "absolute cursor-move overflow-hidden outline-dashed outline-1",
                          active ? "outline-2 outline-primary ring-2 ring-primary/30" : "outline-primary/50",
                        )}
                        style={{
                          left: `${f.x}%`,
                          top: `${f.y}%`,
                          width: `${f.w ?? 15}%`,
                          height: `${f.h ?? 18}%`,
                        }}
                      >
                        {value ? (
                          <img src={value} alt="Candidate" className="h-full w-full object-cover" draggable={false} />
                        ) : (
                          <div className="grid h-full w-full place-items-center bg-primary/5 text-[8px] text-primary">
                            photo
                          </div>
                        )}
                      </div>
                    );
                  }
                  if (isBarcode) {
                    const code = value || candidateBarcodeFallback(overlayData.candidate);
                    return <div key={`${f.token}-${i}`} onPointerDown={onFieldPointerDown(i)} className={cn("absolute cursor-move bg-white", active ? "outline outline-2 outline-primary ring-2 ring-primary/20" : "outline outline-1 outline-dashed outline-primary/40 hover:bg-primary/5")} style={{ left: `${f.x}%`, top: `${f.y}%`, width: `${f.w ?? 54}%`, height: `${f.h ?? 14}%` }} dangerouslySetInnerHTML={{ __html: barcodeSvgMarkup(code, { label: `* ${code} *` }) }} />;
                  }
                  return (
                    <span
                      key={`${f.token}-${i}`}
                      onPointerDown={onFieldPointerDown(i)}
                      title={`{{${f.token}}}`}
                      className={cn(
                        "absolute cursor-move whitespace-pre font-medium leading-none text-black",
                        f.align === "center" && "-translate-x-1/2",
                        active
                          ? "outline outline-2 outline-primary bg-primary/10 ring-2 ring-primary/20"
                          : "outline outline-1 outline-dashed outline-primary/40 hover:bg-primary/5",
                      )}
                      style={{
                        left: `${f.x}%`,
                        top: `${f.y}%`,
                        fontSize: `${f.size ?? 1.6}cqw`,
                        textTransform: f.uppercase ? "uppercase" : undefined,
                      }}
                    >
                      {value || f.label}
                    </span>
                  );
                })}
              </div>
            </div>
          )}
        </Card>

        {/* ---- Property inspector ---------------------------------------- */}
        <Card className="doc-editor-aside space-y-4 p-4 xl:block hidden">
          {!sel ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              Select a field on the page, or add one from the palette, to edit its position.
            </div>
          ) : (
            <FieldInspector
              key={selected}
              field={sel}
              index={selected!}
              onChange={patchField}
              onRemove={removeField}
              readOnly={!canDesign}
            />
          )}
        </Card>
      </div>

      {/* Mobile inspector — shown below the canvas on small screens */}
      {sel && (
        <Card className="mt-4 space-y-4 p-4 xl:hidden">
          <FieldInspector field={sel} index={selected!} onChange={patchField} onRemove={removeField} />
        </Card>
      )}
    </>
  );
}

function FieldInspector({
  field,
  index,
  onChange,
  onRemove,
  readOnly = false,
}: {
  field: TemplateField;
  index: number;
  onChange: (i: number, patch: Partial<TemplateField>) => void;
  onRemove: (i: number) => void;
  readOnly?: boolean;
}) {
  const isPhoto = field.kind === "photo" || field.token === "candidate.photo";
  const isBarcode = field.kind === "barcode";
  const num = (v: string) => (v === "" ? 0 : Number(v));
  return (
    <div className="space-y-4">
      <div>
        <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Field</div>
        <div className="mt-1 font-medium">{field.label}</div>
        <code className="mt-1 inline-block rounded bg-muted px-1 py-0.5 text-[11px]">{`{{${field.token}}}`}</code>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label className="text-xs">X (%)</Label>
          <Input
            type="number" step="0.1" min={0} max={100}
            value={field.x}
            onChange={(e) => onChange(index, { x: clamp(num(e.target.value)) })}
            className="h-8"
            disabled={readOnly}
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Y (%)</Label>
          <Input
            type="number" step="0.1" min={0} max={100}
            value={field.y}
            onChange={(e) => onChange(index, { y: clamp(num(e.target.value)) })}
            className="h-8"
            disabled={readOnly}
          />
        </div>
      </div>

      {isPhoto || isBarcode ? (
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label className="text-xs">Width (%)</Label>
            <Input
              type="number" step="0.5" min={1} max={100}
              value={field.w ?? 15}
              onChange={(e) => onChange(index, { w: clamp(num(e.target.value), 1) })}
              className="h-8"
              disabled={readOnly}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Height (%)</Label>
            <Input
              type="number" step="0.5" min={1} max={100}
              value={field.h ?? 18}
              onChange={(e) => onChange(index, { h: clamp(num(e.target.value), 1) })}
              className="h-8"
              disabled={readOnly}
            />
          </div>
        </div>
      ) : (
        <>
          <div className="space-y-1">
            <Label className="text-xs">Font size (cqw)</Label>
            <Input
              type="number" step="0.1" min={0.5} max={8}
              value={field.size ?? 1.6}
              onChange={(e) => onChange(index, { size: clamp(num(e.target.value), 0.5, 20) })}
              className="h-8"
              disabled={readOnly}
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Alignment</Label>
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button" size="sm"
                variant={field.align !== "center" ? "default" : "outline"}
                onClick={() => onChange(index, { align: "left" })}
                disabled={readOnly}
              >
                <AlignLeft className="h-4 w-4" /> Left
              </Button>
              <Button
                type="button" size="sm"
                variant={field.align === "center" ? "default" : "outline"}
                onClick={() => onChange(index, { align: "center" })}
                disabled={readOnly}
              >
                <AlignCenter className="h-4 w-4" /> Center
              </Button>
            </div>
          </div>
          <label className="flex items-center justify-between text-xs">
            <span>Uppercase</span>
            <Switch
              checked={!!field.uppercase}
              onCheckedChange={(v) => onChange(index, { uppercase: v })}
              disabled={readOnly}
            />
          </label>
        </>
      )}

      {!readOnly && <Button variant="destructive" size="sm" className="w-full" onClick={() => onRemove(index)}>
        <Trash2 className="h-4 w-4" /> Remove field
      </Button>}
    </div>
  );
}
