# Browser Verification Findings

## Admin authentication

- Opened `http://127.0.0.1:3000/login` in Chromium.
- Rendered login form contained Username, Password, Remember me, Forgot password, Sign In, Contact Support, and Privacy Policy controls.
- Submitted the provided admin development credentials through the rendered form.
- Browser navigated to `http://127.0.0.1:3000/dashboard`.
- Dashboard rendered the authenticated application shell with Administrator/admin identity, Sign out control, navigation, quick actions, and KPI cards.
- Dashboard-reported values: Clients 1,253; Demand Files 2,298; Candidates 2,705; Total Trades 2,412.
- A success toast stated that the account was signed in and redirected to the dashboard.

## Visual notes

- Dogar branding and the split login page rendered successfully.
- Dashboard rendered without visible clipping at the captured viewport size.
- Browser state after login is authenticated; further checks are required for refresh, logout/re-login, staff RBAC, dialogs, documents, and address capacity behavior.

## Staff authentication

- Signed the admin account out through the rendered Sign out control; browser returned to `/login`.
- Submitted the provided staff development credentials through the rendered form.
- Browser navigated to `/dashboard` and rendered the authenticated staff identity as `IFTIKHAR UL HASSAN` with role `staff`.
- Staff dashboard rendered the same populated dataset KPIs: Clients 1,253; Demand Files 2,298; Candidates 2,705; Total Trades 2,412.
- The navigation currently displays Users, Manage Users, Login History, Roles, and admin-oriented quick actions in the staff shell; server-side RBAC must be checked independently because visible navigation alone is not proof of authorization.

## Staff Clients workflow and dialog

- Staff navigation successfully opened `/clients`; the page loaded a populated table and search field.
- The page displayed `1000 clients on record`, confirming the visible list is capped/paginated rather than showing all 1,253 rows.
- The table columns were Name, City, Country, Phone, Status, and Actions. Long client names wrap within rows without apparent viewport clipping.
- The Add Client action is visible to staff and opens a modal with Company / Client name, City, Country, Phone, Email, Cancel, Create client, and a close control.
- The modal rendered centered with a dimmed overlay and visible action bar. The first text field appeared focused on open.
- This is a potential UX/RBAC inconsistency to review: staff can see and open a create-client dialog even though the server rejects staff client creation with 403. The UI should hide or disable unauthorized mutation controls and explain the permission boundary.

## Post-hardening rebuild verification

- Reopened the portal after rebuilding the database from sanitized business seed plus runtime-provisioned PBKDF2 baseline accounts.
- The login page rendered with the existing Dogar split-screen branding and usable form controls.
- Fresh admin login succeeded through the browser and navigated to `/dashboard`.
- The rebuilt dashboard showed Administrator/admin identity and measured counts of Clients 1,253; Demand Files 2,298; Candidates 2,705; Total Trades 2,412.
- The dashboard visual hierarchy remained intact after the backend and navigation hardening changes.

## Staff-role navigation verification

The staff account signed in successfully after the rebuilt worker restarted. The live sidebar no longer exposed Users, Login History, or Roles, and the dashboard quick actions were limited to Quick Assign Visa and Settings. Recruitment, reference-data, Documents, and read-only Settings navigation remained available. Dashboard metrics remained consistent with the seeded dataset, confirming that permission filtering did not suppress permitted reads.

## Staff recruitment-route verification

The staff Clients route rendered the real client table with the existing search field, responsive horizontal table container, status badges, and Open links. Its header showed “Read-only access” instead of Add Client. The staff Demand Files route likewise showed “Read-only access,” a search field, and no New Demand File control. At the moment of capture its table was still loading and displayed zero files; this is recorded as a transient live-state observation to recheck after the query settles.

## Demand Files loading defect discovered

The persistent Demand Files loading frame was not a slow query. Worker logs show the authenticated staff request to `/rest/v1/demand_files` repeatedly returning `500 Internal Server Error`, while `/rest/v1/clients` and `/rest/v1/user_roles` returned `200`. The frontend currently leaves the route in a loading-looking state instead of surfacing the query error; this is a verified defect to fix in the REST/query path and route error state.

## REST error detail

The authenticated replay captured the exact failure body: `D1_ERROR: too many SQL variables at offset 247`. The REST implementation was binding one variable per embedded client ID while the default page size was 1,000. The embed lookup was changed to 400-ID chunks, followed by a type-check and production rebuild; the restarted worker emitted one residual 500 from a request already in flight, so the route must be reloaded and rechecked against the new process.

## Embed batch-size diagnosis

The reloaded authenticated endpoint still returned the same bind-variable error at the default page size, but the identical query succeeded with `limit=10` and returned real demand-file rows plus embedded client data. This isolates the remaining incompatibility to the worker’s effective bind-variable ceiling for larger embedded lookups; the safe batch size will be reduced further and the route will be given an explicit query error state.

## Repaired Demand Files workflow

After reducing embedded lookup batches to 50, the staff Demand Files route loaded 1,000 real records from the protected first page instead of remaining in a loading state. Search, status badges, client links, and read-only access messaging rendered correctly. Opening file 5983 showed the KPI cards, trade table, assigned candidate, candidate preview, and all five permission-document actions. Staff assignment controls remained visible because the backend role catalogue explicitly grants `candidates.assign`; no unauthorized client or demand-file creation controls were exposed.

## Staff candidate workflow verification

The staff Candidates route rendered the existing dense table with search, status badges, Open links, and the permitted New Candidate action. The five-step creation flow opened successfully. Step 1 displayed grouped Personal fields, explicit required indicators, inline validation messages, Previous/Next controls, and a clear progress strip for Personal, Family, Address, Passport & IDs, and Photo & Assign. The layout preserved the portal’s branding and card-based visual system at the live viewport.

## Staff document workflow verification

The staff Documents page rendered all six scanned government and bank-form templates with real imagery, Preview actions, and “View only” states. The preview route successfully rendered the scanned Emigrant Registration Form with coordinate overlays, mapped-token inspector, field-guide switch, template selector, and Print action. The preview toolbar still showed a direct “Edit layout” link despite the index’s restricted edit affordance; this direct-route link should be gated or relabeled for staff to complete the frontend permission pass.

## Final preview and Settings verification

After the rebuild, staff Document Preview showed only Templates and Print in the toolbar; the direct Edit layout link was removed while the scanned form, overlays, template selector, and field-guide switch remained functional. Staff Settings General rendered the existing tabbed layout with populated agency fields visibly disabled and a concise “Read-only view” explanation. The General, Depositors, and Service Charges tabs remained available for permitted reads.

## Staff Settings tabs

The Depositors tab showed the populated primary depositor identity with disabled fields, a read-only explanation, and an empty additional-depositors register without Add or Remove controls. Service Charges rendered all six numeric inputs with the same read-only state and no Save action. This confirms the staff settings experience is consistently reviewable rather than exposing controls that would be rejected by the server.

## Wizard step-gating verification

The Photo & Assign step could not be opened directly from the untouched candidate form; the wizard kept Step 1 active and displayed required-field validation. This is expected guard behavior rather than a broken navigation state. I will advance using non-submitting test values only to inspect the later address, identity, upload, and assignment sections.

## Candidate wizard advancement

Using non-submitting QA values, the Personal step accepted the required name, gender, and date-of-birth inputs and changed its message to “Looks good — you can continue.” The wizard advanced to Family, marked Personal complete, and displayed required Father’s name and Next-of-kin name fields with inline validation. No candidate was submitted or persisted.

## Candidate Address step

The Family step accepted the QA values and advanced to Address. The Address section grouped the required phone field with province, district, tehsil, and full postal address, and displayed field-specific required validation plus a concise helper explaining how the address is used on demand letters and visa forms. The wizard remained non-submitting and ready for the next required field.

## Candidate identity step

The Address step accepted the QA phone and advanced to Passport & IDs. The identity section exposed required passport number validation, issue place, issue date, expiry date with a clear “at least 6 months in the future” helper, CNIC format guidance, and optional NICOP. The progress strip correctly marked Personal, Family, and Address complete while keeping Photo & Assign pending.

## Candidate Photo & Assign step

The validated Passport & IDs step advanced to Photo & Assign. The final section presented an image drop zone with PNG/JPG and 5 MB guidance, a demand-file combobox defaulting to “Do not assign yet,” a summary card for the QA candidate’s identity values, and a clear Create candidate action. The test flow was intentionally not submitted, so no new record was written.
