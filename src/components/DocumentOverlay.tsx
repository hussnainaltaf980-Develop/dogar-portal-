import { cn } from "@/lib/utils";
import { resolveToken, type DocTemplate, type OverlayData } from "@/lib/documentTemplates";
import { barcodeSvgMarkup, candidateBarcodeFallback } from "@/lib/barcode";

/**
 * Renders a scanned form image with data tokens absolutely positioned by
 * percentage coordinates, so the overlay stays aligned at any size.
 */
export function DocumentOverlay({
  template,
  data,
  showGuides = false,
  className,
}: {
  template: DocTemplate;
  data: OverlayData;
  showGuides?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "relative w-full overflow-hidden rounded-lg border bg-white shadow-sm [container-type:inline-size]",
        className
      )}
    >
      {template.image ? <img src={template.image} alt={template.name} className="block w-full select-none" draggable={false} /> : <div className="w-full bg-white" style={{ aspectRatio: "210 / 297" }} aria-label={`${template.name} white page`} />}
      <div className="absolute inset-0">
        {template.fields.map((f, i) => {
          const isPhoto = f.kind === "photo" || f.token === "candidate.photo";
          const isBarcode = f.kind === "barcode";
          const value = isPhoto ? resolveToken("candidate.photo", data) : resolveToken(f.token, data);
          if (isPhoto) {
            return (
              <div
                key={`${f.token}-${i}`}
                className={cn(
                  "absolute overflow-hidden",
                  showGuides && "outline outline-1 outline-dashed outline-primary/60"
                )}
                style={{
                  left: `${f.x}%`,
                  top: `${f.y}%`,
                  width: `${f.w ?? 15}%`,
                  height: `${f.h ?? 18}%`,
                }}
              >
                {value ? (
                  <img src={value} alt="Candidate" className="h-full w-full object-cover" />
                ) : showGuides ? (
                  <div className="grid h-full w-full place-items-center bg-primary/5 text-[8px] text-primary">
                    photo
                  </div>
                ) : null}
              </div>
            );
          }
          if (isBarcode) {
            const barcodeValue = value || candidateBarcodeFallback(data.candidate);
            return <div key={`${f.token}-${i}`} className={cn("absolute bg-white", showGuides && "outline outline-1 outline-dashed outline-primary/60")} style={{ left: `${f.x}%`, top: `${f.y}%`, width: `${f.w ?? 52}%`, height: `${f.h ?? 14}%` }} dangerouslySetInnerHTML={{ __html: barcodeSvgMarkup(barcodeValue, { label: `* ${barcodeValue} *` }) }} />;
          }
          return (
            <span
              key={`${f.token}-${i}`}
              title={`{{${f.token}}}`}
              className={cn(
                "absolute whitespace-pre font-medium leading-none text-black",
                f.align === "center" && "-translate-x-1/2",
                showGuides && "bg-primary/10 outline outline-1 outline-dashed outline-primary/50"
              )}
              style={{
                left: `${f.x}%`,
                top: `${f.y}%`,
                fontSize: `${f.size ?? 1.6}cqw`,
                textTransform: f.uppercase ? "uppercase" : undefined,
              }}
            >
              {value || (showGuides ? `{{${f.token}}}` : "")}
            </span>
          );
        })}
      </div>
    </div>
  );
}
