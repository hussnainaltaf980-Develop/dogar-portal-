# Reference Refinement Verification

## Live browser checks

The rebuilt local Dogar portal loaded successfully as the authenticated Administrator. The shared Dogar identity, original left navigation, recruitment counts, quick actions, and role-aware controls remain intact.

The Demand Files screen rendered the preserved newest-first, server-paginated list at **25 rows per page** with **2,298 files** and **92 pages**. It now exposes the requested **Embassy** column alongside File No., Date, Client, Sponsor, Visa No., Country, and Status, while retaining the original Dogar list styling and direct navigation into each demand file. The **New Demand File** action is available to the Administrator for the server-allocated workflow.

The New Demand File dialog opened without submission and displayed server-generated file number **8235** as non-editable. It grouped the required Client, Receiving Date, Sponsor Name, Country, Embassy, and Visa Number fields with optional permission and sponsor-contact details. The tenant-scoped Embassy selector contained Islamabad (**ISB**) and Karachi (**KHI**) entries, alongside the other seeded reference offices. The dialog was cancelled without changing a Dogar record.

The Candidates screen retained **2,705 candidates**, newest-first ordering, and **25-row server pagination** across **109 pages**. It now visibly includes the requested **Embassy**, **Visa Form**, and **Bataq No.** columns. Legacy rows correctly show an em dash until they receive those new workflow values rather than fabricating data.

Demand File **7162** loaded in the new spacious Overview tab with its original counts—**1 trade, 1 position, 0 assigned, 1 available**—and complete non-collapsed file/sponsor/visa context. The new tab strip exposes **Overview**, **Trades & Candidates**, and **Documents** while retaining the existing Client → Demand navigation.

The **Trades & Candidates** tab preserved the capacity rule for File 7162’s Blacksmith trade: it shows **1 available**, **0 of 1 assigned**, and exposes the administrator’s contextual **Assign candidate** action. The **Documents** tab keeps the five permission-document controls and the direct **Print All (Packet)** action in the active Demand Detail context, with no document-route redirection.

An existing candidate opened in the required right-side **Candidate Drawer** while the Candidates list remained in place. The drawer still exposes Details, Documents, Check List, Status, Activity, Print, and Edit actions. Its linked-demand section now surfaces Embassy, Visa Form, and Bataq No.; for a legacy candidate with no stored Bataq number, the existing passport number is used as the deterministic human-readable fallback rather than inventing a record value.

The Candidate Drawer’s Documents tab retains the scanned-form coordinate-overlay workflow and now includes **Candidate Barcode Sheet**. Selecting it produced the in-app confirmation **“Candidate Barcode Sheet sent to the print dialog.”** while the Candidate Drawer and Candidates list remained on the same route, confirming direct browser-print behavior without a document-page redirect.

Client **Khurram Shahzad** verified the refined Client Detail presentation: Profile, Contacts, Demand Files, and Statement now appear as a clear, spacious tab strip. The Profile tab uses expanded, labelled information spacing. The Demand Files tab lists all 17 related files as direct **Open demand** links and no longer hides operational access behind an expandable collapsed row; each link returns to the complete Demand Detail tab workflow.

## Quality gates

| Check | Result |
| --- | --- |
| TypeScript | Passed |
| ESLint | Passed with **0 errors** and 81 pre-existing non-blocking warnings |
| Production build | Passed; frontend and worker bundle rebuilt |
| API/workflow regression suite | **37 / 37 passed** |
| Local D1 strict baseline validation | Passed with original Dogar business-data counts unchanged |

The recovery validator now also requires the Dogar tenant file sequence plus the `embassy`, `visa_form`, and `bataq_no` candidate columns, so a future clean local initialization cannot silently omit the reference-led workflow extension.
