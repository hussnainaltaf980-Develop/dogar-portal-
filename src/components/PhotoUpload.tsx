import { useCallback, useRef, useState } from "react";
import { Camera, ImageIcon, Loader2, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

type Props = {
  value?: string | null;
  onChange: (dataUrl: string | null, file: File | null) => void;
  label?: string;
  hint?: string;
  aspect?: "square" | "portrait";
  className?: string;
  maxMB?: number;
};

export function PhotoUpload({
  value,
  onChange,
  label = "Candidate photo",
  hint = "PNG or JPG, up to 5 MB. A clear, front-facing passport-style photo works best.",
  aspect = "portrait",
  className,
  maxMB = 5,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [drag, setDrag] = useState(false);

  const handleFile = useCallback(
    (file: File | null) => {
      if (!file) return;
      if (!file.type.startsWith("image/")) {
        toast.error("Please choose an image file (PNG or JPG).");
        return;
      }
      if (file.size > maxMB * 1024 * 1024) {
        toast.error(`Image is too large. Max ${maxMB} MB.`);
        return;
      }
      setLoading(true);
      setProgress(10);
      const reader = new FileReader();
      reader.onprogress = (e) => {
        if (e.lengthComputable) setProgress(Math.min(90, (e.loaded / e.total) * 100));
      };
      reader.onload = () => {
        setProgress(100);
        onChange(reader.result as string, file);
        setTimeout(() => {
          setLoading(false);
          setProgress(0);
        }, 250);
      };
      reader.onerror = () => {
        toast.error("Could not read image.");
        setLoading(false);
        setProgress(0);
      };
      reader.readAsDataURL(file);
    },
    [maxMB, onChange]
  );

  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex items-baseline justify-between">
        <label className="text-sm font-medium">{label}</label>
        {value && (
          <button
            type="button"
            onClick={() => onChange(null, null)}
            className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-destructive"
          >
            <X className="h-3 w-3" /> Remove
          </button>
        )}
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          handleFile(e.dataTransfer.files?.[0] ?? null);
        }}
        onClick={() => inputRef.current?.click()}
        className={cn(
          "group relative flex cursor-pointer flex-col items-center justify-center overflow-hidden rounded-xl border-2 border-dashed bg-muted/30 text-center transition-all",
          aspect === "portrait" ? "aspect-[3/4]" : "aspect-square",
          drag ? "border-primary bg-primary/5" : "border-border hover:border-primary/60 hover:bg-muted/50",
          value && "border-solid border-border"
        )}
      >
        {value ? (
          <>
            <img
              src={value}
              alt="Preview"
              className="absolute inset-0 h-full w-full object-cover"
              draggable={false}
            />
            <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-2 bg-gradient-to-t from-black/70 via-black/30 to-transparent p-3 opacity-0 transition-opacity group-hover:opacity-100">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={(e) => {
                  e.stopPropagation();
                  inputRef.current?.click();
                }}
              >
                <Camera className="h-3.5 w-3.5" /> Replace
              </Button>
            </div>
          </>
        ) : (
          <div className="flex flex-col items-center gap-2 px-6 py-8">
            <div className="grid h-11 w-11 place-items-center rounded-full bg-primary/10 text-primary">
              {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImageIcon className="h-5 w-5" />}
            </div>
            <div className="text-sm font-medium text-foreground">
              {loading ? "Uploading…" : "Click or drop an image here"}
            </div>
            <div className="text-xs text-muted-foreground">{hint}</div>
            {!loading && (
              <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-primary/10 px-3 py-1 text-[11px] font-medium text-primary">
                <Upload className="h-3 w-3" /> Choose file
              </div>
            )}
          </div>
        )}

        {loading && (
          <div className="absolute inset-x-0 bottom-0 h-1 overflow-hidden bg-black/10">
            <div
              className="h-full bg-primary transition-all"
              style={{ width: `${progress}%` }}
            />
          </div>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => handleFile(e.target.files?.[0] ?? null)}
      />
    </div>
  );
}
