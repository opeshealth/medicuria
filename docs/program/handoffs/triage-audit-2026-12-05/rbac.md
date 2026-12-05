# M03 triage RBAC audit (read-only), 2026-12-05

Scope: spec R05 (baseline v2.2 MEDICURIA_FABLE_Master_UIUX_Design_v2.2.md:1109-1133, R05-T01..T04 at :13121-13124), web BFF, clinical-core triage, synthetic grants, UI gating. Nothing was built or run. Every finding below comes from reading the code.

## Summary of server-side enforcement (good)
- Each command maps to exactly one capability: `TriageAuthenticatedCommandGateway.capability()` (services/clinical-core/.../triage/TriageAuthenticatedCommandGateway.java:125-135). Each service mutation checks it again via `TriageMutation.change(..., "triage:x", ...)`.
- The BFF mirrors the map (apps/web/lib/triage-connected.mjs:10-33) and also requires `triage:read` (:94). The backend stays authoritative.
- Patient scoping: every read and command resolves `evidence.resolve(actor, patient, cap, now)`. The synthetic roster refuses patients not in `permittedPatientIds()` (testdeployment/SyntheticRoster.java:108). Facility and tenant come only from the bearer (TriageCommandHttpHandler.java:93). The facility queue iterates only `actor.permittedPatientIds()` (TriageFacilityQueueHttpHandler.java:73-84). The BFF verifies the facility context against the session (apps/web/lib/clinical-cell.mjs:69-71,128-130).
- Emergency payment bypass is server-side: `TriageQueueService.call(...)` with `emergency(c)` records EMERGENCY_BYPASS (TriageQueueService.java:13-30). M19 clearance is read server-side (TriageAuthenticatedCommandGateway.java:42-57), and both composition roots wire a non-null clearance (ProductionCompositionRoot.java:259, SyntheticTestCompositionRoot.java:144). When clearance is unconfigured, the result is UNAVAILABLE and the routine call fails closed.
- Acuity policy has a real maker-checker check (proposer != reviewer) at TriageAcuityPolicyJdbc.java:108,122.

## Findings

### HIGH-1: No separation between assessing, signing and prioritizing; one demo user can do the whole chain
TriageAssessmentService.java:29 (ASSESSMENT_ATTEST) and TriagePriorityService.java:9 (CLINICIAN_PRIORITY_SET) record `attestedBy` and `prioritySetBy`. Neither compares them with the assessor or with each other. `wardnurse` (deploy/synthetic/init/pilot-roles.catalog:10) and `triagenurse` (deploy/synthetic/init/secrets.sh:375) both hold `triage:assess` + `triage:sign` + `triage:prioritize` + `triage:handover`. A single person can assess, sign, set the clinician priority and hand over.
- Spec R05 says "first look, reassessment, priority and handover" are the triage officer's work. It requires "clinician priority" in the workflow (:1128), so priority belongs to a clinician step. Recommendations:
  - Drop `triage:prioritize` from nurse and triage-officer roles. Give it to clinician/R04.
  - Or, if the facility policy lets the triage officer set priority, add an explicit server check that `prioritySetBy != attestedBy`, behind a facility setting.
- The pilot-roles header (pilot-roles.catalog:3-4) says maker-checker pairs stay split, but triage is not in its list.

### HIGH-2: `triagenurse` holds too much (both halves of the handover, plus registration)
secrets.sh:375 grants `triage:handover` **and** `triage:receive`. It also grants `patient:register`, `patient:identity-review` and `patient:read`. The backend only lets the assignee accept or acknowledge (TriageHandoverService.java:16,19,25), so one actor cannot both request and accept a handover on the same case. Even so, holding both halves of the handover pair breaks the stated persona rule ("no persona holds both halves of a maker-checker pair", personas.catalog header). `patient:identity-review` is a checker permission on M01 identity, which R05 does not need. Emergency intake does need `patient:register` (EmergencyIntakeHttpHandler.java:17), but that is creation of a provisional patient only.

### MEDIUM-3: Clinician holds `triage:queue`; ward manager and receptionist hold none
pilot-roles.catalog:8 gives `clinician` `triage:read, triage:receive, triage:queue`. The receive part fits (the clinician accepts the handover). `triage:queue` also lets the doctor run PAYMENT_CHECK, enqueue, call, pause and move stations. That is mild excess; R04 (ED doctor) arguably needs queue access, but a general clinician does not. The `wardmanager` and `registrar` grants contain no triage capability, which is correct. Spec R08 wants a "walk-in/triage handoff" from reception, but no `triage:intake` path exists for the registrar. That gap is about function, not security.

### MEDIUM-4: Staff UUIDs shown to the triage user (spec forbids: "do not expose staff UUIDs", :1133, R05-T03)
- The case read and queue projections return `station` and `assignee` UUIDs (clinical-cell.mjs:80, QUEUE_ITEM_KEYS :317).
- Rendered raw on screen:
  - apps/web/components/TriageCaseWorkspace.tsx:75-76
  - apps/web/app/workforce/clinical/ClinicalReadWorkspace.tsx:76 (station, assigned)
  - apps/web/app/workforce/clinical/TriageQueueWorkspace.tsx (assignee cell)
- The UI also asks the user to type a "Station UUID" (TriageQueueWorkspace.tsx:20,108,116) and a clinician UUID for STATION_QUEUE/CLINICIAN_WORKLIST.
- Fix: resolve the IDs to display names through the staff-display access path (deploy/synthetic/init/staff-display-access.sh exists), and use pickers instead of typed UUIDs.

### MEDIUM-5: Sidebar gating uses the wrong permission prefix, so M03 shows "not your role" to real triage staff
apps/web/lib/app-shell/catalog.json:187-189 sets `permissionPrefixes: ["m03:"]`, but every real capability is `triage:*`. moduleStatus (apps/web/lib/app-shell/module-status.mjs:29) therefore returns ROLE for triagenurse and wardnurse. Change the prefix to `triage:`. Also, catalog routes are `/workforce/triage/...`, while AGENTS.md and the spec make `/workforce/clinical/M03-Sxx` canonical. Confirm the legacy routes redirect.

### MEDIUM-6: UI shows actions the role cannot perform, and hides one it can
- TriageQueueWorkspace.tsx contains no capability checks (0 matches for capability/permission/granted). Check payment, Call, Add to queue and First look render for every viewer, so a role without `triage:queue` or `triage:assess` sees buttons that come back with 404.
- TriageCaseWorkspace.tsx:45 filters by `grantedActions` but always removes every `triage:sign` action. ASSESSMENT_ATTEST is therefore never offered, even to holders of `triage:sign`. Prioritization requires a signed assessment, so the workflow cannot be finished from this screen.
- The M03-S05 handover screen says its commands "remain locked" (TriageQueueWorkspace.tsx:29). Meanwhile the BFF accepts the HANDOVER_* actions for M03-S05 (triage-connected.mjs:26-32), so screen and API disagree.

### MEDIUM-7: Reads need `triage:assess` or `triage:queue`, not `triage:read`
clinical-cell.mjs:164 and :294 (case and history reads) require `triage:assess` + `patient:view`. :233 and :327 (worklist and facility queue) require `triage:queue`. The backend authorizes reads with `triage:read`. Consequences:
- A receiver clinician (`triage:read`, `triage:receive`) cannot open the case the BFF is handing over to them; the clinician has no `triage:assess`.
- Read authority is tied to write capabilities, which works against least privilege.
- Fix: gate BFF reads on `triage:read` (+ `patient:view`). Keep `triage:queue` for the facility queue only if that view is intended for operators.

### LOW-8: Refusal codes are mostly 404, with inconsistent spots
Commands, reads, worklist and annotations return 404 for a missing capability or missing patient evidence. These do not leak existence (TriageCommandHttpHandler.java:92,98; TriageReadHttpHandler.java:90,103; TriageFacilityQueueHttpHandler.java:72). The BFF admission also returns 404 (clinical-cell.mjs:125). Exceptions:
- EmergencyIntakeHttpHandler.java:58,78 returns **403 permission_denied**.
- TriageAcuityPolicyHttpHandler maps a missing permission to permission_denied (:121).

These are not patient-scoped, so the leak risk is low. Pick one convention (403 for non-resource endpoints, 404 for patient/case) and document it. Separately, the BFF passes through 409 codes such as `first_look_required` and `payment_not_cleared` only after authorization, which is acceptable.

### LOW-9: Legacy gateway constructors skip the payment and policy checks
TriageAuthenticatedCommandGateway.java:26,28: with `clearance==null`, QUEUE_CALL falls through to the 4-arg `queue.call` (:70) with no first-look or payment rule. With `acuity==null`, priority is unvalidated. Neither composition root uses these constructors. Mark them test-only or remove them so a future wiring cannot fail open.

### LOW-10: `triagenurse` roster has an empty patient list
secrets.sh:376 sets `grant.3.patients=`. Scoping fails closed, so the persona sees no queue unless the seed adds patients elsewhere. R05-T01 ("only assigned and permitted work") cannot be shown until it is populated, and the populating should go through a care-scope grant, not a facility-wide list.

## Current triage capability holdings (demo)
| Persona | Capabilities |
|---|---|
| triagenurse (secrets.sh:375) | emergency-intake, intake, read, queue, assess, prioritize, sign, handover, **receive**, patient:register, patient:identity-review, patient:read, patient:view, facility:view |
| wardnurse (pilot-roles.catalog:10) | intake, read, queue, assess, prioritize, sign, handover |
| clinician (pilot-roles.catalog:8) | read, receive, queue |
| registrar, billing, wardmanager | none (correct) |
| policy (propose/review/read) | separate personas required; maker-checker enforced |

## Proposed dedicated R05 Triage officer persona (least privilege)
`triage:read, triage:intake, triage:emergency-intake, triage:queue, triage:assess, triage:sign, triage:handover, patient:view, patient:register (provisional emergency only), facility:view`

Excluded:
- `triage:prioritize`: clinician priority belongs to R04 or a clinician, unless the facility setting allows it; even then, require a different actor from the attester.
- `triage:receive`: the receiving clinician holds it.
- `triage:manage`: safety hold and release go to the triage lead or supervisor.
- `triage:policy_*`: governance personas.
- `patient:identity-review`, `patient:read` (full record).
- No m08/m19 or diagnosis mutation (spec :1133).

Patient scope is the triage station's care scope (a facility/station grant), not an empty or global list. Pair it with an R04 persona holding `triage:read, triage:prioritize, triage:receive, triage:manage, patient:view`, and keep `triage:queue` off the general `clinician`.

## Spec tests status
R05-T01..T04 are all NOT_RUN in the spec. Findings 4, 5, 6 and 7 would fail R05-T01 and R05-T03 today.
