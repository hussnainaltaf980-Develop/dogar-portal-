let fallbackSequence = 0;

function openBlobFallback(html: string): void {
  const blob = new Blob([html], { type: "text/html" });
  const url = URL.createObjectURL(blob);
  const popup = window.open(url, "_blank", "noopener,noreferrer");
  if (!popup) {
    URL.revokeObjectURL(url);
    return;
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * Print a self-contained HTML document without navigating the application.
 * A single hidden iframe is reused so repeated prints do not leave tabs behind.
 */
export function printInFrame(html: string): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;

  const id = "dogar-print-frame";
  let frame = document.getElementById(id) as HTMLIFrameElement | null;
  if (!frame) {
    frame = document.createElement("iframe");
    frame.id = id;
    frame.title = "Dogar print preview";
    frame.setAttribute("aria-hidden", "true");
    Object.assign(frame.style, {
      position: "fixed",
      width: "1px",
      height: "1px",
      border: "0",
      opacity: "0",
      pointerEvents: "none",
      left: "-10000px",
      top: "-10000px",
    });
    document.body.appendChild(frame);
  }

  const sequence = ++fallbackSequence;
  let printed = false;
  let scheduled = false;
  const print = () => {
    if (printed || scheduled || sequence !== fallbackSequence) return;
    scheduled = true;
    window.setTimeout(() => {
      if (printed || sequence !== fallbackSequence) return;
      try {
        const child = frame?.contentWindow;
        if (!child) throw new Error("Print frame is unavailable");
        printed = true;
        child.focus();
        child.print();
      } catch {
        printed = true;
        openBlobFallback(html);
      }
    }, 400);
  };

  frame.onload = print;
  try {
    frame.srcdoc = html;
    // Chromium fires onload for srcdoc; this fallback handles engines that do not.
    window.setTimeout(() => {
      if (!printed && frame?.contentDocument?.readyState === "complete") print();
    }, 150);
    window.setTimeout(() => {
      if (!printed) {
        printed = true;
        openBlobFallback(html);
      }
    }, 2500);
  } catch {
    printed = true;
    openBlobFallback(html);
  }
}
