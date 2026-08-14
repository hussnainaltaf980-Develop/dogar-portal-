/**
 * Demand letterhead documents — the 5 permission documents that the reference
 * portal prints for a demand file, rebuilt client-side as self-contained HTML
 * rendered on the REAL company letterhead (public/letterhead/dogar_letterhead.jpg).
 *
 * Layout matches the reference letterhead_renderer.py:
 *   A4 portrait 210×297mm, content box inset top 46mm / bottom 30mm / sides 22mm
 *   (clears the printed header, side border and bilingual footer strip).
 *
 * The documents: Demand Letter, Undertaking (Demand), Undertaking (Visa Genuine),
 * Undertaking (Clauses I-IV), Permission Application — plus a full packet.
 */

import { printInFrame } from "@/lib/printFrame";

export type DemandTrade = {
  visa_category_name?: string | null;
  quantity?: number | null;
  salary?: number | null;
};

export type DemandDoc = {
  file_number?: string | null;
  sponsor_name?: string | null;
  sponsor_name_arabic?: string | null;
  sponsor_address?: string | null;
  sponsor_phone?: string | null;
  visa_number?: string | null;
  permission_no?: string | null;
  permission_date?: string | null;
  country?: string | null;
  receiving_date?: string | null;
  client_name?: string | null;
  trades?: DemandTrade[];
};

export type DemandLetterKey =
  | "demand_letter"
  | "demand_undertaking"
  | "visa_undertaking"
  | "roman_undertaking"
  | "permission_request";

export const DEMAND_DOCUMENTS: { key: DemandLetterKey; name: string; description: string }[] = [
  { key: "demand_letter", name: "Demand Letter", description: "M/s. sponsor authorisation — trades table & period of contract" },
  { key: "demand_undertaking", name: "Undertaking (Demand)", description: "OEPL undertaking with categories & fringe benefits" },
  { key: "visa_undertaking", name: "Undertaking (Visa Genuine)", description: "Visa-genuine undertaking, four numbered clauses" },
  { key: "roman_undertaking", name: "Undertaking (Clauses I-IV)", description: "Roman-numeral undertaking clauses" },
  { key: "permission_request", name: "Permission Application", description: "Cover letter to The Protector of Emigrants" },
];

const LETTERHEAD_URL = "/letterhead/dogar_letterhead.jpg";
const ATTORNEY = "GHAZANFAR MANZOOR DOGAR";
const COMPANY = "DOGAR TRADING CORPORATION";
const OEPL = "1338/SKT";

const h = (v: unknown): string =>
  v === null || v === undefined ? "" : String(v)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const money = (n?: number | null): string =>
  n === null || n === undefined || Number.isNaN(Number(n)) ? "" : `SAR ${Number(n).toLocaleString()}`;

const today = (): string => {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
};

function totalQty(trades: DemandTrade[]): number {
  return trades.reduce((s, t) => s + (Number(t.quantity) || 0), 0);
}

/** Shared A4-on-letterhead page CSS (mirrors letterhead_renderer _BASE_STYLES). */
const BASE_STYLES = `
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  html, body { margin:0; padding:0; background:#525659; font-family:"Times New Roman", Times, serif; color:#0f172a; }
  @page { size: A4 portrait; margin: 0; }
  .toolbar{ position:sticky; top:0; z-index:100; background:#1f2937; color:#fff; padding:10px 16px;
    display:flex; align-items:center; justify-content:space-between; box-shadow:0 2px 8px rgba(0,0,0,.35);
    font-family: ui-sans-serif, system-ui, sans-serif; }
  .toolbar h1{ font-size:14px; margin:0; font-weight:600; }
  .toolbar .sub{ font-size:11px; color:#cbd5e1; margin-top:2px; }
  .toolbar .btns{ display:flex; gap:8px; }
  .toolbar button{ background:#2563eb; color:#fff; border:0; padding:8px 18px; border-radius:4px;
    cursor:pointer; font-size:13px; font-weight:600; }
  .toolbar button.secondary{ background:#475569; }
  @media print { .toolbar{ display:none !important; } body{ background:#fff; } }
  .sheet{ position:relative; width:210mm; height:297mm; margin:18px auto; background:#fff;
    box-shadow:0 4px 18px rgba(0,0,0,.35); overflow:hidden; page-break-after:always; }
  .sheet:last-child{ page-break-after:auto; }
  .sheet .bg{ position:absolute; inset:0; width:100%; height:100%; object-fit:fill; user-select:none; pointer-events:none; }
  .sheet .content{ position:absolute; top:46mm; bottom:30mm; left:22mm; right:22mm; overflow:hidden; }
  .letter{ font-size:11.5pt; line-height:1.45; }
  .letter h1{ font-size:13pt; font-weight:700; text-align:center; margin:0 0 10px; text-decoration:underline; }
  .letter p{ margin:6px 0; text-align:justify; }
  .letter .meta-row{ display:flex; justify-content:space-between; margin-bottom:14px; font-size:11pt; }
  .letter u{ text-underline-offset: 2px; }
  .letter table.data{ width:100%; border-collapse:collapse; margin:6px 0 12px; font-size:10.5pt; }
  .letter table.data th, .letter table.data td{ border:1px solid #000; padding:4px 6px; vertical-align:middle; }
  .letter table.data th{ background:#f5f5f5; text-align:center; font-weight:700; }
  .letter table.data td.c{ text-align:center; }
  .letter ol{ margin:6px 0; padding-left:22px; } .letter ol li{ margin:6px 0; text-align:justify; }
`;

/** One A4 sheet with the letterhead as the background image. */
function sheet(inner: string): string {
  return `<section class="sheet"><img class="bg" src="${LETTERHEAD_URL}" alt=""><div class="content letter">${inner}</div></section>`;
}

function signatureBlock(): string {
  return `<div style="margin-top:40px; display:flex; justify-content:space-between; align-items:flex-end;">
    <div>Date <u>&nbsp;&nbsp;${h(today())}&nbsp;&nbsp;</u></div>
    <div style="text-align:center; font-weight:700;">
      <div style="height:26px;"></div>ATTORNEY<br>(${h(ATTORNEY)})
    </div></div>`;
}

// ---------------------------------------------------------------- Documents

function demandLetter(d: DemandDoc): string {
  const trades = d.trades ?? [];
  const rows = trades.length
    ? trades.map((t) => `<tr><td>${h(t.visa_category_name)}</td><td class="c">${h(t.quantity)}</td><td class="c">${h(money(t.salary))}</td></tr>`).join("")
    : `<tr><td colspan="3" class="c" style="color:#64748b;">— no trades on this demand —</td></tr>`;
  const visaBlurb = d.visa_number
    ? `Visa No <b>${h(d.visa_number)}</b>`
    : `Visa No <u>____________</u> Dated <u>____________</u>`;
  return sheet(`
    <h1>DEMAND LETTER</h1>
    <p style="text-align:center; font-style:italic; margin-top:-4px; margin-bottom:12px;">According to the instruction from our principal</p>
    <p>M/s. <b>${h(d.sponsor_name)}</b>${d.sponsor_address ? " , " + h(d.sponsor_address) : ""}${d.country ? ", " + h(d.country) : ""}.
      We are authorized to recruit the personnel for following categories against ${visaBlurb} on his behalf. Terms &amp; Conditions are given below:-</p>
    <table class="data" style="margin-top:10px;">
      <thead><tr><th style="width:50%">TRADE</th><th style="width:25%">NO OF VACANCIES</th><th style="width:25%">SALARY PER MONTH</th></tr></thead>
      <tbody>${rows}<tr><td class="c"><b>Total</b></td><td class="c"><b>${totalQty(trades)}</b></td><td></td></tr></tbody>
    </table>
    <p style="margin-top:14px;">The employer shall provide free food, free accommodation, free medical and free transportation as per the labour law of the country.</p>
    <p style="margin-top:18px; font-weight:700; text-decoration:underline;">PERIOD OF CONTRACT: TWO YEARS</p>
    ${signatureBlock()}`);
}

function demandUndertaking(d: DemandDoc): string {
  const trades = d.trades ?? [];
  const rows = trades.length
    ? trades.map((t, i) => `<tr><td class="c">${i + 1}</td><td>${h(t.visa_category_name)}</td><td class="c">${h(t.quantity)}</td><td class="c">${h(money(t.salary))}</td><td class="c">2 Years</td></tr>`).join("")
    : `<tr><td colspan="5" class="c" style="color:#64748b;">— no trades —</td></tr>`;
  return sheet(`
    <h1>UNDERTAKING</h1>
    <div class="meta-row" style="margin-top:10px;"><div><b>FILE NO.</b> ${h(d.file_number) || "_______________"}</div><div><b>DATED:</b> ${h(today())}</div></div>
    <p style="margin-top:14px;">WE M/S. <u><b>${COMPANY}</b></u> OEPL/NO. <u><b>${OEPL}</b></u> solemnly affirm that
      M/S. <u><b>${h(d.sponsor_name) || "________________"}</b></u> vide sikka wakala/khitab Letter No.
      <u><b>${h(d.visa_number) || "____________"}</b></u> have authorized us to recruit workers and arrange their departure to the employer.</p>
    <p>We further confirm and stand guarantee that the employer is in need of workers in the following categories and shall provide the salary and fringe benefits as detailed below.</p>
    <table class="data" style="margin-top:10px;">
      <thead><tr><th style="width:8%">SR#</th><th style="width:40%">Category</th><th style="width:16%">Number Required</th><th style="width:18%">Salary</th><th style="width:18%">Contract Period</th></tr></thead>
      <tbody>${rows}</tbody></table>
    <p style="margin-top:12px;"><b>Other fringe benefits:</b> Free food, free accommodation, free medical treatment and free transportation as per the labour law of the country.</p>
    ${signatureBlock()}`);
}

function visaUndertaking(d: DemandDoc): string {
  return sheet(`
    <h1>UNDERTAKING</h1>
    <div class="meta-row" style="margin-top:10px;"><div><b>FILE NO.</b> ${h(d.file_number) || "_______________"}</div><div><b>DATED:</b> ${h(today())}</div></div>
    <p style="margin-top:12px;">We, M/S. <u><b>${COMPANY}</b></u> OEPL No. <u><b>${OEPL}</b></u>, hereby solemnly affirm and undertake in respect of the visa(s) issued by
      M/S. <u><b>${h(d.sponsor_name) || "________________"}</b></u>, Visa No. <u><b>${h(d.visa_number) || "____________"}</b></u> as under:</p>
    <ol>
      <li>That the above visa(s) is/are genuine and has/have been verified from the concerned Embassy.</li>
      <li>That the workers shall be sent against the genuine job order of the said employer only.</li>
      <li>That no worker shall be charged more than the government-notified service charges.</li>
      <li>That we shall be responsible for the genuineness of the visa and the terms of employment offered to the workers.</li>
    </ol>
    ${signatureBlock()}`);
}

function romanUndertaking(d: DemandDoc): string {
  return sheet(`
    <h1>UNDERTAKING</h1>
    <div class="meta-row" style="margin-top:10px;"><div><b>FILE NO.</b> ${h(d.file_number) || "_______________"}</div><div><b>DATED:</b> ${h(today())}</div></div>
    <p style="margin-top:12px;">We, M/S. <u><b>${COMPANY}</b></u>, OEPL No. <u><b>${OEPL}</b></u>, in respect of the demand of
      M/S. <u><b>${h(d.sponsor_name) || "________________"}</b></u> undertake as follows:</p>
    <ol style="list-style-type:upper-roman;">
      <li>That all the documents submitted with this demand are true and correct to the best of our knowledge.</li>
      <li>That the recruitment shall be carried out strictly in accordance with the Emigration Ordinance 1979 and Rules 1979.</li>
      <li>That we shall provide protector clearance to every worker before departure.</li>
      <li>That in case of any misrepresentation, we shall be liable to action under the law.</li>
    </ol>
    ${signatureBlock()}`);
}

function permissionRequest(d: DemandDoc): string {
  const trades = d.trades ?? [];
  const cats = trades.length ? trades.map((t) => `${h(t.visa_category_name)} (${h(t.quantity)})`).join(", ") : "the categories mentioned in the demand";
  return sheet(`
    <h1>APPLICATION FOR PERMISSION</h1>
    <p style="margin-top:10px;">To,<br>The Protector of Emigrants,<br>Bureau of Emigration &amp; Overseas Employment.</p>
    <p style="margin-top:10px;"><b>Subject:&nbsp;</b> Permission to recruit workers against demand of M/S. <b>${h(d.sponsor_name) || "________________"}</b>${d.country ? ", " + h(d.country) : ""}.</p>
    <p>Respected Sir,</p>
    <p>We, M/S. <u><b>${COMPANY}</b></u>, holding OEPL No. <u><b>${OEPL}</b></u>, are authorized to recruit workers on behalf of the above-named employer against
      Visa No. <u><b>${h(d.visa_number) || "____________"}</b></u> (File No. <b>${h(d.file_number) || "______"}</b>).</p>
    <p>It is requested that permission may kindly be granted to process and depart the workers for the following categories: <b>${cats}</b>.</p>
    <p>The demand documents, visa and undertaking are attached herewith for your kind perusal and necessary action.</p>
    <p style="margin-top:14px;">Thanking you,</p>
    ${signatureBlock()}`);
}

const RENDERERS: Record<DemandLetterKey, (d: DemandDoc) => string> = {
  demand_letter: demandLetter,
  demand_undertaking: demandUndertaking,
  visa_undertaking: visaUndertaking,
  roman_undertaking: romanUndertaking,
  permission_request: permissionRequest,
};

/** Full self-contained HTML document (toolbar + one or more letterhead sheets). */
export function renderDemandDocument(
  keys: DemandLetterKey | DemandLetterKey[],
  data: DemandDoc,
): string {
  const list = Array.isArray(keys) ? keys : [keys];
  const sheets = list.map((k) => RENDERERS[k](data)).join("\n");
  const title = list.length > 1
    ? "Permission Packet"
    : DEMAND_DOCUMENTS.find((x) => x.key === list[0])?.name ?? "Document";
  const sub = `${data.sponsor_name || "Demand"} · File ${data.file_number || "—"}`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${h(title)} · ${COMPANY}</title>
    <style>${BASE_STYLES}</style></head><body>
    <div class="toolbar"><div><h1>${h(title)}</h1><div class="sub">${h(sub)}</div></div>
      <div class="btns"><button onclick="window.print()">🖨 Print</button>
      <button class="secondary" onclick="window.close()">Close</button></div></div>
    ${sheets}
    <script>window.addEventListener('load',function(){setTimeout(function(){try{window.focus()}catch(e){}},300)});</script>
    </body></html>`;
}

/** Print a rendered document in a hidden frame without leaving the demand page. */
export function openDemandDocument(keys: DemandLetterKey | DemandLetterKey[], data: DemandDoc): void {
  printInFrame(renderDemandDocument(keys, data));
}
