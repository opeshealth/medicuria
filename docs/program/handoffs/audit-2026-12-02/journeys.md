# Fourteen cross-module journeys

The register defines both a normal path and at least one exception per journey. The screen survey opens routes independently. The test summary in the main report shows which smaller sequences actually ran. No end-to-end hospital witness has signed any of these paths.

## W01 · Outpatient visit

**Normal workflow**  M01-S01 → M01-S03 → M04-S01/S02 → M03-S03 → M05-S01/S02 → M05-S04

**Exception workflow**  New identity M01-S02; provisional identity M03-S02; duplicate review M01-S05; urgent escalation takes precedence over routine queue

**Finding**  M01 merge retries can give front desk a nonexistent proposal ID. M04 and M05 have distinct encounter-context and concurrent-edit proof obligations.

**Screen observations**  11 registered destinations. Neither language pass classified a registered destination in this flow as an API outage during page entry.

**Closure test**  Register a new synthetic person, resolve a possible duplicate, start one encounter, record and sign the note, then reopen the same chart. Retain the same patient, encounter and audit IDs throughout.

## W02 · Scheduled arrival

**Normal workflow**  M02-S01 → M02-S02 → M02-S03 → M04-S02

**Exception workflow**  Slot conflict retains request and offers alternatives; cancellation/no-show in appointment detail with reason; waitlist M02-S04

**Finding**  Scheduling resource replacement and staff/patient scoping have a separate repair under #511. A booked slot can produce a route even when the end-to-end arrival is still unverified.

**Screen observations**  5 registered destinations. Neither language pass classified a registered destination in this flow as an API outage during page entry.

**Closure test**  Book, reschedule a multi-resource slot, and then check in. Prove the original capacity was released and the replacement and encounter were each committed once.

## W03 · Laboratory

**Normal workflow**  M11-S02 → M11-S01 → M11-S03 → M11-S04 → M11-S05/S06 → M11-S07 → M11-S09

**Exception workflow**  Rejection at receipt returns recollection task; critical finding creates M11-S08; amendment preserves original report and re-notifies affected recipients

**Finding**  Current laboratory verification can accept an incomplete panel. PR #509 touches patient scope and panel completeness. The regular Doctor demo account was denied the lab order list, open critical results and the staff inbox. The Lab Ordering Clinician could open the lab lists. The report records the ordering clinician as recipient, but delivery to the doctor's workspace still needs a two-session release, amendment and escalation test. [Ordering-doctor findings](clinical.md#what-the-ordering-doctor-sees)

**Screen observations**  9 registered destinations. Neither language pass classified a registered destination in this flow as an API outage during page entry.

**Closure test**  Order a versioned panel, reject and recollect a sample, complete the panel, sign, amend and acknowledge a critical result. Read back original and amended results and downstream acknowledgement.

## W04 · Imaging

**Normal workflow**  M12-S02 → M12-S03 → M12-S04 → M12-S05/S06 → M12-S07

**Exception workflow**  Failed screening routes to authorized reviewer; PACS outage shows unavailable status; signed report correction uses amendment

**Finding**  Current production wiring includes refusing scheduling and PACS adapters. Study metadata alone cannot prove retrieval or an independently signed amendment.

**Screen observations**  6 registered destinations. Neither language pass classified a registered destination in this flow as an API outage during page entry.

**Closure test**  Use a commissioned PACS test study, verify patient and order correlation, exercise a viewer outage, and then verify an amended report and recipient acknowledgement.

## W05 · Medication

**Normal workflow**  M08-S02 → M08-S03 → M08-S04 → M13-S01/S02 → M13-S03 → M13-S04 → M09-S01/S02/S03

**Exception workflow**  Missing safety facts block or use approved override; cancellation M08-S06; lost release response M13-S05; held/refused dose M09-S04

**Finding**  M08 authorization, M13 release/retry and M09 bedside verification have different dependencies. The running demo pharmacy service failed discovery at startup. Prescribing receives the pharmacy handover time but omits it from the doctor's fulfillment table. Verify the doctor's order view before handover and after each confirmed dispense. [Ordering-doctor findings](clinical.md#what-the-ordering-doctor-sees)

**Screen observations**  13 registered destinations. The observed outage affected M13-S01, M13-S05.

**Closure test**  With the site-approved formulary and bedside identity sources, follow one order to one dispense and administration. Change an allergy and stop the order mid-flow, then verify none of the stale actions can complete.

## W06 · Admission to discharge

**Normal workflow**  M04-S03 → M04-S04 → M04-S02 → M10-S02/S03 → M04-S06 → M04-S07

**Exception workflow**  Transfer M04-S05 requires acceptance; bed conflict returns board; pending results remain assigned after discharge; discharge cancellation is versioned

**Finding**  A bed board, handover screen and discharge document each have a different source of authority. M10 still needs a witnessed check against the commissioned roster.

**Screen observations**  8 registered destinations. Neither language pass classified a registered destination in this flow as an API outage during page entry.

**Closure test**  Check bed ownership, acceptance at transfer, handover to the assigned nurse, pending-result ownership at discharge and P08 delivery. Reopen the chart from both wards.

## W07 · Patient payment

**Normal workflow**  M19-S01/S02 → M19-S03 → M19-S04 → M19-S05 → M19-S07

**Exception workflow**  Gateway timeout is unknown pending status lookup; no second charge; refund M19-S06; insurance flow M20-S01–S06

**Finding**  M19 can settle a cash refund against a drawer in a different currency. The live insurance service is also unavailable in this demo.

**Screen observations**  9 registered destinations. The observed outage affected M20-S01, M20-S06.

**Closure test**  Capture a charge, issue an invoice and receipt, refund in the payment currency, then reconcile one matching cash shift, invoice and ledger. Reject a mismatched currency without posting.

## W08 · Referral

**Normal workflow**  M16-S02 → M16-S03 → M16-S04 → M16-S05

**Exception workflow**  Rejection returns responsibility; no acknowledgement remains outstanding; external transmission uses disclosure authority

**Finding**  The deployed referrals backend is down. Initiating and receiving facilities have different access and custody obligations.

**Screen observations**  4 registered destinations. The observed outage affected M16-S02, M16-S03.

**Closure test**  Send a referral to a second controlled facility and record receiver acceptance, a refusal and reassignment. Verify the referring clinician can see the correct outcome and attachments.

## W09 · Patient/proxy portal

**Normal workflow**  G-S01/S02 → M18-S01 → M18-S02/S03/S05/S08

**Exception workflow**  Proxy selection visibly changes subject; expired/revoked scope removes access; unreleased results remain inaccessible; payment outcome uses durable lookup

**Finding**  The patient portal returns upstream service errors on affected routes. The native patient message thread can retain previous content or draft during a conversation switch.

**Screen observations**  7 registered destinations. The observed outage affected M18-S01, M18-S02, M18-S08.

**Closure test**  Sign in independently as patient and proxy, switch and revoke authority, change conversations with a draft open, and verify each send targets the conversation displayed.

## W10 · Surgery

**Normal workflow**  M14-S02 → M14-S01 → M14-S03 → M14-S04/S05 → M14-S06

**Exception workflow**  Missing consent/checklist uses approved emergency exception or blocks; cancelled case preserves preparation records

**Finding**  The surgery handover source lacks the designated receiving-staff acknowledgement represented in #513.

**Screen observations**  6 registered destinations. Neither language pass classified a registered destination in this flow as an API outage during page entry.

**Closure test**  Run the operative record through recovery and custody transfer. Require the named receiving professional to acknowledge and preserve an unresolved handover if the receiver is absent.

## W11 · Transfusion

**Normal workflow**  M15-S02 → M15-S01 → M15-S03 → M15-S04 → M15-S05 → M15-S06

**Exception workflow**  Compatibility or identity mismatch blocks; reaction record escalates; returned unit requires review before reuse

**Finding**  M15 checks live compatibility at issue. Current grouping, crossmatch and policy authority can change before administration starts. The database already checks physical unit expiry.

**Screen observations**  6 registered destinations. Neither language pass classified a registered destination in this flow as an API outage during page entry.

**Closure test**  Withdraw previously accepted compatibility after issue. Verify the START is refused with zero administration effects. Then complete a valid unit, record a reaction and verify traceability.

## W12 · Offline continuity

**Normal workflow**  G-S10 → M38-S01/S02 → authoritative local clinical screens if available → M38-S05

**Exception workflow**  Device-only drafts remain pending; conflicts go to M38-S03; ownership cannot transfer without M38-S04 fencing evidence

**Finding**  The native queue picker can retain the previous operation’s record or omit later pages. The physical device and offline replay qualification remain open.

**Screen observations**  6 registered destinations. Neither language pass classified a registered destination in this flow as an API outage during page entry.

**Closure test**  Capture on a controlled disconnected device, change record type, reconnect, create a conflict, then recover or fence the writer. Prove one server effect and an unambiguous final status.

## W13 · Privacy disclosure

**Normal workflow**  M32-S01/S02/S03 → M32-S04 → M31-S06 or scoped export

**Exception workflow**  Restricted scope, revoked authority or missing evidence returns for review; access and export audit recorded

**Finding**  A permitted disclosure depends on current authority, identity, release scope and a working archive/print branch. M31-S06 has an empty action list.

**Screen observations**  5 registered destinations. Neither language pass classified a registered destination in this flow as an API outage during page entry.

**Closure test**  Issue a limited disclosure and a scoped output, withdraw the authority during preparation, and prove print/export checks authority again. Match the receipt to the delivered artifact.

## W14 · Platform recovery

**Normal workflow**  M40-S01/S02 → M40-S03/S04 → M40-S05

**Exception workflow**  External side effects remain disabled until reconciliation; incomplete audit/object/key recovery blocks reopening

**Finding**  M40 may report planned restoration time as measured data loss. Recovery also depends on integrating M39 writer fencing with clinical writes.

**Screen observations**  5 registered destinations. The observed outage affected M40-S01, M40-S02, M40-S03, M40-S04, M40-S05.

**Closure test**  Restore an isolated site copy to a measured replay point. Reconcile fixture records against the pre-outage timeline, fence stale writers and verify independent approval before reopening.
