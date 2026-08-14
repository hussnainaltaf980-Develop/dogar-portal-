/**
 * A tiny deterministic Code 39 renderer used for candidate barcode sheets.
 * It accepts only the Code 39 character set and always prints the normalized
 * value below the bars, so an operator can work from a paper copy even when a
 * scanner is unavailable.
 */
const CODE39: Record<string, string> = {
  "0": "nnnwwnwnn", "1": "wnnwnnnnw", "2": "nnwwnnnnw", "3": "wnwwnnnnn",
  "4": "nnnwwnnnw", "5": "wnnwwnnnn", "6": "nnwwwnnnn", "7": "nnnwnnwnw",
  "8": "wnnwnnwnn", "9": "nnwwnnwnn", A: "wnnnnwnnw", B: "nnwnnwnnw",
  C: "wnwnnwnnn", D: "nnnnwwnnw", E: "wnnnwwnnn", F: "nnwnwwnnn", G: "nnnnnwwnw",
  H: "wnnnnwwnn", I: "nnwnnwwnn", J: "nnnnwwwnn", K: "wnnnnnnww", L: "nnwnnnnww",
  M: "wnwnnnnwn", N: "nnnnwnnww", O: "wnnnwnnwn", P: "nnwnwnnwn", Q: "nnnnnnwww",
  R: "wnnnnnwwn", S: "nnwnnnwwn", T: "nnnnwnwwn", U: "wwnnnnnnw", V: "nwwnnnnnw",
  W: "wwwnnnnnn", X: "nwnnwnnnw", Y: "wwnnwnnnn", Z: "nwwnwnnnn", "-": "nwnnnnwnw",
  ".": "wwnnnnwnn", " ": "nwwnnnwnn", "$": "nwnwnwnnn", "/": "nwnwnnnwn",
  "+": "nwnnnwnwn", "%": "nnnwnwnwn", "*": "nwnnwnwnn",
};

export function barcodeValue(value: unknown, fallback = "DGR-UNASSIGNED"): string {
  const normalized = String(value ?? "").toUpperCase().replace(/[^0-9A-Z. \-$/+%]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  return normalized || fallback;
}

export function candidateBarcodeFallback(candidate: Record<string, unknown> | null | undefined): string {
  const raw = String(candidate?.bataq_no ?? candidate?.passport_no ?? candidate?.cnic ?? candidate?.id ?? "");
  return barcodeValue(raw, "DGR-UNASSIGNED");
}

export function barcodeSvgMarkup(value: unknown, options: { width?: number; height?: number; label?: string } = {}): string {
  const label = barcodeValue(value);
  const encoded = `*${label}*`;
  const modules: Array<{ wide: boolean; bar: boolean }> = [];
  for (const char of encoded) {
    const pattern = CODE39[char] ?? CODE39["-"];
    for (let index = 0; index < pattern.length; index += 1) modules.push({ wide: pattern[index] === "w", bar: index % 2 === 0 });
    modules.push({ wide: false, bar: false });
  }
  const quiet = 12;
  const total = modules.reduce((sum, module) => sum + (module.wide ? 3 : 1), quiet * 2);
  const width = Math.max(options.width ?? 420, 180);
  const height = Math.max(options.height ?? 112, 70);
  const barHeight = height - 26;
  const scale = width / total;
  let x = quiet * scale;
  let bars = "";
  for (const module of modules) {
    const w = (module.wide ? 3 : 1) * scale;
    if (module.bar) bars += `<rect x="${x.toFixed(2)}" y="2" width="${w.toFixed(2)}" height="${barHeight}" fill="#000"/>`;
    x += w;
  }
  const text = (options.label ?? `* ${label} *`).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Barcode ${text}" preserveAspectRatio="none"><rect width="100%" height="100%" fill="#fff"/>${bars}<text x="${width / 2}" y="${height - 7}" text-anchor="middle" font-family="monospace" font-size="13" letter-spacing="2" fill="#000">${text}</text></svg>`;
}
