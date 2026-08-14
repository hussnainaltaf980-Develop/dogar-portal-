import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PageHeader } from "@/components/PageHeader";
import { Stepper } from "@/components/Stepper";
import { PhotoUpload } from "@/components/PhotoUpload";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { DocumentOverlay } from "@/components/DocumentOverlay";
import { DOC_TEMPLATES, getTemplate } from "@/lib/documentTemplates";
import { ArrowLeft, ArrowRight, Check, FileText, Loader2, Plus, RotateCcw, Sparkles, Users } from "lucide-react";

export const Route = createFileRoute("/_app/candidates/new")({
  head: () => ({ meta: [{ title: "New candidate · Dogar OEP" }] }),
  validateSearch: (s: Record<string, unknown>) => ({
    demandFileId: (s.demandFileId as string | undefined) ?? undefined,
    tradeId: (s.tradeId as string | undefined) ?? undefined,
  }),
  component: NewCandidateWizard,
});

const STEPS = [
  { id: "personal", title: "Personal", description: "Name, gender, DOB, religion." },
  { id: "family", title: "Family", description: "Father, mother, next of kin." },
  { id: "address", title: "Address", description: "Location & contact details." },
  { id: "passport", title: "Passport & IDs", description: "Passport, CNIC, NICOP." },
  { id: "assign", title: "Photo & Assign", description: "Upload photo & link demand file." },
];

type Form = {
  name: string;
  name_arabic: string;
  gender: string;
  marital_status: string;
  religion: string;
  date_of_birth: string;
  place_of_birth: string;
  nationality: string;
  qualification: string;
  father_name: string;
  father_name_arabic: string;
  mother_name: string;
  next_of_kin_name: string;
  next_of_kin_relation: string;
  next_of_kin_phone: string;
  next_of_kin_nic: string;
  address: string;
  phone: string;
  tehsil: string;
  district: string;
  province: string;
  passport_no: string;
  passport_issue_date: string;
  passport_expiry_date: string;
  passport_issue_place: string;
  cnic: string;
  nicop: string;
  photo_url: string | null;
  demand_file_id: string | null;
};

const initial: Form = {
  name: "", name_arabic: "", gender: "", marital_status: "", religion: "Islam",
  date_of_birth: "", place_of_birth: "", nationality: "PAKISTANI", qualification: "",
  father_name: "", father_name_arabic: "", mother_name: "",
  next_of_kin_name: "", next_of_kin_relation: "", next_of_kin_phone: "", next_of_kin_nic: "",
  address: "", phone: "", tehsil: "", district: "", province: "",
  passport_no: "", passport_issue_date: "", passport_expiry_date: "", passport_issue_place: "",
  cnic: "", nicop: "",
  photo_url: null, demand_file_id: null,
};

function NewCandidateWizard() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const search = Route.useSearch();
  useEffect(() => {
    if (!search.demandFileId || !search.tradeId) {
      toast.error("Please open a Demand File and use the Assign button to create a candidate.");
      void nav({ to: "/demand-files", replace: true });
    }
  }, [nav, search.demandFileId, search.tradeId]);
  const [step, setStep] = useState(0);
  const [f, setF] = useState<Form>({ ...initial, demand_file_id: search.demandFileId ?? null });
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [croppedPreview, setCroppedPreview] = useState<string | null>(null);
  const [croppedBlob, setCroppedBlob] = useState<Blob | null>(null);
  const [cropping, setCropping] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((p) => ({ ...p, [k]: v }));

  // Live cropped preview: run the exact same crop that will be stored, so what
  // the user sees before submitting is what ends up on documents.
  useEffect(() => {
    let cancelled = false;
    let url: string | null = null;
    if (!photoFile) {
      setCroppedPreview(null);
      setCroppedBlob(null);
      return;
    }
    setCropping(true);
    (async () => {
      try {
        const { cropToJpeg } = await import("@/lib/image");
        const blob = await cropToJpeg(photoFile);
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setCroppedBlob(blob);
        setCroppedPreview(url);
      } catch {
        if (!cancelled) {
          setCroppedBlob(null);
          setCroppedPreview(null);
          toast.error("Could not prepare the photo preview. Try another image.");
        }
      } finally {
        if (!cancelled) setCropping(false);
      }
    })();
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [photoFile]);

  const { data: tradeContext } = useQuery({
    enabled: !!search.tradeId,
    queryKey: ["candidate-wizard-trade", search.tradeId],
    queryFn: async () => {
      const { data, error } = await supabase.from("demand_trades").select("id, demand_file_id, visa_category_name").eq("id", search.tradeId!).maybeSingle();
      if (error) throw error;
      return data as any;
    },
  });

  const errors = useMemo(() => validateStep(step, f), [step, f]);
  const canNext = Object.keys(errors).length === 0;

  const save = useMutation({
    mutationFn: async () => {
      setSubmitError(null);
      let finalPhotoUrl: string | null = f.photo_url;

      // If the user picked a photo, upload the already-cropped blob → signed URL
      // so the stored image matches the on-screen preview exactly.
      if (photoFile) {
        let blob = croppedBlob;
        if (!blob) {
          const { cropToJpeg } = await import("@/lib/image");
          try {
            blob = await cropToJpeg(photoFile);
          } catch (err: any) {
            throw new Error(
              `We couldn't process the photo (${err?.message ?? "unknown error"}). Try a different image, or remove the photo and create the candidate without it.`,
            );
          }
        }
        const path = `${crypto.randomUUID()}.jpg`;
        const up = await supabase.storage
          .from("candidate-photos")
          .upload(path, blob, { contentType: "image/jpeg", upsert: false });
        if (up.error) {
          throw new Error(
            `Photo upload failed: ${up.error.message}. Check your connection and press "Try again" — your form data is kept.`,
          );
        }
        const signed = await supabase.storage
          .from("candidate-photos")
          .createSignedUrl(path, 60 * 60 * 24 * 365);
        if (signed.error || !signed.data?.signedUrl) {
          throw new Error(
            `The photo uploaded but we couldn't create its secure link (${signed.error?.message ?? "unknown error"}). Press "Try again" to retry.`,
          );
        }
        finalPhotoUrl = signed.data.signedUrl;
      }

      if (!search.tradeId) throw new Error("A demand trade is required to create a candidate.");
      const { photo_url: _ignored, demand_file_id: _demandFileId, ...rest } = f;
      const payload: Record<string, unknown> = { ...rest, photo_url: finalPhotoUrl };
      for (const k of ["date_of_birth", "passport_issue_date", "passport_expiry_date"]) {
        if (payload[k] === "") payload[k] = null;
      }
      const { data, error } = await supabase.rpc("assign", { trade_id: search.tradeId, candidate: payload });
      if (error) throw new Error(`Could not assign the candidate: ${error.message}`);
      return (data as any)?.candidate_id as string;
    },
    onSuccess: (id) => {
      toast.success("Candidate created successfully.");
      qc.invalidateQueries({ queryKey: ["candidates"] });
      qc.invalidateQueries({ queryKey: ["demand-file"] });
      setSubmitError(null);
      setSavedId(id);
    },
    onError: (e: any) => {
      const msg = e?.message ?? "Failed to save candidate.";
      setSubmitError(msg);
      toast.error(msg);
    },
  });

  if (savedId) {
    return (
      <SavedPanel
        id={savedId}
        name={f.name}
        demandFileId={f.demand_file_id}
        onAnother={() => {
          setSavedId(null);
          setF({ ...initial, demand_file_id: search.demandFileId ?? null });
          setPhotoFile(null);
          setStep(0);
        }}
      />
    );
  }


  return (
    <>
      <PageHeader
        title="New candidate"
        subtitle="Complete each step. You can go back and edit any information before submitting."
        actions={
          <Button asChild variant="outline" size="sm">
            <Link to="/candidates">
              <ArrowLeft className="h-4 w-4" /> Back to list
            </Link>
          </Button>
        }
      />

      <div className="mb-6">
        <Stepper steps={STEPS} current={step} onJump={setStep} />
      </div>

      <Card className="p-6 md:p-8">
        <div className="mb-6 flex items-center gap-2 text-sm font-semibold text-primary">
          <Sparkles className="h-4 w-4" />
          Step {step + 1} of {STEPS.length} — {STEPS[step].title}
        </div>

        {step === 0 && <StepPersonal f={f} set={set} errors={errors} />}
        {step === 1 && <StepFamily f={f} set={set} errors={errors} />}
        {step === 2 && <StepAddress f={f} set={set} errors={errors} />}
        {step === 3 && <StepPassport f={f} set={set} errors={errors} />}
        {step === 4 && (
          <StepAssign
            f={f}
            set={set}
            errors={errors}
            tradeName={tradeContext?.visa_category_name ?? "Selected trade"}
            onPhotoFile={setPhotoFile}
            croppedPreview={croppedPreview}
            cropping={cropping}
          />
        )}

        {submitError && (
          <div
            role="alert"
            className="mt-6 rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive"
          >
            <div className="font-semibold">We couldn't save this candidate.</div>
            <div className="mt-0.5 text-destructive/90">{submitError}</div>
            <div className="mt-1 text-xs text-destructive/70">
              Nothing was lost — every step you filled in is still here.
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" onClick={() => save.mutate()} disabled={save.isPending}>
                {save.isPending ? (
                  <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Retrying…</>
                ) : (
                  <><RotateCcw className="h-3.5 w-3.5" /> Try again</>
                )}
              </Button>
              {photoFile && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setPhotoFile(null);
                    set("photo_url", null);
                    setSubmitError(null);
                  }}
                  disabled={save.isPending}
                >
                  Remove photo and retry
                </Button>
              )}
            </div>
          </div>
        )}


        <Separator className="my-8" />

        <div className="flex flex-col-reverse items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Button
            variant="outline"
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            disabled={step === 0 || save.isPending}
          >
            <ArrowLeft className="h-4 w-4" /> Previous
          </Button>
          <div className="text-xs text-muted-foreground sm:text-right">
            {Object.keys(errors).length > 0
              ? "Please complete the required fields on this step."
              : save.isPending
              ? "Uploading photo and saving…"
              : "Looks good — you can continue."}
          </div>
          {step < STEPS.length - 1 ? (
            <Button
              onClick={() => canNext && setStep((s) => s + 1)}
              disabled={!canNext}
            >
              Next step <ArrowRight className="h-4 w-4" />
            </Button>
          ) : (
            <Button onClick={() => canNext && save.mutate()} disabled={!canNext || save.isPending}>
              {save.isPending ? (
                <><Loader2 className="h-4 w-4 animate-spin" /> Saving…</>
              ) : (
                <><Check className="h-4 w-4" /> Create candidate</>
              )}
            </Button>
          )}
        </div>
      </Card>
    </>
  );
}

/* -------- shared field helpers -------- */

function Field({
  label, hint, required, error, children,
}: { label: string; hint?: string; required?: boolean; error?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="flex items-center gap-1 text-sm">
        {label}
        {required && <span className="text-destructive">*</span>}
      </Label>
      {children}
      {error ? (
        <p className="text-xs font-medium text-destructive">{error}</p>
      ) : hint ? (
        <p className="text-[11px] text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

/* -------- steps -------- */

type StepProps = {
  f: Form;
  set: <K extends keyof Form>(k: K, v: Form[K]) => void;
  errors: Record<string, string>;
};

function StepPersonal({ f, set, errors }: StepProps) {
  return (
    <div className="grid gap-5 md:grid-cols-2">
      <Field label="Full name (English)" required error={errors.name} hint="As written in the passport.">
        <Input value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Muhammad Ali Khan" />
      </Field>
      <Field label="Full name (Arabic)" hint="Optional — used on Arabic documents.">
        <Input dir="rtl" value={f.name_arabic} onChange={(e) => set("name_arabic", e.target.value)} placeholder="محمد علي خان" />
      </Field>
      <Field label="Gender" required error={errors.gender}>
        <Select value={f.gender} onValueChange={(v) => set("gender", v)}>
          <SelectTrigger><SelectValue placeholder="Select gender" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="Male">Male</SelectItem>
            <SelectItem value="Female">Female</SelectItem>
          </SelectContent>
        </Select>
      </Field>
      <Field label="Marital status">
        <Select value={f.marital_status} onValueChange={(v) => set("marital_status", v)}>
          <SelectTrigger><SelectValue placeholder="Select status" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="Single">Single</SelectItem>
            <SelectItem value="Married">Married</SelectItem>
            <SelectItem value="Divorced">Divorced</SelectItem>
            <SelectItem value="Widowed">Widowed</SelectItem>
          </SelectContent>
        </Select>
      </Field>
      <Field label="Religion"><Input value={f.religion} onChange={(e) => set("religion", e.target.value)} /></Field>
      <Field label="Date of birth" required error={errors.date_of_birth}>
        <Input type="date" value={f.date_of_birth} onChange={(e) => set("date_of_birth", e.target.value)} />
      </Field>
      <Field label="Place of birth"><Input value={f.place_of_birth} onChange={(e) => set("place_of_birth", e.target.value)} placeholder="City / Country" /></Field>
      <Field label="Nationality"><Input value={f.nationality} onChange={(e) => set("nationality", e.target.value)} /></Field>
      <Field label="Qualification" hint="Highest education, e.g. Matric, F.A., Bachelor."><Input value={f.qualification} onChange={(e) => set("qualification", e.target.value)} /></Field>
    </div>
  );
}

function StepFamily({ f, set, errors }: StepProps) {
  return (
    <div className="grid gap-5 md:grid-cols-2">
      <Field label="Father's name" required error={errors.father_name}>
        <Input value={f.father_name} onChange={(e) => set("father_name", e.target.value)} />
      </Field>
      <Field label="Father's name (Arabic)">
        <Input dir="rtl" value={f.father_name_arabic} onChange={(e) => set("father_name_arabic", e.target.value)} />
      </Field>
      <Field label="Mother's name">
        <Input value={f.mother_name} onChange={(e) => set("mother_name", e.target.value)} />
      </Field>
      <div className="md:col-span-2 mt-2 rounded-lg border bg-muted/30 p-4">
        <div className="mb-3 text-sm font-semibold">Next of kin</div>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Name" required error={errors.next_of_kin_name}>
            <Input value={f.next_of_kin_name} onChange={(e) => set("next_of_kin_name", e.target.value)} />
          </Field>
          <Field label="Relation" hint="e.g. Father, Brother, Spouse.">
            <Input value={f.next_of_kin_relation} onChange={(e) => set("next_of_kin_relation", e.target.value)} />
          </Field>
          <Field label="Phone">
            <Input value={f.next_of_kin_phone} onChange={(e) => set("next_of_kin_phone", e.target.value)} placeholder="+92 3xx xxxxxxx" />
          </Field>
          <Field label="CNIC">
            <Input value={f.next_of_kin_nic} onChange={(e) => set("next_of_kin_nic", e.target.value)} placeholder="xxxxx-xxxxxxx-x" />
          </Field>
        </div>
      </div>
    </div>
  );
}

function StepAddress({ f, set, errors }: StepProps) {
  return (
    <div className="grid gap-5 md:grid-cols-2">
      <Field label="Phone number" required error={errors.phone}>
        <Input value={f.phone} onChange={(e) => set("phone", e.target.value)} placeholder="+92 3xx xxxxxxx" />
      </Field>
      <Field label="Province">
        <Input value={f.province} onChange={(e) => set("province", e.target.value)} placeholder="Punjab / Sindh / KPK / …" />
      </Field>
      <Field label="District">
        <Input value={f.district} onChange={(e) => set("district", e.target.value)} />
      </Field>
      <Field label="Tehsil">
        <Input value={f.tehsil} onChange={(e) => set("tehsil", e.target.value)} />
      </Field>
      <div className="md:col-span-2">
        <Field label="Full postal address" hint="House / street / area — used on demand letters and visa forms.">
          <Textarea rows={3} value={f.address} onChange={(e) => set("address", e.target.value)} />
        </Field>
      </div>
    </div>
  );
}

function StepPassport({ f, set, errors }: StepProps) {
  return (
    <div className="grid gap-5 md:grid-cols-2">
      <Field label="Passport number" required error={errors.passport_no} hint="Enter exactly as printed on the passport.">
        <Input value={f.passport_no} onChange={(e) => set("passport_no", e.target.value.toUpperCase())} placeholder="AB1234567" />
      </Field>
      <Field label="Place of issue">
        <Input value={f.passport_issue_place} onChange={(e) => set("passport_issue_place", e.target.value)} />
      </Field>
      <Field label="Passport issue date">
        <Input type="date" value={f.passport_issue_date} onChange={(e) => set("passport_issue_date", e.target.value)} />
      </Field>
      <Field label="Passport expiry date" error={errors.passport_expiry_date} hint="Should be at least 6 months in the future.">
        <Input type="date" value={f.passport_expiry_date} onChange={(e) => set("passport_expiry_date", e.target.value)} />
      </Field>
      <Field label="CNIC" hint="Format: xxxxx-xxxxxxx-x">
        <Input value={f.cnic} onChange={(e) => set("cnic", e.target.value)} />
      </Field>
      <Field label="NICOP" hint="Optional — for overseas Pakistanis.">
        <Input value={f.nicop} onChange={(e) => set("nicop", e.target.value)} />
      </Field>
    </div>
  );
}

function StepAssign({
  f, set, errors, tradeName, onPhotoFile, croppedPreview, cropping,
}: StepProps & {
  tradeName: string;
  onPhotoFile: (file: File | null) => void;
  croppedPreview: string | null;
  cropping: boolean;
}) {
  return (
    <div className="grid gap-6 md:grid-cols-[minmax(0,280px)_1fr]">
      <div className="space-y-4">
        <PhotoUpload
          value={f.photo_url}
          onChange={(url, file) => {
            set("photo_url", url);
            onPhotoFile(file);
          }}
        />

        {(cropping || croppedPreview) && (
          <div className="rounded-xl border bg-muted/30 p-3">
            <div className="mb-2 text-xs font-semibold text-foreground">
              Exactly how it will be stored
            </div>
            <div className="flex items-center gap-3">
              <div className="relative h-28 w-21 shrink-0 overflow-hidden rounded-md border bg-background" style={{ width: "5.25rem" }}>
                {cropping ? (
                  <div className="grid h-full w-full place-items-center">
                    <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                  </div>
                ) : (
                  <img src={croppedPreview!} alt="Cropped candidate photo preview" className="h-full w-full object-cover" />
                )}
              </div>
              <p className="text-[11px] leading-snug text-muted-foreground">
                Cropped to passport ratio (3:4) at 600×800 px. This is the image that will
                appear on the candidate profile and on printed documents.
              </p>
            </div>
          </div>
        )}
      </div>



      <div className="space-y-5">
        <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 text-sm">
          <div className="mb-1 font-semibold text-primary">Assignment context</div>
          <p className="text-xs text-muted-foreground">This candidate will be created and assigned to <span className="font-semibold text-foreground">{tradeName}</span> from the selected Demand File. Candidate creation outside a demand trade is disabled.</p>
        </div>

        <div className="rounded-xl border bg-muted/30 p-4 text-sm">
          <div className="mb-2 font-semibold text-foreground">Summary</div>
          <dl className="grid grid-cols-2 gap-y-1.5 text-xs">
            <dt className="text-muted-foreground">Name</dt><dd className="font-medium">{f.name || "—"}</dd>
            <dt className="text-muted-foreground">Father</dt><dd className="font-medium">{f.father_name || "—"}</dd>
            <dt className="text-muted-foreground">Passport</dt><dd className="font-medium">{f.passport_no || "—"}</dd>
            <dt className="text-muted-foreground">Phone</dt><dd className="font-medium">{f.phone || "—"}</dd>
            <dt className="text-muted-foreground">DOB</dt><dd className="font-medium">{f.date_of_birth || "—"}</dd>
          </dl>
        </div>
      </div>
    </div>
  );
}

/* -------- saved confirmation + document preview -------- */

function SavedPanel({
  id, name, demandFileId, onAnother,
}: { id: string; name: string; demandFileId: string | null; onAnother: () => void }) {
  const [templateId, setTemplateId] = useState(DOC_TEMPLATES[0].id);

  const { data } = useQuery({
    queryKey: ["candidate-doc", id],
    queryFn: async () => {
      const { data: c, error } = await supabase.from("candidates").select("*").eq("id", id).maybeSingle();
      if (error) throw error;
      let file: any = null;
      let client: any = null;
      if (c?.demand_file_id) {
        const { data: df } = await supabase
          .from("demand_files")
          .select("file_number, position_title, client:clients(name)")
          .eq("id", c.demand_file_id)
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
        title="Candidate created"
        subtitle={`${name || "The candidate"} was saved. Check the document preview below before printing.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={onAnother}>
              <Plus className="h-4 w-4" /> Add another
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link to="/candidates">
                <Users className="h-4 w-4" /> Candidate list
              </Link>
            </Button>
            {demandFileId && (
              <Button asChild size="sm">
                <Link to="/demand-files">Back to demand file</Link>
              </Button>
            )}
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
        <Card className="p-4">
          <DocumentOverlay
            template={getTemplate(templateId)}
            data={{
              candidate: data?.candidate ?? null,
              file: data?.file ?? null,
              client: data?.client ?? null,
            }}
            showGuides
          />
        </Card>
        <div className="space-y-4">
          <Card className="space-y-3 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <FileText className="h-4 w-4 text-primary" /> Document preview
            </div>
            <Select value={templateId} onValueChange={setTemplateId}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {DOC_TEMPLATES.map((t) => (
                  <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Tokens are placed by the coordinate overlay engine. Open the full preview to
              print or fine-tune the template.
            </p>
            <Button asChild size="sm" variant="outline" className="w-full">
              <Link to="/documents/preview" search={{ candidateId: id, template: templateId }}>
                Open full preview
              </Link>
            </Button>
          </Card>
        </div>
      </div>
    </>
  );
}


/* -------- validation -------- */

function validateStep(step: number, f: Form): Record<string, string> {
  const e: Record<string, string> = {};
  if (step === 0) {
    if (!f.name.trim()) e.name = "Full name is required.";
    if (!f.gender) e.gender = "Please select gender.";
    if (!f.date_of_birth) e.date_of_birth = "Date of birth is required.";
  }
  if (step === 1) {
    if (!f.father_name.trim()) e.father_name = "Father's name is required.";
    if (!f.next_of_kin_name.trim()) e.next_of_kin_name = "Next of kin is required.";
  }
  if (step === 2) {
    if (!f.phone.trim()) e.phone = "Contact phone is required.";
  }
  if (step === 3) {
    if (!f.passport_no.trim()) e.passport_no = "Passport number is required.";
    if (f.passport_expiry_date && new Date(f.passport_expiry_date) < new Date()) {
      e.passport_expiry_date = "Passport has already expired.";
    }
  }
  return e;
}
