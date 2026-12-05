# Triage officer (R05) hardcoded-content audit, 2026-12-05

Read-only audit of `C:\Users\Flex Network\Medicuria-int` (no build, no run). It was a targeted grep pass, not a line-by-line read of every file, so treat "nothing found" as "nothing found by the patterns used" (names, UUIDs, hospital name and address, XAF/FCFA, +237, demo/synthetic/sample, durations, acuity words, colour hex, placeholders).

Classes: (A) delete before real data, (B) move to admin settings, (C) legitimate code constant, (D) clinical content needing clinical approval.

## Headline
The triage code has very little hardcoded data. No patient or staff names, no hospital name or address, no currency, no phone numbers and no fixed acuity scale or reassessment interval were found in the M03 web or Java code. Acuity labels, ranks and intervals come only from the governed policy (two-person activation). The real problems are (1) users must type raw UUIDs, (2) one "synthetic" disclaimer is shown to users, (3) payment-clearance states are fixed in code, and (4) the synthetic seed persona and grants.

## Findings

| # | File:line | What | Class |
|---|-----------|------|-------|
| 1 | apps/web/components/triage/EmergencyIntakeWorkbench.tsx:29 | Visible text "Not clinically certified; synthetic engineering evidence only." shown on the emergency intake screen | A (remove or replace with a governed status banner) |
| 2 | apps/web/app/workforce/clinical/TriageQueueWorkspace.tsx:20,23 (label), 108, 116 | Officer must type a "Station UUID" by hand to queue a patient; no station picker | B (station list must come from M29 facility settings as a picker) |
| 3 | TriageQueueWorkspace.tsx:29-30 | Worklist requires typing a "Patient UUID" and "Permitted case UUIDs (one per line, max 50)" and "station or clinician UUID". Not usable by a triage officer with real patients | B/usability (needs a scoped queue read and pickers; the 50 cap is a code constant, C) |
| 4 | services/clinical-core/.../triage/TriagePaymentClearance.java:15 | Fixed payment states CLEARED = PAID, INSURED, CREDIT, EXEMPT, NOT_REQUIRED; OPEN = NO_ACCOUNT, NO_CHARGE, UNPAID, PARTIAL, DISPUTED, UNVERIFIED_ELECTRONIC, UNAVAILABLE | C as an enum, but which states count as "cleared" (for example CREDIT, PARTIAL) is a hospital payment rule: B (M19/M29 policy) |
| 5 | TriagePaymentClearance.java:23,29 | No configuration means every answer is UNAVAILABLE (fails closed; routine calls blocked, emergencies still called) | C (correct fallback). Configure the M19 env before go-live or every routine call is refused |
| 6 | TriageQueueWorkspace.tsx:18-25 + TriageAuthenticatedCommandGateway.java:29 + TriageQueueService.java:24 | Rule "first look, then payment; emergency skips payment" is built into code | B/D (whether payment gates the call is hospital policy; currently not switchable apart from NOT_REQUIRED from M19) |
| 7 | TriageQueueWorkspace.tsx:22,25 | EN/FR wording for payment states ("Cashier pending: ...") | C |
| 8 | TriageCommandPanel.tsx:25,27,72; triage-connected.mjs:134-138; TriageAcuityPolicy*.java | Acuity labels/intervals loaded from active governed policy; nothing built in; no policy means no priority can be recorded | C in code. D: before go-live a clinically approved acuity policy (labels EN/FR, ranks, reassessAfterSeconds) must be proposed and activated by two different people, or triage cannot record priority |
| 9 | TriageReadService.java:26,41,53 | No interval assumed when policy lacks one; wait time computed from arrival; legacy "synthetic aggregates have no arrival proof" path | C; line 53 comment concerns old synthetic cases: A if any such rows exist in the real database |
| 10 | apps/web/app/workforce/clinical/triage-review.css:1-49 | Hex colours (#F7F5F0, #073656, #0B4AA2...) | C (brand styling, no acuity colours found) |
| 11 | lib/dashboards/nurse.mjs:227 | "Patient names, acuity, isolation and fall-risk flags are not connected to this board yet" shown to users | A/feature gap (remove once the board is connected; not data, but a visible not-ready notice) |
| 12 | components/dashboards/nurse/NurseDashboard.tsx:44-45,76-77 | Ward choice kept in browser localStorage; default ward = first occupied ward | C (fallback picks a real ward, does not invent one); note a shared workstation remembers the last user's ward |
| 13 | lib/dashboards/nurse.mjs:216-271 | EN/FR UI wording | C |
| 14 | lib/triage-emergency-intake.mjs:3,22 | Refuses acuity/disposition from browser; unknown name/birth date stored as unknown, never invented | C (good) |

## Seed data that could mix with real patients
| File:line | What | Class |
|-----------|------|-------|
| deploy/synthetic/init/secrets.sh:214,270 | Persona `triagenurse`, display name "SYNTHETIC triage nurse", random UUID actor bound to the tenant/facility/cell | A (must not exist in the production identity store) |
| deploy/synthetic/init/secrets.sh:372-375 | grant.3 gives that actor every triage capability plus patient:register and patient:identity-review | A |
| deploy/synthetic/init/personas.catalog:11; deploy/synthetic/PERSONAS.md:14 | Same persona catalogue | A (exclude from production install) |
| deploy/synthetic/init/pilot-roles.catalog:8,10 | Role-to-capability maps for `clinician` and `wardnurse` (triage:*) | B (role-capability mapping belongs in the admin role settings; check it matches R05 in the spec) |

No triage-specific `seed*.sql` patient/case rows were found under deploy/synthetic. Any triage cases, acuity policy versions or patients already created on the demo database during testing would mix with real records: the database should be a fresh install, not the demo one.

## Before loading real data
1. Do not deploy anything from deploy/synthetic; remove the `triagenurse` persona and grant (A).
2. Remove the "synthetic engineering evidence" banner (A) and the nurse-board not-connected notice once connected.
3. Replace UUID text fields with M29 station/clinician pickers and a scoped queue list (B).
4. Configure M19 payment clearance and decide which states count as cleared (B).
5. Clinical lead approves and two people activate the acuity policy (D).
6. Start from an empty database so demo cases and policies do not mix with real patients.
