# enable-nurse: Medication round (3-nurse.html, DOSE block), 14 Dec 2026

Scope cut by the coordinator mid-task: this folder holds ONLY the medication round. All other nurse pages are with enable-nurse-2.
Base: claude/drawn-nurse (8d3aee42d). Web files of the round come from claude/drawn-nurse-medication-round-partial (b9bbe2759).
The partial branch's backend (staff-signin V005, clinical-core V509/R509, WitnessPinVerifier, witnessBedside BFF verb, contract changes,
dose-administration-i18n codes) is NOT taken: the witness PIN backend is tomorrow's work.

## Copy-in order (whole files, repo paths, LF)
1. apps/web/components/nursing/nurse-medication-round.module.css (new; unchanged from the partial)
2. apps/web/components/nursing/nurse-medication-round-i18n.ts (new; + pinNot, pinNotHint, askPharmacy, askDoctor, notConnected, notConnectedList, EN+FR)
3. apps/web/components/nursing/NurseMedicationRound.tsx (new; `<enable-nurse>` marks)
4. apps/web/app/workforce/clinical/[screenId]/page.tsx (claude/drawn-nurse version + two `<total-nurse-med>` blocks: dynamic import; `if(nurse&&screen.module==="M09")return <NurseMedicationRound/>;` so DoseAdministrationWorkbench, TabbedScreenStack and GovernedConfigPanel never render for a nurse on M09-S01..S05)
5. tests/nurse_medication_round.test.mjs (new; screen-only)
The other files in this folder are untouched copies of claude/drawn-nurse (base for the overlay); they need no copying.

## Controls (all on; none disabled except while a request is in flight)
Real (M09, existing APIs): round list (worklist), chips All / Due / Too soon / Overdue / Allergy stop (= server safety stops), sort heads, search, Give dose / Check, patient card, allergy ask-and-save, identity (name+DOB / scan wristband), pre-administration check (five rights, allergy, dose; refusal in CriticalAlert), Record as given (administer), Not given (try later on screen; HELD / REFUSED / OMITTED from the policy reason lists, escalation when required), Tell the doctor and hold (HELD), Add a correction note, witness-requests list (the witness confirms from their own list), record view.
Controlled medicine: after the real check, Give uses the witness attestation from the witness's own list (checkWitness). If none: PIN field cleared, toast "Witness PIN: not connected yet ... Nothing was saved." No witness is assumed; nothing is recorded. The PIN is never read into state, sent or stored.
Not connected (on screen; final press shows "Not connected to the hospital system yet: nothing was saved." / "Pas encore relié au système de l'hôpital : rien n'a été enregistré."): Witness PIN check, Print controlled register, Save check (effect after 30 min), Ask the doctor (too soon), Ask pharmacy. Typed-only fields with their reason under each: Batch, Expiry, Site, Rate, Pain score, Amount thrown away, Comment, Details. Chip Awaiting pharmacy: empty list "Not connected ... no records to show" (count 0; the drawn chip in NursePage shows "—" only for count null, which is enable-nurse-2's file).

## Drawn states (inventory 082-099 + DOSE workflow)
082 list, 083 start urgent, 084 Due, 085 Too soon, 086 Overdue, 087 Allergy stop, 088 Awaiting pharmacy (not connected), 089-093 sort heads, 094/096/098 Give dose, 095/097/099 Check, Give medicines page (patient card, allergy, identity, dose card, Give form, controlled witness, Not given, stop actions, record, correction note, toast): all built.
NOT PROVEN: pixel comparison against the drawing (no screenshots taken this pass); signed-in browser run against the real API.

## Tests (overlay of claude/drawn-nurse + these files, outside D:\Medicuria)
- node --test tests/nurse_medication_round.test.mjs: 1/1 pass.
- tsc --noEmit -p apps/web/tsconfig.json: exit 0, no errors (after fixing usePatientNames use: it returns a function).
- m09_medication_web: not runnable in the overlay (needs services/ Java sources); the file is unchanged from base.
