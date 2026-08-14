import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

type Step = { id: string; title: string; description?: string };

export function Stepper({
  steps,
  current,
  onJump,
}: {
  steps: Step[];
  current: number;
  onJump?: (index: number) => void;
}) {
  return (
    <ol className="grid gap-3 md:grid-cols-5">
      {steps.map((s, i) => {
        const state = i < current ? "done" : i === current ? "active" : "todo";
        const clickable = onJump && i <= current;
        return (
          <li key={s.id}>
            <button
              type="button"
              disabled={!clickable}
              onClick={() => clickable && onJump?.(i)}
              className={cn(
                "flex w-full items-start gap-3 rounded-xl border bg-card p-3 text-left transition-all",
                state === "active" && "border-primary shadow-sm ring-2 ring-primary/20",
                state === "done" && "border-primary/30 bg-primary/5",
                state === "todo" && "opacity-70",
                clickable && "hover:border-primary/60"
              )}
            >
              <span
                className={cn(
                  "mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-semibold",
                  state === "done" && "bg-primary text-primary-foreground",
                  state === "active" && "bg-primary text-primary-foreground",
                  state === "todo" && "bg-muted text-muted-foreground"
                )}
              >
                {state === "done" ? <Check className="h-3.5 w-3.5" /> : i + 1}
              </span>
              <div className="min-w-0">
                <div className="text-sm font-semibold leading-tight text-foreground">{s.title}</div>
                {s.description && (
                  <div className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                    {s.description}
                  </div>
                )}
              </div>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
