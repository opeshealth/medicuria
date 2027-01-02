"""Generates contracts/openapi/medicuria-m11-laboratory-v1.json from LabHttpHandler.java (GATED BUILD, Issue #71).

Routes and the closed request-member sets are read from the handler source (get(...) / post(...) calls and the explicit Route entries), so the contract
cannot silently drift from the code; tests/test_m11_laboratory_contract.py re-derives the same facts independently and compares. Operation metadata that
is not in the handler (required capability, outbox events) is declared once below and checked against LabKernel.guard(...) calls in the services.
Run: python tools/gen_m11_openapi.py
"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LAB = ROOT / "services/clinical-core/src/main/java/org/medicuria/laboratory"
HANDLER = (LAB / "LabHttpHandler.java").read_text(encoding="utf-8")
OUT = ROOT / "contracts/openapi/medicuria-m11-laboratory-v1.json"
BASE = "/api/v1/clinical/lab"
UUID_RE = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
# two hospital days, yyyy-MM-dd_yyyy-MM-dd (the report filters)
RANGE_RE = "[0-9]{4}-[0-9]{2}-[0-9]{2}_[0-9]{4}-[0-9]{2}-[0-9]{2}"

# (METHOD, normalised path) -> (operationId, summary, capability, events)
META = {
    ("GET", "/config/{kind}"): ("listLabConfiguration", "Governed configuration versions of one kind (ships empty), never cut: above 10,000 rows it answers 409 list_too_long. Also read with lab:config_propose or lab:config_review; no result is in it.", "lab:read", []),
    ("POST", "/config/{kind}"): ("proposeLabConfiguration", "Propose a configuration version (maker); cites its source", "lab:config_propose", ["lab.config.proposed"]),
    ("POST", "/config/versions/{id}/review"): ("reviewLabConfiguration", "Activate or reject a proposal (by another person, or by the laboratory manager who proposed it while managerMayApproveOwnProposal is on, V1221)", "lab:config_review", ["lab.config.activated", "lab.config.rejected"]),
    ("POST", "/config/versions/{id}/retire"): ("retireLabConfiguration", "Retire the active version at once; refused with retirement_proposal_required unless the hospital switched lab.retireSecondPerson off (V1178)", "lab:config_review", ["lab.config.retired"]),
    ("POST", "/orders"): ("requestLabOrder", "Request a laboratory order (FHIR ServiceRequest shape). encounterId is required, except for a paper request of an outside doctor: outsideDoctorName and outsideDoctorPhone together, without encounterId; the order then has a visit for the laboratory only, and the right lab:outside_request is enough (V1250). Order reads give both back.", "lab:order", ["lab.order.requested"]),
    ("GET", "/orders"): ("listLabOrders", "Latest orders of the facility. newestUnreported is the id of the newest result the latest report does not carry (a verified value of an order that still waits for a sample, one added since, or a reviewed outside answer), null when there is none (V1510). Each order row gives testCodes (its ordered test codes, sorted), testNames (the hospital's own name of each, in the same order), specimenTypeCodes, accessionNos (sample numbers issued, rejected ones left out), patientRecordNumber, releasedAt (when its first report was released, null when none), firstReceivedAt (when the laboratory received its first sample that was not refused, null when none), one main result (mainResultTestCode, mainResultAnalyteCode, mainResultValueKind, mainResultValueNumeric or mainResultValueText, mainResultUnit, mainResultInterpretation, and mainResultStatus: ENTERED is not validated yet), administrativeSex, ageYears and ageEstimated where the patient register is connected and, for an order the laboratory returned to the doctor, returnReasonCode, returnNote and returnedAt (null otherwise). At most 500 rows, newest first; total is the full count. reportAcknowledged says whether somebody confirmed reading the latest report, and orderedByMe whether the caller asked for the order; the caller also sees the orders they asked for of patients no longer in their list. For a holder of lab:specimen, and for the doctor on their own orders, an order whose sample is awaited also gives paymentState (billing's word: PAID, PART_PAID, NOT_PAID, INSURED, EXEMPT, NO_PRICE, NOT_CHARGED, or UNKNOWN when billing did not answer; never an amount), paysLater (admitted, emergency, or an urgent order of a doctor of the hospital) and paymentHolds (the sample waits for the payment) (V1249).", "lab:read", []),
    ("GET", "/orders/status/{status}"): ("listLabOrdersByStatus", "Orders in one derived status, or with WITH_RESULTS every order that has a result to read: finished, or still waiting for a sample while another one is verified or an outside answer is reviewed (V1510). newestUnreported is the id of the newest result the latest report does not carry (a verified value of an order that still waits for a sample, one added since, or a reviewed outside answer), null when there is none (V1510). Each order row gives testCodes (its ordered test codes, sorted), testNames (the hospital's own name of each, in the same order), specimenTypeCodes, accessionNos (sample numbers issued, rejected ones left out), patientRecordNumber, releasedAt (when its first report was released, null when none), firstReceivedAt (when the laboratory received its first sample that was not refused, null when none), one main result (mainResultTestCode, mainResultAnalyteCode, mainResultValueKind, mainResultValueNumeric or mainResultValueText, mainResultUnit, mainResultInterpretation, and mainResultStatus: ENTERED is not validated yet), administrativeSex, ageYears and ageEstimated where the patient register is connected and, for an order the laboratory returned to the doctor, returnReasonCode, returnNote and returnedAt (null otherwise). At most 500 rows, newest first; total is the full count. reportAcknowledged says whether somebody confirmed reading the latest report, and orderedByMe whether the caller asked for the order; the caller also sees the orders they asked for of patients no longer in their list. For a holder of lab:specimen, and for the doctor on their own orders, an order whose sample is awaited also gives paymentState (billing's word: PAID, PART_PAID, NOT_PAID, INSURED, EXEMPT, NO_PRICE, NOT_CHARGED, or UNKNOWN when billing did not answer; never an amount), paysLater (admitted, emergency, or an urgent order of a doctor of the hospital) and paymentHolds (the sample waits for the payment) (V1249).", "lab:read", []),
    ("GET", "/patients/{id}/orders"): ("listLabOrdersOfPatient", "Orders of one patient, with those of a record that was merged into this one: patientId is the record an order was filed under, chartPatientId the patient asked for. Each order row gives testCodes (its ordered test codes, sorted), testNames (the hospital's own name of each, in the same order), specimenTypeCodes, accessionNos (sample numbers issued, rejected ones left out), patientRecordNumber, releasedAt (when its first report was released, null when none), firstReceivedAt (when the laboratory received its first sample that was not refused, null when none), one main result (mainResultTestCode, mainResultAnalyteCode, mainResultValueKind, mainResultValueNumeric or mainResultValueText, mainResultUnit, mainResultInterpretation, and mainResultStatus: ENTERED is not validated yet), administrativeSex, ageYears and ageEstimated where the patient register is connected and, for an order the laboratory returned to the doctor, returnReasonCode, returnNote and returnedAt (null otherwise). At most 500 rows, newest first; total is the full count. reportAcknowledged says whether somebody confirmed reading the latest report, and orderedByMe whether the caller asked for the order; the caller also sees the orders they asked for of patients no longer in their list. For a holder of lab:specimen, and for the doctor on their own orders, an order whose sample is awaited also gives paymentState (billing's word: PAID, PART_PAID, NOT_PAID, INSURED, EXEMPT, NO_PRICE, NOT_CHARGED, or UNKNOWN when billing did not answer; never an amount), paysLater (admitted, emergency, or an urgent order of a doctor of the hospital) and paymentHolds (the sample waits for the payment) (V1249).", "lab:read", []),
    ("GET", "/orders/{id}"): ("getLabOrder", "Order with tests and specimens; each specimen gives collectedByName, the collector's registered practitioner name (null when not collected or not registered), never a staff id, and collectedByMe, whether the caller collected it. returnReasonCode, returnNote and returnedAt give the laboratory's return to the doctor (null otherwise; also on the order lists); itemIds are the billing references of the ordered tests; outsideResults are the reviewed outside laboratory results attached to the order; closedTests are the tests nobody waits for any more (closureKind SAMPLE_NOT_COMING with reasonCode, or OUTSIDE_RESULT with sendoutId), and reportable says whether the verified results may be released now (V1510); emptyLinesAllowed is the empty-line rule stamped on this order when it was requested, and each panel gives requiredAnalytes and missingAnalytes (no verified value yet). paymentState, paysLater and paymentHolds as on the order lists (V1249)", "lab:read", []),
    ("POST", "/orders/{id}/accept"): ("acceptLabOrder", "Laboratory accepts the order; specimen ids and accession numbers are issued", "lab:specimen", ["lab.order.accepted", "lab.specimen.created"]),
    ("POST", "/orders/{id}/call"): ("callLabPatient", "Record a call of the patient to the collection point (CALLED or NO_ANSWER) while a specimen is awaited; never moves the order. The order reads give lastCalledAt, lastCallOutcome and lastCalledByName (registered name, never a staff id)", "lab:specimen", ["lab.patient.called"]),
    ("GET", "/outside-labs"): ("listOutsideLaboratories", "Outside laboratories of the facility (PROPOSED, ACTIVE, INACTIVE); hospital data, the store starts empty (V620)", "lab:read", []),
    ("POST", "/outside-labs"): ("proposeOutsideLaboratory", "Propose an outside laboratory; a different person approves it (V620)", "lab:config_propose", ["lab.outside_lab.proposed"]),
    ("POST", "/outside-labs/{id}/approve"): ("approveOutsideLaboratory", "Approve a proposed outside laboratory; never by its proposer (V620)", "lab:config_review", ["lab.outside_lab.approved"]),
    ("POST", "/outside-labs/{id}/retire"): ("retireOutsideLaboratory", "Stop using an outside laboratory (status change, never deleted) (V620)", "lab:config_review", ["lab.outside_lab.retired"]),
    ("GET", "/sendouts"): ("listSendouts", "Tests sent to outside laboratories, newest first, with their events (V620); the result event gives reportDocumentId, the scan of their report in the document store (V1178)", "lab:read", []),
    ("POST", "/sendouts"): ("createSendout", "Send a test of an existing order to an ACTIVE outside laboratory (TO_SEND) (V620). testCode names the ordered test, so that the reviewed answer closes it (V1510)", "lab:specimen", ["lab.sendout.requested"]),
    ("POST", "/sendouts/{id}/dispatch"): ("dispatchSendout", "Hand the sample to the courier (SENT) (V620)", "lab:specimen", ["lab.sendout.dispatched"]),
    ("POST", "/sendouts/{id}/result"): ("recordSendoutResult", "Record the outside result as written on their report (RESULT_RECEIVED) (V620); reportDocumentId names the scan of the report in the document store, never the file itself (V1178)", "lab:result_enter", ["lab.sendout.result_received"]),
    ("POST", "/sendouts/{id}/review"): ("reviewSendout", "Review the outside report and attach it to the record (REVIEWED); refused with report_mismatch when it does not match (V620). The answer closes its test, except for a CONFIRMATION, so the rest of the order is not held by it (V1510). lab.validatorJobs applies as for a validation (V1644)", "lab:verify", ["lab.sendout.reviewed", "lab.notice.outside_result"]),
    ("POST", "/sendouts/{id}/return"): ("returnSendoutAnswer", "The outside answer does not match: with a note, the send-out goes from RESULT_RECEIVED back to SENT so that the right answer can be recorded. The refused answer stays in the history and never reaches the order (V1246)", "lab:verify", ["lab.sendout.returned"]),
    ("POST", "/sendouts/{id}/cancel"): ("cancelSendout", "Cancel a send-out before its result is received (V620)", "lab:specimen", ["lab.sendout.cancelled"]),
    ("POST", "/orders/{id}/return"): ("returnLabOrderToDoctor", "Return an order to the ordering doctor while no sample is taken: REQUESTED, or ACCEPTED (closes it as CANCELLED, reason RETURNED_TO_DOCTOR; append-only return row, V860). A caller without the facility-wide laboratory view (lab:facility) needs lab:order instead", "lab:specimen", ["lab.order.returned", "lab.notice.order_returned"]),
    ("POST", "/orders/{id}/cancel"): ("cancelLabOrder", "Cancel an order before any specimen is collected", "lab:order", ["lab.order.cancelled"]),
    ("GET", "/expected-results"): ("listExpectedResults", "Assigned and offered open test items, at most 100 per page in itemId order; includes POLICY_REQUIRED items. A test is listed until a report has it or it is closed (V1510); enteredWaiting says that a value is entered and waits for a second person, never the value", "lab:order", []),
    ("GET", "/expected-results/after/{id}"): ("pageExpectedResults", "Continue after the last returned itemId", "lab:order", []),
    ("GET", "/expected-results/overdue"): ("listOverdueResults", "Overdue assigned and offered items with an explicit due time; at most 100 in itemId order", "lab:order", []),
    ("GET", "/expected-results/overdue/after/{id}"): ("pageOverdueResults", "Continue the overdue list after the last returned itemId", "lab:order", []),
    ("GET", "/expected-results/assigned"): ("listAssignedExpectedResults", "Assigned unresolved items for the verified actor in itemId order", "lab:order", []),
    ("GET", "/expected-results/assigned/after/{id}"): ("pageAssignedExpectedResults", "Assigned unresolved items for the verified actor in itemId order", "lab:order", []),
    ("GET", "/expected-results/offered"): ("listOfferedExpectedResults", "Offered unresolved items for the verified actor in itemId order", "lab:order", []),
    ("GET", "/expected-results/offered/after/{id}"): ("pageOfferedExpectedResults", "Offered unresolved items for the verified actor in itemId order", "lab:order", []),
    ("POST", "/expected-results/{id}/plan"): ("planExpectedResult", "Accountable clinician attests a locally authorized due time and versioned policy reference once per item", "lab:order", []),
    ("POST", "/expected-results/{id}/offer"): ("offerExpectedResult", "Offer or redirect work to a named clinician; current owner retains responsibility", "lab:order", []),
    ("POST", "/expected-results/{id}/accept"): ("acceptExpectedResult", "Named, authorized clinician accepts the offered item", "lab:order", []),
    ("POST", "/expected-results/{id}/decline"): ("declineExpectedResult", "Named clinician declines the offer; original owner retains responsibility", "lab:order", []),
    ("POST", "/expected-results/{id}/chase"): ("chaseExpectedResult", "Current owner records a follow-up attempt. The item remains outstanding until report release or order cancellation", "lab:order", []),
    ("POST", "/specimens/{id}/collect"): ("collectSpecimen", "Positive identification: two distinct verified identifiers and the label accession read back. Payment comes first while the workflow rule lab.payment_before_collection is on (V1249): 409 payment_required (not paid) or payment_price_missing (no price yet), unless the patient is admitted or an emergency, the order is urgent, or billing does not answer; paymentOverrideReason (3 to 500 characters) lets the sample be taken and is recorded with the person", "lab:specimen", ["lab.specimen.collected"]),
    ("POST", "/specimens/{id}/receive"): ("receiveSpecimen", "Receipt at the bench: label read back, condition acceptable. The collector may receive their own sample only as laboratory staff (lab:facility) and while samePersonMayReceive is on; otherwise self_receipt_refused (V1221)", "lab:specimen", ["lab.specimen.received"]),
    ("POST", "/specimens/{id}/close"): ("closeLabSpecimen", "The awaited sample will not come: its tests are closed with a reason and the other results of the order are not held any longer. Refused with only_sample when no other test remains (cancel the order instead) and with specimen_closed when it is closed already. A caller without the facility-wide laboratory view (lab:facility) needs lab:order instead (V1510)", "lab:specimen", ["lab.specimen.closed", "lab.notice.sample_closed", "lab.order.processed", "lab.order.verified", "lab.notice.results_ready"]),
    ("POST", "/specimens/{id}/reject"): ("rejectSpecimen", "Reject a collected or received sample with a governed reason; the recollection specimen is created. A received sample can be rejected while none of its values is validated and the order is not finished (otherwise specimen_has_results); waiting values are closed (V1246)", "lab:specimen", ["lab.result.superseded", "lab.notice.result_withdrawn", "lab.specimen.rejected", "lab.specimen.created", "lab.order.recollect_required", "lab.notice.specimen_rejected"]),
    ("GET", "/worklist"): ("getBenchWorklist", "Received specimens awaiting results (no analyzer binding: M36), at most 500, with requestedAt (when the order was placed) beside receivedAt, testNames, patientRecordNumber and, where the patient register is connected, administrativeSex, ageYears and ageEstimated", "lab:read", []),
    ("POST", "/specimens/{id}/results"): ("enterLabResult", "Enter a raw result (FHIR Observation shape); flags only from governed policies, for the recorded sex and age of the patient. A critical value alerts the ordering doctor at once, marked as not yet validated (V1246). With an analyser named: qc_failed (409) while its control has failed and qcStopOnFail is on, analyzer_out_of_service (409) when it was reported unusable, also with qcStopOnFail off (V1643). Without an analyser (typed by hand), for a test that an analyser with a failed control runs, lab.manualEntryWhenQcFailed applies (V1643): manual_entry_qc_refused (409) when REFUSED, manual_entry_reason_required (422) when a reason of 3 to 300 characters is needed and missing; the rule in force is stamped on the result by the database. An analyser runs a test when a result of that test was entered on it or a message of that test came from it; an analyser with no such history counts for every test. The supersede and the amendment of a result follow the same rule", "lab:result_enter", ["lab.result.entered", "lab.critical.created", "lab.notice.critical_team", "lab.order.processed"]),
    ("POST", "/results/submissions"): ("submitInboundLabResult", "Inbound contract for the analyzer gateway (M36): idempotent per source message, source-attributed, held for verification. machineNote is the flag text of the machine. A message whose sample number is unknown is kept for a person to match (held=true, V1179)", "lab:result_submit", ["lab.result.entered", "lab.analyser_message.received"]),
    ("POST", "/results/{id}/supersede"): ("supersedeLabResult", "Correct an unverified entry; a doctor already alerted about the first value is told (V1246)", "lab:result_enter", ["lab.critical.created", "lab.notice.critical_team", "lab.notice.result_withdrawn", "lab.result.superseded", "lab.result.entered"]),
    ("POST", "/results/{id}/verifications"): ("verifyLabResult", "Second step: verify or return a result (entry != verifier unless the hospital switched ownResultValidationAllowed on; always another person for a value typed by hand after a failed control under REASON_AND_SECOND_PERSON, V1643; qualified verifier; enforced in the database). Once the hospital picked jobs (lab.validatorJobs, V1644) only a holder of one of them validates, also without lab:verify when they hold lab:read; others get validator_job_required (403). The job used is stamped on the decision. An analyser result nobody accepted is refused with acceptance_required unless the hospital switched lab.analyserSecondPerson off", "lab:verify", ["lab.notice.results_ready", "lab.notice.ward_results_ready", "lab.result.verified", "lab.result.returned", "lab.notice.result_withdrawn", "lab.critical.created", "lab.notice.critical_team", "lab.order.verified"]),
    ("POST", "/results/{id}/accept"): ("acceptAnalyserResult", "Accept a waiting analyser result (V1167): it stays ENTERED and waits for validation by another person. A critical value needs criticalToldTo. A holder of lab:verify may accept too; whoever accepts cannot verify (separation_of_duties)", "lab:result_enter", ["lab.result.accepted"]),
    ("POST", "/results/{id}/critical"): ("markLabResultCritical", "Laboratory staff mark a result critical, with the reason (V1356): a result in words (a positive culture, a malaria film) or a value without a limit is never compared with a critical limit. The ordering doctor is told at once and the alert is acknowledged and escalated like any other. A holder of lab:verify may mark too. already_decided when the result already has an alert; result_state for a replaced result or a test not done", "lab:result_enter", ["lab.critical.created", "lab.notice.critical_team"]),
    ("GET", "/results/first/{orders}"): ("listFirstLabResultOfOrders", "The value in force of each named order (the analyte entered first): the value of the latest released report, else a verified, else an entered one; beingCorrected is true while a correction of it waits. In one read: 1 to 20 order ids, comma separated; more, or anything that is not an id, answers 422. An order without a result, or outside the caller's scope, has no row", "lab:read", []),
    ("GET", "/results/pending"): ("listPendingLabResults", "What waits for a second person, with values (oldest first, at most 500): entered results, and verified results the latest released report does not carry yet (a correction, or a sample that came after that report, once a new version may be released). Nothing is released by itself. waitingFor is ACCEPTANCE, VALIDATION or CORRECTED_REPORT (release a new version of the report); a correction gives amendsResultId, amendmentReasonCode and the replaced value. criticalCheck says whether a critical limit was compared with the value (MARKED when a person marked it critical, CHECKED, NOT_EVALUATED, NOT_APPLICABLE for a test not done); when NOT_EVALUATED no critical alert follows by itself (staff can mark it: results/{id}/critical) and criticalCheckReason is WORD_RESULT, OTHER_UNIT or NO_LIMIT", "lab:read", []),
    ("POST", "/results/{id}/amendments"): ("amendLabResult", "Amend a verified result with a new entry that must itself be verified. valueKind NOT_PERFORMED withdraws the value: the doctor is told at once (V1246)", "lab:amend", ["lab.critical.created", "lab.notice.critical_team", "lab.notice.result_withdrawn", "lab.result.entered", "lab.result.amended"]),
    ("GET", "/orders/{id}/results"): ("listLabResults", "Results of an order with provenance: analyzerCode (the analyser named at the entry, null when typed by hand), manualQcAnalyzerCode, manualQcRule and manualQcReason (V1643: a value typed by hand while the control of that analyser had failed, the rule in force then and the written reason, null otherwise; with REASON_AND_SECOND_PERSON ownValidationAllowed is false), valueNumeric or valueText by valueKind, acceptance of an analyser value (acceptedBy, acceptanceRequired), the registered names of who entered, accepted and verified (enteredByName, acceptedByName, verifiedByName, null when not registered) and the previous verified value of the same analyte; delta reported NOT_CONFIGURED. criticalCheck says whether a critical limit was compared with the value (MARKED when a person marked it critical, CHECKED, NOT_EVALUATED, NOT_APPLICABLE for a test not done); when NOT_EVALUATED no critical alert follows by itself (staff can mark it: results/{id}/critical) and criticalCheckReason is WORD_RESULT, OTHER_UNIT or NO_LIMIT. paperSheet is the number of the paper sheet a value was copied from, or null (V1398)", "lab:read", []),
    ("GET", "/results/{id}"): ("getLabResultOrder", "The order a result belongs to (result id and order id only), in the care scope of the caller", "lab:read", []),
    ("GET", "/critical"): ("listCriticalNotifications", "All critical-result notifications. resultState is NOT_VALIDATED, VALIDATED (with validatedAt) or REPLACED (with the value that took its place) (V1246)", "lab:read", []),
    ("GET", "/critical/open"): ("listOpenCriticalNotifications", "Open and escalated critical-result notifications, each with its calls (attemptLog) and what the reader may record (canRecordCall, canRecordPhoneAcknowledgement, canAcknowledge, and callNeedsColleague when this reader entered the paper request and another person must record the call)", "lab:read", []),
    ("POST", "/critical/{id}/attempts"): ("recordCriticalAttempt", "Append a manual communication attempt; REACHED names the clinician reached. The outside doctor of a paper request is named by the person who entered it (recipientId), who may record the call too unless paperRequestCallSecondPerson is on (V1252). A holder of lab:critical_ack may record one too", "lab:critical_call", ["lab.critical.attempted"]),
    ("POST", "/critical/{id}/acknowledge"): ("acknowledgeCriticalResult", "Clinical acknowledgement with read-back (recipient, a clinician with the patient in care, or any holder once escalated; always in their own name). With reachedStaffId the laboratory records a read-back taken by telephone and needs lab:critical_call instead: methodCode records the call in the same step, otherwise an earlier REACHED call to that clinician is needed; before escalation the requesting doctor or another registered clinician counts (V1167, V1246; setting lab.criticalPhoneAcknowledgement)", "lab:critical_ack", ["lab.critical.acknowledged"]),
    ("GET", "/order-flow-settings"): ("getOrderFlowSettings", "Hospital order-flow settings in force: laboratory auto-accept and imaging walk-in (V498)", "clinical:order_flow_settings", []),
    ("POST", "/order-flow-settings"): ("changeOrderFlowSettings", "Store a new version of the order-flow settings; applies to the next order", "clinical:order_flow_settings", []),
    ("GET", "/critical/sweep/last"): ("getLastCriticalSweep", "When the critical-result escalation sweep last ran in this facility (read-only)", "lab:read", []),
    ("POST", "/critical/sweep"): ("sweepCriticalEscalations", "Record the escalation (outbox event) of notifications whose time has elapsed (the laboratory's timer, or the setting criticalEscalationMinutes while it has none); they stay OPEN and unacknowledged", "lab:critical_sweep", ["lab.critical.escalated"]),
    ("POST", "/orders/{id}/report"): ("releaseLabReport", "Release the first report of an order: every verified value, each test complete. A test whose sample is still missing follows as an amendment (V1510) (FHIR DiagnosticReport shape); M31 lineage by reference. lab.validatorJobs: once jobs are picked, only a holder of one of them releases, also without lab:release; others get validator_job_required (V1644)", "lab:release", ["lab.report.released"]),
    ("GET", "/orders/{id}/critical"): ("listOrderCriticalNotifications", "The critical-result notifications of one order, for its report. Same rows as listCriticalNotifications", "lab:read", []),
    ("GET", "/orders/{id}/reports"): ("listLabReports", "Report lineage of an order, with the registered names of who released and who acknowledged (releasedByName, acknowledgedByName); notReported lists the ordered result lines (testCode, analyteCode) this report version has no value for, with state NOT_REPORTED (an empty line of a reported test), TO_FOLLOW (the test is not in this report yet) or CLOSED (V1510)", "lab:read", []),
    ("POST", "/reports/{id}/acknowledge"): ("acknowledgeLabReport", "Closed-loop acknowledgement that a clinician read the latest released report version (once per version; a repeat replays)", "lab:order", []),
    ("POST", "/reports/{id}/amendments"): ("amendLabReport", "New report version that amends the latest one; original preserved; recipients re-notified. lab.validatorJobs applies as for the first release (V1644)", "lab:amend", ["lab.notice.ward_results_corrected", "lab.report.amended"]),
    ("GET", "/qc-runs"): ("listQcRuns", "Quality-control runs of the facility, newest first (V512)", "lab:read", []),
    ("POST", "/qc-runs"): ("recordQcRun", "Record one quality-control run; the outcome is derived from measured value, target and tolerance when all three are given. A failed run stops the analyzer; it returns when the latest run of every control level passes (V1691)", "lab:result_enter", ["lab.qc.recorded"]),
    ("GET", "/results/submissions"): ("listPendingAnalyzerResults", "Analyser results waiting for review: inbound submissions still ENTERED (newest first, at most 500), patients in the caller scope only; read-only. Each gives machineNote, the reference bounds (referenceLower, referenceUpper) and the previous verified value of the same analyte (previousValueNumeric or previousValueText, previousUnit, previousObservedAt)", "lab:read", []),
    ("POST", "/qc-levels/retire"): ("retireQcLevel", "A control level this analyzer does not use any more, with the reason: its runs up to now no longer hold the machine (V1691). It returns no machine by itself, a control must pass afterwards. Refused with qc_level_planned while the level is in the daily plan", "lab:config_propose", []),
    ("GET", "/analyzers"): ("listAnalyzers", "Registered analyzers with their latest QC outcome and recent equipment events (V512); failedControlLevels names the control levels that still hold a stopped analyzer (V1691)", "lab:read", []),
    ("POST", "/analyzers"): ("registerAnalyzer", "Register an analyzer of this laboratory", "lab:config_propose", ["lab.analyzer.registered"]),
    ("POST", "/analyzers/{id}/fault"): ("reportAnalyzerFault", "Record an analyzer fault; an unusable machine leaves service", "lab:result_enter", ["lab.equipment.event", "lab.notice.analyser_fault"]),
    ("POST", "/analyzers/{id}/service"): ("recordAnalyzerService", "Record maintenance done and the next service date", "lab:result_enter", ["lab.equipment.event"]),
    ("POST", "/analyzers/{id}/return"): ("returnAnalyzerToService", "Return an analyzer to service after a fault (not after a failed control)", "lab:result_enter", ["lab.equipment.event"]),
    ("GET", "/reports/today"): ("labReportToday", "Drawn laboratory reports for today (from midnight in the hospital time zone, given as timeZone): totals, by section, specimen type, test and requesting unit, stage times, late samples against the STAT, urgent and catalogue targets, rejected with reasons and shares, critical, staff activity, QC by analyzer and by control level. In byTest and staff, verified counts each result once and corrections counts the verified corrections apart. Lists hold at most 500 rows; pendingTotal and criticalTotal are the full counts", "lab:read", []),
    ("GET", "/reports/week"): ("labReportWeek", "Drawn laboratory reports for this week (from Monday, hospital time zone)", "lab:read", []),
    ("GET", "/reports/month"): ("labReportMonth", "Drawn laboratory reports for this month (hospital time zone)", "lab:read", []),
    ("GET", "/lab-settings"): ("getLabSettings", "Laboratory settings in force: validatorJobs (V1644: the jobs that may validate and release; empty by default) validatorJobHoldersChecked (false: this installation cannot refuse a list nobody holds, the page warns) and readerIsPickedValidator (this reader holds one of them and is offered the validating steps), manualEntryWhenQcFailed (V1643: ALLOWED, REASON_AND_SECOND_PERSON by default, or REFUSED), ownResultValidationAllowed (off by default) and criticalEscalationMinutes (V1246: the minutes that apply now; readerMayRelease: whether this reader may validate and release under resultReleaseRoles and managerMayValidate; criticalEscalationSource says from where: PANEL = this setting, TIMER = an ESCALATION_TIMER approved before the hospital set it, DEFAULT), samePersonMayReceive and managerMayApproveOwnProposal (V1221, both on by default), paperRequestCallSecondPerson (V1252, off by default), outsideLabSecondPerson (V1550, on by default: another person approves an outside laboratory), STAT turnaround target and stop-on-failed-control (V512), analyserSecondPerson and phoneAcknowledgement (V1167, both on by default) and the department choices of V1178: resultReleaseRoles, retireSecondPerson, urgentTurnaroundMinutes, showSampleTypesTab, showEquipmentAdministration, showControlRunTable, settingsVisibleTo, stockRequestsPage, reagentStoreCategories, managerMayValidate (V1208) and emptyLinesAllowed (V1213, on by default: a test may be released with empty lines when at least one is verified; stamped on each new order). readerIsSupervisor and settingsShown say what applies to the caller. choicesAsked lists the checks somebody asked to take away and that wait for another person (key, field, asked, by, at, reasonCode); <field>_waits says whether taking that check away now would wait (V1590). Also read with lab:config_propose or lab:config_review; no result is in it.", "lab:read", []),
    ("POST", "/lab-settings"): ("changeLabSettings", "Store a new version of the laboratory settings with a reason (optimistic version). A switch that is not sent keeps its value. Taking a check away (qcStopOnFail, analyserSecondPerson, retireSecondPerson, paperRequestCallSecondPerson or outsideLabSecondPerson off; phoneAcknowledgement, managerMayValidate, emptyLinesAllowed, samePersonMayReceive, managerMayApproveOwnProposal or ownResultValidationAllowed on; manualEntryWhenQcFailed to ALLOWED) takes two people while the rule settings.switch_off_second_person is on: 202 and nothing changes until another person makes the same change on the same version. validatorJobs (V1644) is changed by one person; who may not validate now cannot pick a job that lets them (self_grant_refused, 403), and a list whose jobs nobody with an active account in the hospital holds is refused (validator_jobs_without_holder, 422) where the service reads the identity database. Such a change is sent without other changes (send_change_alone)", "lab:config_propose", ["lab.settings.changed"]),
    ("GET", "/config/standard-critical-limits"): ("listStandardCriticalLimits", "Standard critical limits for adults and children from published lists (named in sources), for the active blood tests of the hospital in the unit of their active reference range. To be confirmed: a limit is in force only once proposed and approved like any other. A line that has or had a critical limit entered by the hospital is not offered (V1693)", "lab:read", []),
    ("GET", "/config/retirements"): ("listLabRetirementProposals", "Proposals to retire a configuration version, open ones first, with what they would retire (V1178)", "lab:read", []),
    ("GET", "/analyser-messages"): ("listAnalyserMessages", "Analyser messages whose sample number the laboratory does not know, WAITING first, then MATCHED and REJECTED (V1179). Facility-wide laboratory view (lab:facility) only. At most 500; total and waiting are the full counts", "lab:read", []),
    ("GET", "/analyser-connections"): ("listAnalyserConnections", "Connection log: each source with its last message and today's count, and the latest messages (at most 500; total is the full count). Reports what arrived, never whether a line is up. Needs lab:facility too", "lab:read", []),
    ("GET", "/reports/range/{range}"): ("labReportRange", "The drawn laboratory reports between two hospital days, both included (yyyy-MM-dd_yyyy-MM-dd, at most one year)", "lab:read", []),
    ("GET", "/reports/range/{range}/{section}"): ("labReportRangeSection", "The same reports for one laboratory section (sectionCode of the test catalogue). Quality control belongs to analyzers and is not cut by section", "lab:read", []),
    ("GET", "/day-figures"): ("getLabDayFigures", "Dashboard tiles: samplesReceived, resultsVerified (first verification only), corrections (verified corrections of a verified result, never counted as a second result), inProgress and pending for today so far and for the previous day up to the same hour (hospital time zone), and late, the orders past their target now. inProgress is the number of samples on the bench worklist. Needs lab:facility too", "lab:read", []),
    ("GET", "/qc-summary"): ("getQcSummary", "Quality control today against the daily control plan: analyzersPlanned, analyzersDone, controlsDue, failedToday, warningsThisWeek, and each planned control with its target, tolerance and today's run (V1178)", "lab:read", []),
    ("GET", "/tasks"): ("listLabTasks", "Laboratory tasks, open ones first: every task for the facility-wide laboratory view or the supervisor, otherwise the caller's own. At most 500; total is the full count (V1178)", "lab:read", []),
    ("POST", "/config/versions/{id}/retirement"): ("proposeLabRetirement", "Propose to retire an active version, with its source and a note; nothing changes until another person approves (V1178)", "lab:config_propose", ["lab.retirement.proposed"]),
    ("POST", "/config/retirements/{id}/review"): ("reviewLabRetirement", "APPROVE retires the version in the same step, REJECT needs a note; by another person, or by the laboratory manager who proposed it while managerMayApproveOwnProposal is on (V1178, V1221)", "lab:config_review", ["lab.retirement.approved", "lab.retirement.rejected", "lab.config.retired"]),
    ("POST", "/analyser-messages/{id}/match"): ("matchAnalyserMessage", "Tie a waiting message to a received sample and say how it was checked: the value becomes an ENTERED result in the caller's name, so another person verifies it (V1179). Needs lab:facility too", "lab:result_enter", ["lab.analyser_message.matched", "lab.result.entered"]),
    ("POST", "/analyser-messages/{id}/reject"): ("rejectAnalyserMessage", "Close a waiting message that belongs to no sample, with a reason; it stays on record (V1179). Needs lab:facility too", "lab:result_enter", ["lab.analyser_message.rejected"]),
    ("POST", "/qc-plan"): ("changeQcPlan", "Set the daily control of one analyzer and level (new version; expectedVersion 0 when there was none). daily false ends it (V1178)", "lab:config_propose", ["lab.qc_plan.changed"]),
    ("POST", "/tasks"): ("createLabTask", "Write a laboratory task and give it to a person or to nobody yet (V1178)", "lab:config_propose", ["lab.task.created"]),
    ("POST", "/tasks/{id}/assign"): ("assignLabTask", "Give an open task to another person, or to nobody when assigneeId is not sent (V1178)", "lab:config_propose", ["lab.task.assigned"]),
    ("POST", "/tasks/{id}/progress"): ("progressLabTask", "STARTED or DONE by the person the task is given to; CANCELLED by the laboratory supervisor (V1178)", "lab:read", ["lab.task.progressed"]),
}
INTEGER = {"revision", "timerSeconds", "m31DocumentVersion", "expectedVersion", "statTurnaroundMinutes", "readyInMinutes", "urgentTurnaroundMinutes", "criticalEscalationMinutes", "ageFromDays", "ageToDays"}
BOOLEAN = {"conditionAcceptable", "readBackConfirmed", "qcStopOnFail", "usable", "analyserSecondPerson", "phoneAcknowledgement",
           "daily", "retireSecondPerson", "showSampleTypesTab", "showEquipmentAdministration", "showControlRunTable", "managerMayValidate", "emptyLinesAllowed", "samePersonMayReceive", "managerMayApproveOwnProposal", "paperRequestCallSecondPerson", "outsideLabSecondPerson", "ownResultValidationAllowed", "includesLower", "includesUpper"}
ARRAY = {"tests", "identifiersVerified", "reagentStoreCategories"}
DATETIME = {"dueAt", "collectedAt", "observedAt"}
UUIDS = {"recipientId", "commandId", "patientId", "encounterId", "m31DocumentId", "reachedStaffId", "assigneeId", "reportDocumentId"}
ENUM = {"outcome": ["CONTACTED_LAB", "NO_RESPONSE", "ESCALATED"], "qcOutcome": ["PASSED", "WARNING", "FAILED"], "callOutcome": ["CALLED", "NO_ANSWER"], "decision": None, "valueKind": ["QUANTITY", "TEXT", "NOT_PERFORMED"], "priority": ["ROUTINE", "URGENT", "ASAP", "STAT"],
        "taskKind": ["BENCH", "SAMPLES", "QUALITY_CONTROL", "EQUIPMENT", "STOCK", "OTHER"], "progress": ["STARTED", "DONE", "CANCELLED"], "resultReleaseRoles": ["SUPERVISOR_AND_TECHNICIANS", "SUPERVISOR_ONLY"], "settingsVisibleTo": ["SUPERVISOR_ONLY", "ALL_LABORATORY"], "stockRequestsPage": ["SHARED", "LABORATORY"], "appliesToSex": ["MALE", "FEMALE"]}


def strings(expr: str):
    return re.findall(r'"([^"]+)"', expr)


def split_args(src: str, start: int):
    """Top-level comma split of a call whose '(' is at start-1; returns (args, end_index)."""
    args, depth, cur, i, in_str = [], 0, "", start, False
    while i < len(src):
        ch = src[i]
        if in_str:
            cur += ch
            if ch == "\\":
                cur += src[i + 1]
                i += 1
            elif ch == '"':
                in_str = False
        elif ch == '"':
            in_str = True
            cur += ch
        elif ch in "([{":
            depth += 1
            cur += ch
        elif ch in ")]}":
            if depth == 0:
                args.append(cur.strip())
                return args, i
            depth -= 1
            cur += ch
        elif ch == "," and depth == 0:
            args.append(cur.strip())
            cur = ""
        else:
            cur += ch
        i += 1
    raise ValueError("unbalanced")


def variables():
    env = {}
    for m in re.finditer(r'Set<String>\s+(\w+)\s*=\s*s\(([^)]*)\)', HANDLER):
        env[m.group(1)] = set(strings(m.group(2)))
    for m in re.finditer(r'(\w+)\s*=\s*s\(([^)]*)\)\s*,\s*(\w+)\s*=\s*s\(([^)]*)\)', HANDLER):
        env[m.group(1)] = set(strings(m.group(2)))
        env[m.group(3)] = set(strings(m.group(4)))
    for m in re.finditer(r'Set<String>\s+(\w+)\s*=\s*new HashSet<>\((\w+)\);\s*\1\.add\("(\w+)"\);', HANDLER):
        if m.group(2) in env:
            env[m.group(1)] = env[m.group(2)] | {m.group(3)}
    return env


def resolve(expr: str, env):
    expr = expr.strip()
    if expr.startswith("s("):
        return set(strings(expr))
    return set(env[expr])


def java_path(expr: str):
    """Evaluates a Java concatenation of string literals, U and BASE into a route-regex string with (U) / (KIND) markers."""
    out = ""
    for part in re.findall(r'"((?:[^"\\]|\\.)*)"|\b(U|BASE)\b', expr):
        lit, name = part
        out += lit if not name else ("U" if name == "U" else "")
    return out


def routes():
    env = variables()
    found = []
    for m in re.finditer(r'(?<![\w.])get\(', HANDLER):
        args, _ = split_args(HANDLER, m.end())
        if len(args) == 2 and args[0].startswith('"'):
            found.append(("GET", norm_path(java_path(args[0])), set(), set()))
    for m in re.finditer(r'(?<![\w.])post\(', HANDLER):
        args, _ = split_args(HANDLER, m.end())
        if len(args) >= 4 and args[0].startswith('"'):
            found.append(("POST", norm_path(java_path(args[0])), resolve(args[1], env) | {"commandId"}, resolve(args[2], env)))
    for m in re.finditer(r'routes\.add\(new Route\("POST", Pattern\.compile\(', HANDLER):
        args, end = split_args(HANDLER, m.end())
        if re.search(r"\bpath\b", args[0]):
            continue  # the generic helper definitions, not a concrete route
        # args[0] is the pattern expression (the closing paren ends the compile call); the remaining Route members follow it
        rest, _ = split_args(HANDLER, end + 1)
        rest = [r for r in rest if r]
        found.append(("POST", java_path(args[0]).strip("^$"), resolve(rest[0], env), resolve(rest[1], env)))
    return found


def norm_path(raw: str):
    return raw.replace("(" + UUID_RE + ")", "(U)").replace("([A-Z_]{4,30})", "(KIND)").replace("(" + RANGE_RE + ")", "(RANGE)").replace("([A-Za-z0-9_-]{1,64})", "(SECTION)").replace("([0-9a-f,-]{36,739})", "(ORDERS)")


def final_template(path: str):
    if path == "/config/(KIND)":
        return "/config/{kind}"
    if path == "/orders/status/(KIND)":
        return "/orders/status/{status}"
    return path.replace("(U)", "{id}").replace("(RANGE)", "{range}").replace("(SECTION)", "{section}").replace("(ORDERS)", "{orders}")


def prop(name: str):
    if name in INTEGER:
        return {"type": "integer", "minimum": 0}
    if name in BOOLEAN:
        return {"type": "boolean"}
    if name == "requiredAnalytes":
        return {"type": "array", "minItems": 1, "maxItems": 50, "uniqueItems": True,
                "items": {"type": "string", "pattern": "^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$"},
                "description": "Required only for TEST proposals. The result lines of the test. Release needs every line verified, or at least one when the order allows empty lines (emptyLinesAllowed)."}
    if name == "validatorJobs":
        return {"type": "array", "maxItems": 40, "uniqueItems": True, "items": {"type": "string", "pattern": "^[A-Z][A-Z0-9_]{2,47}$"},
                "description": "lab.validatorJobs (V1644): codes of the hospital's jobs that may validate and release results. Empty: no job picked, the rights and resultReleaseRoles decide (the default). Not sent: kept"}
    if name in ARRAY:
        return {"type": "array", "items": {"type": "string"}, "maxItems": 50}
    if name == "policyRef":
        return {"type": "string", "pattern": "^[A-Za-z0-9][A-Za-z0-9:/_.-]{5,159}$"}
    if name in DATETIME:
        return {"type": "string", "format": "date-time"}
    if name in UUIDS:
        return {"type": "string", "format": "uuid"}
    if name in ENUM and ENUM[name]:
        return {"type": "string", "enum": ENUM[name]}
    if name == "decision":
        return {"type": "string", "description": "ACTIVATE | REJECT on configuration review; APPROVE | REJECT on a proposal to retire; VERIFIED | RETURNED on result verification"}
    if name == "manualQcReason":
        return {"type": "string", "minLength": 3, "maxLength": 300, "description": "Why the value is typed by hand although the control of an analyser that runs this test has failed (lab.manualEntryWhenQcFailed, V1643). Needed when the hospital asks for a reason; kept with the result and shown to the validator; not kept when no control has failed"}
    if name == "manualEntryWhenQcFailed":
        return {"type": ["string", "boolean"], "enum": ["ALLOWED", "REASON_AND_SECOND_PERSON", "REFUSED", True],
                "description": "lab.manualEntryWhenQcFailed (V1643): a result typed by hand for a test that an analyser with a failed control runs is allowed, needs a written reason and another person for the validation (default), or is refused. Going to ALLOWED takes two people; true means ALLOWED (the second person who finishes that wish sends true, as for every other check)"}
    if name == "paperSheet":
        return {"type": "string", "minLength": 1, "maxLength": 60, "description": "Number of the paper sheet the result was copied from after a power cut; observedAt is then the real time written on it (V1398)"}
    if name == "paymentOverrideReason":
        return {"type": "string", "minLength": 3, "maxLength": 500}
    if name.endswith("Digest"):
        return {"type": "string", "pattern": "^[0-9a-f]{64}$"}
    return {"type": "string", "maxLength": 400}


def build():
    spec = {
        "openapi": "3.1.0",
        "info": {
            "title": "Medicuria M11 laboratory, specimens and result verification (GATED BUILD, DO NOT ENABLE until Issue #71 sign-off)",
            "version": "1.0.0",
            "description": ("Engineering contract for LabHttpHandler. DISABLED BY DEFAULT: every route answers 503 module_not_authorized unless both MEDICURIA_M11_ENABLED=true and "
                            "MEDICURIA_M11_AUTHORIZATION_REF are configured. Tenant, facility, actor and capabilities come only from the verified bearer. Bodies are closed JSON. "
                            "Tests, panels, analytes, units, reference intervals, critical limits, rejection reasons and the escalation timer are governed configuration that ships EMPTY; "
                            "this API never infers a flag and never supplies a clinical value. Shapes follow HL7 FHIR R4 ServiceRequest / Specimen / Observation / DiagnosticReport; "
                            "workflow follows ISO 15189 / CLSI GP33 style positive specimen identification and two-step verification; hazard H05 (missed critical result). "
                            "Analyzer integration is M36 (inbound submission contract only); the signed report document is M31 (lineage by reference)."),
        },
        "x-gated-build": {"issue": 71, "enableFlag": "MEDICURIA_M11_ENABLED", "authorizationRef": "MEDICURIA_M11_AUTHORIZATION_REF", "hazards": ["H05"]},
        "components": {"securitySchemes": {"bearerAuth": {"type": "http", "scheme": "bearer"}}},
        "paths": {},
    }
    seen = set()
    for method, path, required, optional in routes():
        t = final_template(path)
        key = (method, t)
        assert key in META, key
        assert key not in seen, key
        seen.add(key)
        opid, summary, cap, events = META[key]
        op = {
            "operationId": opid,
            "summary": summary,
            "x-required-capability": cap,
            "x-outbox-events": events,
            "security": [{"bearerAuth": []}],
            "responses": {
                "400": {"description": "Malformed request, unknown or duplicate member, or caller-supplied scope header/field"},
                "401": {"description": "Authentication required"},
                "403": {"description": "Missing capability, separation-of-duties or qualification refusal"},
                "404": {"description": "Not found in the scope of the verified caller"},
                "409": {"description": "State conflict, lost race, replay with a different body, or maker-checker refusal"},
                "422": {"description": "Refused by governed configuration (including configuration_empty) or by validation"},
                "503": {"description": "module_not_authorized (disabled build) or unavailable (fail closed)"},
                "200" if method == "GET" else "201": {"description": "OK" if method == "GET" else "Created; 200 with replay=true when the command id was already applied"},
            },
        }
        if method == "POST":
            op["responses"]["415"] = {"description": "Content-Type must be application/json"}
        if "expectedVersion" in optional:
            # optimistic concurrency (audit SY-04): the version of the order/specimen the user acted on
            op["responses"]["409"] = {"description": "State conflict, lost race, replay with a different body, or stale_version: the row changed since the caller read the given expectedVersion"}
        if opid == "changeLabSettings":
            op["responses"]["202"] = {"description": "Kept, not in force: waiting=true, another person with lab:config_propose must make the same change (V1590)"}
        params = [{"name": n, "in": "path", "required": True, "schema": {"type": "string"}} for n in re.findall(r"\{(\w+)\}", t)]
        if params:
            op["parameters"] = params
        if method == "POST":
            members = sorted(required | optional)
            op["requestBody"] = {"required": True, "content": {"application/json": {"schema": {
                "type": "object", "additionalProperties": False, "required": sorted(required),
                "properties": {n: prop(n) for n in members}}}}}
        spec["paths"].setdefault(BASE + t, {})[method.lower()] = op
    return spec


if __name__ == "__main__":
    OUT.write_text(json.dumps(build(), indent=1) + "\n", encoding="utf-8", newline="\n")
    print("wrote", OUT.relative_to(ROOT))
