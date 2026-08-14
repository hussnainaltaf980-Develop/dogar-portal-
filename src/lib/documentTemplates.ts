/**
 * Document coordinate-overlay engine.
 *
 * Each template is a scanned government form image. Fields are positioned in
 * PERCENT of the image box (x/y from top-left), so the overlay stays aligned
 * at any render size — screen preview or print.
 */

export type TokenKey =
  | "candidate.name"
  | "candidate.name_arabic"
  | "candidate.father_name"
  | "candidate.mother_name"
  | "candidate.gender"
  | "candidate.marital_status"
  | "candidate.religion"
  | "candidate.date_of_birth"
  | "candidate.place_of_birth"
  | "candidate.nationality"
  | "candidate.qualification"
  | "candidate.phone"
  | "candidate.address"
  | "candidate.district"
  | "candidate.province"
  | "candidate.passport_no"
  | "candidate.passport_issue_date"
  | "candidate.passport_expiry_date"
  | "candidate.passport_issue_place"
  | "candidate.cnic"
  | "candidate.nicop"
  | "candidate.embassy"
  | "candidate.visa_form"
  | "candidate.bataq_no"
  | "candidate.next_of_kin_name"
  | "candidate.next_of_kin_relation"
  | "candidate.photo"
  | "file.file_number"
  | "file.position_title"
  | "file.permission_no"
  | "file.visa_number"
  | "client.name"
  | "oep.name"
  | "oep.license"
  | "amount.figures"
  | "amount.words"
  | "today";

export type TemplateField = {
  token: TokenKey;
  label: string;
  /** percent of width / height, from the top-left of the image */
  x: number;
  y: number;
  /** font size in percent of image width (scales with the page) */
  size?: number;
  align?: "left" | "center";
  uppercase?: boolean;
  /** photo box size, percent of width/height */
  w?: number;
  h?: number;
  /** Existing fields omit this and remain text fields. */
  kind?: "text" | "photo" | "barcode";
  /** Barcode symbology is fixed to Code 39 for the supplied reference format. */
  barcodeFormat?: "CODE39";
};

export type DocTemplate = {
  id: string;
  name: string;
  description: string;
  image: string;
  fields: TemplateField[];
};

const T = (
  token: TokenKey,
  label: string,
  x: number,
  y: number,
  extra: Partial<TemplateField> = {},
): TemplateField => ({ token, label, x, y, size: 1.6, ...extra });

/* ------------------------------------------------------------------ *
 * Field blocks traced against the REAL scanned Dogar Trading forms
 * (public/forms-real/*.jpg). Coordinates are PERCENT of the image box.
 * ------------------------------------------------------------------ */

/** Bureau of Emigration Emigrant/Employee Registration Form (OEPE-RF-02) — page 1. */
const oepRegistrationBlock: TemplateField[] = [
  T("candidate.photo", "Photo", 84, 9.5, { w: 11, h: 6.5 }),
  T("today", "Date", 26, 13, { size: 1.3 }),
  T("oep.name", "Name of OEP", 26, 17, { size: 1.3 }),
  T("oep.license", "Licence No", 26, 19, { size: 1.3 }),
  T("file.permission_no", "Permission No", 26, 22, { size: 1.3, uppercase: true }),
  T("candidate.name", "Name", 26, 27, { size: 1.4, uppercase: true }),
  T("candidate.father_name", "Father's name", 26, 32, { size: 1.4 }),
  T("candidate.cnic", "CNIC No", 26, 35, { size: 1.4 }),
  T("candidate.gender", "Gender", 26, 38, { size: 1.3 }),
  T("candidate.phone", "Cell No", 26, 42, { size: 1.3 }),
  T("candidate.address", "Address", 26, 48, { size: 1.25 }),
  T("candidate.district", "City", 26, 53, { size: 1.3 }),
  T("candidate.district", "District of Domicile", 69, 53, { size: 1.3 }),
  T("candidate.province", "Province", 26, 56, { size: 1.3 }),
  T("candidate.qualification", "Qualification", 26, 61, { size: 1.3 }),
  T("candidate.passport_no", "Passport No", 26, 65, { size: 1.4, uppercase: true }),
  T("candidate.passport_issue_place", "Place of Issue", 26, 68, { size: 1.3 }),
  T("candidate.passport_issue_date", "Date of Issue", 69, 68, { size: 1.3 }),
  T("candidate.next_of_kin_name", "Name of Nominee", 26, 73, { size: 1.3 }),
  T("candidate.next_of_kin_relation", "Relationship", 26, 79, { size: 1.3 }),
];

/** Arabic-English Visa Application (Regd No 1476) — saudi_visa_application.jpg. */
const saudiVisaBlock: TemplateField[] = [
  T("candidate.photo", "Photo", 2, 6, { w: 13, h: 13 }),
  T("candidate.name", "Full Name", 12, 20, { size: 1.35, uppercase: true }),
  T("candidate.mother_name", "Mother's name", 13, 22.5, { size: 1.3 }),
  T("candidate.date_of_birth", "Date of birth", 12, 25, { size: 1.3 }),
  T("candidate.place_of_birth", "Place of birth", 53, 25, { size: 1.3 }),
  T("candidate.nationality", "Present nationality", 58, 27.5, { size: 1.3 }),
  T("candidate.gender", "Sex", 12, 30, { size: 1.3 }),
  T("candidate.marital_status", "Marital status", 48, 30, { size: 1.3 }),
  T("candidate.religion", "Religion", 46, 32.5, { size: 1.3 }),
  T("candidate.passport_issue_place", "Place of issue", 11, 35, { size: 1.25 }),
  T("candidate.qualification", "Qualification", 28, 35, { size: 1.25 }),
  T("candidate.address", "Home address", 19, 37.5, { size: 1.2 }),
  T("candidate.passport_no", "Passport No", 65, 50, { size: 1.4, uppercase: true }),
  T("candidate.passport_issue_date", "Date of passport issue", 40, 51, { size: 1.25 }),
  T("candidate.passport_expiry_date", "Expiry date", 18, 52.5, { size: 1.25 }),
  T("client.name", "Name & address of company", 34, 76, { size: 1.3 }),
];

/** Royal Consulate General of Saudi Arabia visa form — visa_application_karachi_letterhead.jpg. */
const karachiVisaBlock: TemplateField[] = [
  T("candidate.photo", "Photo", 10, 30, { w: 17, h: 18 }),
  T("candidate.name", "Name in Full", 18, 51, { size: 1.35, uppercase: true }),
  T("candidate.father_name", "Father's Name", 18, 53, { size: 1.3 }),
  T("candidate.date_of_birth", "Place & Date of Birth", 22, 57, { size: 1.3 }),
  T("candidate.religion", "Religion", 15, 59.5, { size: 1.3 }),
  T("candidate.qualification", "Occupation", 58, 59.5, { size: 1.3 }),
  T("candidate.marital_status", "Marital Status", 18, 62, { size: 1.3 }),
  T("candidate.gender", "Sex", 52, 62, { size: 1.3 }),
  T("candidate.nationality", "Nationality", 15, 64.5, { size: 1.3 }),
  T("candidate.passport_no", "Passport No", 58, 64.5, { size: 1.4, uppercase: true }),
  T("candidate.passport_issue_date", "Date & Place of Issue", 22, 67, { size: 1.25 }),
  T("candidate.passport_expiry_date", "Passport Valid Upto", 21, 70, { size: 1.3 }),
  T("candidate.address", "Permanent Address", 21, 73, { size: 1.2 }),
  T("candidate.phone", "Phone No", 22, 75.5, { size: 1.3 }),
  T("client.name", "Sponsor's Name", 20, 84, { size: 1.3 }),
];

/** NBP specialized deposit slip (Bureau of Emigration) — two copies stacked. */
const nbpDepositBlock: TemplateField[] = [
  // Bank copy (top half)
  T("today", "Date", 65, 13.5, { size: 1.3 }),
  T("candidate.name", "Emigrant Name", 15, 19, { size: 1.35, uppercase: true }),
  T("candidate.cnic", "CNIC", 52, 19, { size: 1.3 }),
  T("candidate.phone", "Telephone / Mobile", 20, 22, { size: 1.3 }),
  T("oep.name", "Depositor Name", 75, 38, { size: 1.2 }),
  T("candidate.phone", "Depositor Contact", 80, 41, { size: 1.2 }),
  // Depositor copy (bottom half)
  T("today", "Date", 65, 63.5, { size: 1.3 }),
  T("candidate.name", "Emigrant Name", 15, 69, { size: 1.35, uppercase: true }),
  T("candidate.cnic", "CNIC", 52, 69, { size: 1.3 }),
  T("candidate.phone", "Telephone / Mobile", 20, 72, { size: 1.3 }),
  T("oep.name", "Depositor Name", 75, 88, { size: 1.2 }),
  T("candidate.phone", "Depositor Contact", 80, 91, { size: 1.2 }),
];

/** Allied Bank — Request for Issuance of Form-7 (Emigration Rules 1979). */
const alliedForm7Block: TemplateField[] = [
  T("today", "Date", 83, 9.5, { size: 1.3 }),
  T("oep.name", "Depositor Name", 19, 17, { size: 1.3 }),
  T("candidate.phone", "Depositor Contact Number", 19, 19, { size: 1.3 }),
  T("candidate.cnic", "Depositor ID Number", 55, 19, { size: 1.3 }),
  T("candidate.name", "Intending Emigrant Name", 19, 24, { size: 1.4, uppercase: true }),
  T("candidate.cnic", "Emigrant ID Number", 55, 26, { size: 1.3 }),
  T("candidate.passport_no", "Emigrant Passport Number", 65, 29.5, { size: 1.35, uppercase: true }),
  T("oep.name", "O.E.P. Name", 24, 35, { size: 1.3 }),
  T("oep.license", "O.E.P. License Number", 69, 38.5, { size: 1.3 }),
  T("amount.figures", "Amount in Figures", 31, 51, { size: 1.4 }),
  T("amount.words", "Amount in Words", 31, 53, { size: 1.25 }),
];

/** Form No. 32-A challan (cash into State/National Bank of Pakistan). */
const challan32aBlock: TemplateField[] = [
  T("oep.name", "By Whom Tendered", 5, 43, { size: 1.3 }),
  T("amount.words", "Total Amount in Words", 35, 74, { size: 1.3 }),
  T("today", "Date", 57, 76, { size: 1.3 }),
];

/** Reference-led barcode sheet. Its white A4 canvas has no scanned background,
 * but it uses the same percent-coordinate field model as scanned forms. */
const candidateBarcodeBlock: TemplateField[] = [
  T("candidate.name", "Candidate name", 8, 7, { size: 2.25, uppercase: true }),
  T("candidate.bataq_no", "Bataq barcode", 8, 12, { kind: "barcode", barcodeFormat: "CODE39", w: 54, h: 14 }),
  T("candidate.passport_no", "Passport barcode", 8, 34, { kind: "barcode", barcodeFormat: "CODE39", w: 54, h: 14 }),
];

export const DOC_TEMPLATES: DocTemplate[] = [
  {
    id: "oep-registration",
    name: "Emigrant Registration Form (OEPE-RF-02)",
    description: "Bureau of Emigration & Overseas Employment registration — candidate & demand-file data.",
    image: "/forms-real/oep_form_p1.jpg",
    fields: oepRegistrationBlock,
  },
  {
    id: "saudi-visa-application",
    name: "Visa Application (Regd 1476)",
    description: "Arabic-English visa application with passport, sponsor and personal details.",
    image: "/forms-real/saudi_visa_application.jpg",
    fields: saudiVisaBlock,
  },
  {
    id: "karachi-visa-application",
    name: "Royal Consulate Visa Application",
    description: "Royal Consulate General of Saudi Arabia (Karachi) visa application form.",
    image: "/forms-real/visa_application_karachi_letterhead.jpg",
    fields: karachiVisaBlock,
  },
  {
    id: "nbp-deposit-slip",
    name: "NBP Deposit Slip",
    description: "National Bank specialized deposit slip (Bureau of Emigration) — bank & depositor copies.",
    image: "/forms-real/nbp_deposit_slip.jpg",
    fields: nbpDepositBlock,
  },
  {
    id: "allied-form7",
    name: "Allied Bank — Form-7 Request",
    description: "Request for issuance of Form-7 under Emigration Rules 1979 with deposit amount.",
    image: "/forms-real/allied_bank_form7.jpg",
    fields: alliedForm7Block,
  },
  {
    id: "hbl-challan-32a",
    name: "Form 32-A Challan (HBL)",
    description: "Challan form for cash paid into State/National Bank of Pakistan (FSAs registration).",
    image: "/forms-real/hbl_form_32a.jpg",
    fields: challan32aBlock,
  },
  {
    id: "candidate-barcode-sheet",
    name: "Candidate Barcode Sheet",
    description: "Human-readable candidate Bataq and passport barcodes, based on the supplied barcode reference.",
    image: "",
    fields: candidateBarcodeBlock,
  },
];

export function getTemplate(id?: string | null): DocTemplate {
  return DOC_TEMPLATES.find((t) => t.id === id) ?? DOC_TEMPLATES[0];
}

/** ---- Token palette (grouped) used by the coordinate editor ---- */
export type TokenDef = { token: TokenKey; label: string };
export type TokenGroup = { group: string; tokens: TokenDef[] };

export const TOKEN_GROUPS: TokenGroup[] = [
  {
    group: "Candidate",
    tokens: [
      { token: "candidate.name", label: "Name (English)" },
      { token: "candidate.name_arabic", label: "Name (Arabic)" },
      { token: "candidate.father_name", label: "Father's name" },
      { token: "candidate.mother_name", label: "Mother's name" },
      { token: "candidate.gender", label: "Gender" },
      { token: "candidate.marital_status", label: "Marital status" },
      { token: "candidate.religion", label: "Religion" },
      { token: "candidate.date_of_birth", label: "Date of birth" },
      { token: "candidate.place_of_birth", label: "Place of birth" },
      { token: "candidate.nationality", label: "Nationality" },
      { token: "candidate.qualification", label: "Qualification" },
      { token: "candidate.phone", label: "Phone" },
      { token: "candidate.address", label: "Address" },
      { token: "candidate.district", label: "District" },
      { token: "candidate.province", label: "Province" },
      { token: "candidate.photo", label: "Photo" },
    ],
  },
  {
    group: "Passport & ID",
    tokens: [
      { token: "candidate.passport_no", label: "Passport no" },
      { token: "candidate.passport_issue_date", label: "Passport issue date" },
      { token: "candidate.passport_expiry_date", label: "Passport expiry" },
      { token: "candidate.passport_issue_place", label: "Passport issue place" },
      { token: "candidate.cnic", label: "CNIC" },
      { token: "candidate.nicop", label: "NICOP" },
      { token: "candidate.embassy", label: "Embassy" },
      { token: "candidate.visa_form", label: "Visa form" },
      { token: "candidate.bataq_no", label: "Bataq no." },
    ],
  },
  {
    group: "Next of Kin",
    tokens: [
      { token: "candidate.next_of_kin_name", label: "Next of kin name" },
      { token: "candidate.next_of_kin_relation", label: "Next of kin relation" },
    ],
  },
  {
    group: "Demand file & Sponsor",
    tokens: [
      { token: "file.file_number", label: "Demand file number" },
      { token: "file.position_title", label: "Position / trade" },
      { token: "file.permission_no", label: "Permission No" },
      { token: "file.visa_number", label: "Visa number" },
      { token: "client.name", label: "Sponsor / client" },
    ],
  },
  {
    group: "OEP / Agency",
    tokens: [
      { token: "oep.name", label: "OEP name" },
      { token: "oep.license", label: "OEP licence no" },
    ],
  },
  {
    group: "Payment",
    tokens: [
      { token: "amount.figures", label: "Amount (figures)" },
      { token: "amount.words", label: "Amount (words)" },
    ],
  },
  {
    group: "System",
    tokens: [{ token: "today", label: "Today's date" }],
  },
];

export const TOKEN_LABELS: Record<string, string> = Object.fromEntries(
  TOKEN_GROUPS.flatMap((g) => g.tokens.map((t) => [t.token, t.label])),
);

export type OverlayData = {
  candidate?: Record<string, unknown> | null;
  file?: {
    file_number?: string | null;
    position_title?: string | null;
    permission_no?: string | null;
    visa_number?: string | null;
  } | null;
  client?: { name?: string | null } | null;
  /** OEP / agency constants — defaults to Dogar Trading Corporation. */
  oep?: { name?: string | null; license?: string | null } | null;
  /** Deposit / challan amount fields. */
  amount?: { figures?: string | null; words?: string | null } | null;
};

/** Fixed agency identity used on government / bank forms. */
const OEP_DEFAULTS = {
  name: "DOGAR TRADING CORPORATION",
  license: "1338/SKT",
};

export function resolveToken(token: TokenKey, data: OverlayData): string {
  if (token === "today") return new Date().toLocaleDateString("en-GB");
  if (token === "candidate.photo") {
    const v = (data.candidate as Record<string, unknown> | null | undefined)?.["photo_url"];
    return v ? String(v) : "";
  }
  if (token === "oep.name") return String(data.oep?.name ?? OEP_DEFAULTS.name);
  if (token === "oep.license") return String(data.oep?.license ?? OEP_DEFAULTS.license);

  const [scope, key] = token.split(".") as [keyof OverlayData, string];
  const src = data[scope] as Record<string, unknown> | null | undefined;
  const v = src?.[key];
  if (v === null || v === undefined || v === "") return "";
  return String(v);
}
