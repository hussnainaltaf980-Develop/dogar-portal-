# Final UI Audit — Existing Dogar OEP Portal

## Restored preview checkpoint

The preserved Cloudflare Pages-compatible worker is active at `http://127.0.0.1:3000` and the persisted administrator session reached the existing `/dashboard` route. The dashboard displayed the preserved recruitment metrics: **1,253 clients**, **2,298 demand files**, **2,705 candidates**, and **2,412 total trades**, as well as the recruitment chart, top job categories, status visualization, quick actions, topbar notification control, and profile control.

The `/clients` route rendered a newest-first, searchable, paginated table with **1,253** records and **25** visible client rows on page 1 of 51. The administrator’s Add Client action and each row’s Open navigation were present. The table maintains the established Dogar visual language and exposes complete displayed columns for name, city, country, phone, status, and action.

## Demand files desktop checkpoint

The `/demand-files` route displayed **2,298 files**, a file-number search field, the New Demand File control for administrators, 25 newest-first results, and pagination through 92 pages. Its complete table fields are file number, date, linked client, sponsor, visa number, country, and status.

Opening File **7404** retained the authenticated shell and rendered the complete demand detail: file metadata, linked client, sponsor, visa/permission information, status, KPI cards, trade capacity, candidate rows, all-assigned candidate table, and five permission-document actions. Its Workshop Worker trade correctly displayed 1 of 1 assigned, 0 available, the Fully assigned state, and no Assign button. This confirms the capacity gate hides assignment on exhausted trades without hiding the assigned candidate context.

## Candidates desktop checkpoint

The `/candidates` module rendered the required contextual creation guidance, **2,705** candidate records, name search, status filter, demand-file filter, newest-assignment ordering, and 109-page pagination. It has no standalone New Candidate action.

Selecting `SHAH MUHAMMAD` preserved `/candidates` and opened the required right-side CandidateDrawer. The drawer showed administrator Print and Edit actions, a workflow tracker, Details/Documents/Checklist/Status/Activity tabs, complete personal information, identity and passport fields, full contact/address information, next-of-kin fields, and the linked demand file, client, sponsor, visa, embassy, and trade context.

The drawer’s Documents tab rendered the six real scanned-form actions: Emigrant Registration Form, Visa Application, Royal Consulate Visa Application, NBP Deposit Slip, Allied Bank Form-7 Request, and Form 32-A Challan. Activating the Emigrant Registration Form produced the in-place confirmation `sent to the print dialog` while preserving both the `/candidates` route and the open CandidateDrawer. This confirms the direct hidden-iframe print transport remains contextual and does not redirect to a preview page.

## Topbar account checkpoint

The profile chip opened a live account menu for `Administrator / admin@dogar.local` with the required interactive actions: **My Profile**, **Change Password**, and **Sign Out**. The control is displayed in the persistent shell and can be invoked without disrupting the active Candidates list.

The My Profile dialog opened with the current display name, read-only email, optional avatar URL, Cancel, and Save profile controls. It was closed without mutation, confirming the profile-edit interface is fully populated while preserving the verified seed data.

## Notification checkpoint

The notification bell opened the live **Recent activity** dropdown with a **Mark all read** action. The current seven-day status-history query returned the truthful empty state `No candidate status changes in the last 7 days.` Selecting Mark all read completed without changing candidate workflow data.

## Document engine checkpoint

The `/documents` catalogue rendered all six real scanned form templates as an administrator-facing grid, with each card exposing Preview and Edit actions plus a Template editor entry point. Opening the Emigrant Registration Form preview displayed the actual underlying form image, coordinate-field overlays, mapped token list, field-guide toggle, template selector, layout editor link, and Print action. This confirms the coordinate engine remains preserved for controlled template management while demand/candidate contextual print actions do not redirect through it.

## Login checkpoint

Signing out reached the complete branded login page, which includes a Dogar Trading visual panel, username and password fields, password visibility control, remember-me checkbox, password recovery route, support and privacy links, and submission feedback. The administrator credentials were then re-entered for the remaining audit steps.

## Mobile dashboard checkpoint

An authenticated **390 × 844** mobile viewport capture of the existing Dashboard showed the sidebar correctly collapsed into a touch-friendly menu icon and a compact notification/profile header. The dashboard maintained readable heading hierarchy, quick-action controls, a full-width recruitment chart, ranked job-category cards, the workflow status donut, and one-column KPI cards without clipping or horizontal overflow.

## Mobile demand-detail checkpoint

The representative demand detail was captured at a mobile viewport and retained a complete, touch-friendly one-column experience: condensed page title/back action, 2-by-2 KPI layout, full File Details fields, responsive Trade & Assignment Capacity card, accessible assigned-candidate card, compact All Assigned Candidates table, and all five Permission Document actions with the packet-print control. No clipped content or horizontal overflow was observed.

## Candidate drawer mobile checkpoint

The Candidates list retains its search, status and demand-file filters, newest-assignment pagination, and no-standalone-create guidance. Selecting a candidate kept `/candidates` active and opened the CandidateDrawer with visible administrator Print and Edit actions, touch-sized tabs, workflow progress, personal, passport, contact/address, next-of-kin, demand, sponsor, visa, embassy, and profession fields.

The viewport-only handset capture confirmed the CandidateDrawer opens as a mobile-first full-height panel. Its candidate identity, status chips, Print/Edit actions, workflow stages, tab rail, and two-column field grouping are readable and remain within the active viewport. The earlier full-page capture was a stitching artifact caused by a fixed drawer over a scrollable underlying list, not a responsive implementation defect.

## Administration and reference-data checkpoint

The administrator-only Users module rendered its Manage Users, Login History, and Roles tabs; four current users; role labels; last-login status; user activation controls; role assignment controls; password-reset controls; and Add User action. The Visa Categories module rendered 199 live trade/visa records with English and Arabic names, descriptions, row actions, and administrator Add support. These modules retain the established shell styling and protected maintenance workflow.

The Embassies module rendered four active embassy cards with country and location-code data, while Cities rendered 38 populated location records with country fields, Add action, and maintenance row controls. Both support modules retained the same responsive shell and reference-data layout pattern.

The Medical Centers module rendered 39 approved-center records with center, authorization code, city, contact, and address fields. The Contacts module rendered 1,042 directory records with live search, name, linked phone/mobile contact fields, location, and Open-to-client navigation actions. Both pages retain complete table labels and accessible row-level context.

## Settings checkpoint

The Settings module includes General, Depositors, and Service Charges tabs. General exposes agency English/Arabic names, license, phone, email, file-prefix, office-address fields, and Save changes. Service Charges exposes all six numeric defaults—service charge, visa stamping, medical, protector fee, air ticket, and miscellaneous—alongside contextual information about category-level overrides and an explicit save control.

## Mobile Clients finding

The handset capture correctly retained the compact header, Add Client action, search, and client rows. However, the responsive table kept its desktop-width columns, placing phone, status, and Open action off the visible handset viewport. This is the sole mobile defect found in the current review and will be corrected with a mobile card presentation that keeps every client field and action visible without horizontal scrolling.

## Mobile Clients repair verification

The replacement mobile card presentation was visually verified at **390 × 844** after rebuilding and restarting the worker. Every card now keeps the client name, active-status badge, city, country, phone number, and touch-sized `Open client profile` action within the handset viewport. The desktop table continues to render at `md` and above. TypeScript passed, the focused mobile-layout regression test passed, all **31** API/UI-contract tests passed, lint completed with **0 errors** and 81 pre-existing warnings, and the production worker bundle rebuilt successfully.
