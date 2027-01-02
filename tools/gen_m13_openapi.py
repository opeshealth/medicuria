"""Generates contracts/openapi/medicuria-m13-pharmacy-v1.json from the Spring mappings and request records of services/pharmacy-core (GATED BUILD, Issue #71).

Routes come from Api.java and closed request bodies from the Java records it binds, so the contract cannot silently drift. tests/test_m13_pharmacy_contract.py compares a fresh generation.
Run: python tools/gen_m13_openapi.py
"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
JAVA = ROOT / "services/pharmacy-core/src/main/java/org/medicuria/pharmacy"
OUT = ROOT / "contracts/openapi/medicuria-m13-pharmacy-v1.json"
BASE = "/api/v1/pharmacy"
MAPPING = re.compile(r'@(Get|Post|Put)Mapping\("([^"]+)"\)\s*\n\s*public ResponseEntity<[^\n]*?> (\w+)\(([^\n]*)\)\{')
BODY = re.compile(r"@RequestBody(?:\(required=false\))? (?:\w+\.)?(\w+) b")
# Request fields a caller may leave out: an older feed relay does not send the prescriber's own status word.
OPTIONAL = {"sourceStatus"}
# The same, for one record only: an older screen sends no reason, and a count scope has only the parts that narrow it.
OPTIONAL_IN = {("ReleaseReservation", "reason"), ("ReleaseQuarantine", "reason"), ("StartCount", "locationCode"), ("StartCount", "medicineClass"),
               ("ReleaseRequest", "allergyUnreadAcknowledged"), ("ReleaseRequest", "substituteCheckDigest"), ("ReleaseRequest", "substituteOverrideReasonCode"), ("ReleaseRequest", "allergyReason"),
               ("Handover", "occurredAt"), ("Handover", "witnessProof"), ("Handover", "collectedBy"), ("Handover", "recipientName"), ("Handover", "recipientPhone"), ("Handover", "paymentOverrideReason"),
               ("Reserve", "restFollows"), ("AskDoctor", "hold"), ("NewMovement", "dispenseId"), ("NewMovement", "returnOutcome"), ("NewMovement", "returnCondition"), ("NewMovement", "patientRef"), ("NewMovement", "refundAsked"), ("NotSupplied", "note"), ("OpeningDecision", "note"),
               ("DecideMovement", "witnessId"), ("DecideMovement", "witnessProof")}
NOTES = {
    "secondPersonRead": ("Whether the pharmacy needs a second person: stock (movements, moves, counts, a batch out of quarantine), settings (rules and lists of reasons), problems (outcome of "
                         "a problem, closing a supply), supplier (claims and the supplier's answer) and reference (facts, interactions and substitutes of a medicine). Each is {required, version, reason, changedAt, request}: request is a wish to switch it off that waits for another person (requestId, reason, requestedBy, requestedAt) or null. required true and version 0 until the "
                         "hospital changes it. mayChange: the reader holds pharmacy.config.review. Any pharmacy job may read it."),
    "secondPersonChange": ("Switches one rule (stock, settings, problems, supplier or reference) with its reason, 5 to 300 letters. Permission pharmacy.config.review. required true is saved at once (200). required false answers 202 with a requestId: another person decides it. 409 second_person_request_waiting when one is already open. "
                           "409 stale_version when expectedVersion is not the version in force. A controlled medicine keeps two people whatever the rule says: 403 controlled_needs_two_people."),
    "secondPersonAnswer": ("Another person agrees that one person is enough (approve true), or refuses it. 403 approver_must_be_independent for the person who asked, who may only take it "
                           "back with approve false. 409 stale_version when the rule changed meanwhile. Permission pharmacy.config.review."),
    "configRetire": ("Takes the version in force out of use. The control rule of a controlled medicine needs two people, whatever the settings say: the first call answers 202 "
                     "RETIREMENT_WAITING, another person's call retires it, and the same person gets 403 controlled_needs_two_people. The medicine still counts as controlled for the stock."),
    "configList": "Every version of this kind, never cut. Above 10,000 rows it answers 409 list_too_long instead of a cut list."
                  " Each version carries proposedByMe (boolean): the reader proposed it, retirementAskedByMe (null: nobody asked to retire it; otherwise whether the reader did), and ownProposalAllowed: when it is false another person reviews it, and the review refuses the proposer (reviewer_must_be_independent). Needs pharmacy.read, pharmacy.config.propose or pharmacy.config.review.",
    "stockList": "Every batch with its balances, earliest expiry first, never cut. Above 10,000 rows it answers 409 list_too_long instead of a cut list. "
                 "productCode is the code the batch was saved with and never changes. medicineCodes lists every code certain to name the same medicine "
                 "(medicines-list entry id, its earlier versions, its product code). medicineCandidates is empty, or the entries that share the saved product code when it names more than one medicine."
                 " The approved level and group of a medicine apply to every batch of that medicine, whichever of its codes the batch was saved with.",
    "createBatch": ("productCode is the id of the medicines-list entry in capitals, or its product code, which is saved as the entry in force. "
                    "409 medicine_code_ambiguous: the product code names more than one medicine; send the entry id. 409 duplicate_record: this lot is already saved for this medicine."),
    "proposeSubstitution": ("substituteProductCode is read like productCode of createBatch. 409 medicine_code_ambiguous when it names more than one medicine; "
                            "409 substitution_same_product when it is the prescribed medicine under another code. "
                            "A changed medicine has its own dose (doseValue, doseUnitCode: what the patient takes each time) and its own quantity (how much is given in all, in the unit of the "
                            "prescription): 422 substitution_dose_required without them. The label and the ward get this dose, and the supply is counted against this quantity."),
    "configPropose": ("422 controlled_by_name: a PRODUCT_CONTROL rule that writes a medicine of the fixed controlled list as not controlled is refused, when proposed and when approved. "
                      "422 picked_jobs_without_holder: nobody with an active account holds any of the jobs picked with SECOND_PERSON_JOBS_*, OPENING_STOCK_APPROVERS or COUNTER_SALE_SELLERS, "
                      "_MARKERS or _RETURNERS (an empty list passes). 503 job_holders_unavailable: who holds them could not be read. Both only where the service is connected to the identity database."),
    "feedLift": ("The prescribing service checked the order again after the change that stopped this supply, and it passed. stopNumber says which stop of this supply it ends. The stop ends only "
                 "while the supply still waits and nobody has started to settle it. 409 stop_not_received: the stop itself has not arrived yet, send again."),
    "movementList": ("Every movement waiting for a second person, then the 200 latest decided ones. Each carries expiryDate and unit of its batch, witnessId and witnessedAt (null: no witness was "
                     "recorded; decidedBy is who approved, never the witness), and witnessNeeded: this waiting movement destroys a controlled medicine, so its approval must name a witness."),
    "decideMovement": ("Approving the destruction of a medicine that is or ever was controlled (a RETURN with returnOutcome DESTROY, or an ADJUST_OUT for damage, expiry or any reason that is not a count, "
                       "a loss, a correction or a return to the supplier) needs witnessId and witnessProof, the sign-in service's proof (PHARMACY_WITNESS) for SHA-256 of "
                       "m13-destruction-witness-v1|movementId|approver. Not a setting. 409 witness_required; 403 witness_must_be_independent for the writer or the approver; 403 witness_not_confirmed; "
                       "403 witness_pin_refused; 503 witness_pin_unavailable. To reject needs no witness."),
    "decideCount": ("409 count_destroys_controlled: the reason of a missing quantity names damage, expiry or destruction of a controlled medicine. That is a stock movement with a witness; reject the "
                    "count, record it, and count again."),
    "transferList": "Every transfer waiting for a second person, then the 200 latest decided ones.",
    "releaseReservation": ("Frees the reserved stock. reason (3 to 400 letters) is kept on the dispense and in the audit record; the drawn screen asks for it. A supply that is ready "
                           "(AUTHORIZED) and was never collected is freed here too: 409 release_reason_required without a reason, 409 stop_requested after a stop from the prescriber. "
                           "The prescribing service is then told that nothing was given; m08Told is false when it did not answer yet, and it is sent again later."),
    "queue": ("Prescriptions still to give first (waiting true): urgent ones, then the newest, at most 200; waitingTotal counts all of them, so a cut list is known. A part supply stays there "
              "with suppliedQuantity. Then the 100 latest supplied or not supplied ones (waiting false, suppliedAt or notSuppliedReason). "
              "Each waiting one carries paymentState (PAID, PART_PAID, NOT_PAID, INSURED, EXEMPT, NO_PRICE, NOT_CHARGED, or UNKNOWN when billing did not answer), paysLater, and "
              "paymentHolds when the hand-over would be refused now. No amount."),
    "reasons": "The reasons a prescription can be recorded as not supplied (setting DISPENSING/NOT_SUPPLIED_REASONS).",
    "notSupplied": ("The patient does not take the medicine, or not the rest of it. The prescription leaves the waiting list and the prescriber reads the reason. A new reservation or a new version "
                    "puts it back. 409 reservation_open while stock is reserved; 409 already_supplied; 409 order_not_active."),
    "givenInError": ("The medicine reached the wrong person. The hand-over is not changed; the quantity can be given again to the right patient, the prescriber reads it and the cashier sees the bill to "
                     "correct. A pharmacist only (403 pharmacist_required). 409 not_handed_over; 409 already_recorded. m08Told is false when the prescribing service did not answer yet."),
    "wardStock": "Places where the prescribed medicine is in stock, with the usable quantity. For the nurse who may open the prescription (pharmacy.order_care.read).",
    "useWardStock": ("One dose taken from a ward's stock: lowers that place, from the batch that expires first. doseRef is used once. 409 controlled_through_pharmacy; 409 no_eligible_stock; "
                     "409 already_recorded."),
    "register": ("The controlled medicines register between two dates of the hospital, both included, at most 366 days: for each medicine and unit the opening balance, every line with its balance, and the "
                 "closing balance. 409 invalid_period."),
    "askDoctor": ("hold true also puts the prescription on hold; a pharmacist lifts it after reading the answer. The question is saved, then the prescriber is told by one message through "
                  "the medication service: doctorTold false means the message did not leave (send it again with questions/{id}/tell-doctor, or call)."),
    "tellDoctor": "Sends the prescriber the message of a saved question again; never a second message. Answers doctorTold.",
    "countDetail": "While counting, a line carries moved true when its place changed since the count began (count it again); no expected quantity and no amount of the change is given.",
    "proposeMovement": ("dispenseId ties a RETURN to what was given: 409 return_batch_mismatch, 409 return_more_than_given. returnOutcome BACK_TO_STOCK or DESTROY; without one the setting "
                        "DISPENSING/RETURN_DEFAULT applies (default DESTROY). A return to be destroyed never becomes stock. "
                        "A RETURN without dispenseId needs patientRef and returnCondition (409 return_details_required). returnCondition SEALED_GOOD, DAMAGED or UNKNOWN; only SEALED_GOOD may go "
                        "BACK_TO_STOCK (409 return_not_for_stock), the others go to QUARANTINE or DESTROY. refundAsked (with dispenseId): once approved, billing takes the charge off or shows it to refund."),
    "proposeTransfer": "409 batch_expired, batch_recalled or batch_quarantined, unless the destination is a quarantine place (setting DISPENSING/QUARANTINE_PLACES).",
    "patientDispenses": "Every dispense of one patient in this facility, newest first. The whole list, or 409 list_too_long; never cut.",
    "batchDispenses": "Every patient who had this batch, also from a ward's stock (status WARD_USE). The whole list, or 409 list_too_long; never cut.",
    "releaseQuarantine": ("Returns a batch to use; a different person from the one who quarantined it. reason (3 to 200 letters) is kept on the batch and in the "
                          "audit record; the drawn screen asks for it."),
    "retryStop": ("Sends the settled outcome of a stop to the prescribing service again when it did not confirm it. 409 invalid_transition unless the exception is a "
                  "STOP_REQUESTED one already RESOLVED by two people. Answers stopConfirmationStatus PENDING or CONFIRMED."),
    "lowStock": ("Medicines whose usable stock (active, not expired, not reserved) is at or below the reorder level of the approved reference: productCode, "
                 "medicineClass, unit, available, reorderLevel. One line for each unit; a medicine without an approved level is not listed."
                 " The approved level and group of a medicine apply to every batch of that medicine, whichever of its codes the batch was saved with."),
    "startCount": ("Scope: productCode, locationCode (one shelf), medicineClass (group of the approved reference), any mix, or all stock when all are empty. "
                   "409 count_scope_too_large above 2000 lines; no_stock_to_count when nothing matches."),
    "dispenseList": ("The dispenses of this facility, unfinished ones first, then the latest handed over, at most 500. Each carries orderedQuantity, partialReasonCode, "
                     "batchNo, prescriptionNumber and, once handed over, handedOverAt, handedOverBy and recipientRef."),
    "reportSummaryOfDay": ("The figures of reportSummary for one chosen day of the hospital's calendar (day: YYYY-MM-DD, today or earlier), with the day before it as previous; days is 1 and "
                           "last7 holds the seven days up to that day. 409 invalid_period for a day that is not a date or lies ahead. Permission pharmacy.read."),
    "reportSummary": ("Figures of 1, 7 or 30 days ending today, and the same handed-over figures of the period before (previous). byClass groups by the medicine class of the "
                      "approved reference (null when none); movedUnits and givenUnits are quantities for each unit, never added across units; partials carry partialReasonCode."
                      " The approved level and group of a medicine apply to every batch of that medicine, whichever of its codes the batch was saved with."
                      " batchesExpiringSoon (integer) counts the batches with stock whose last day is after today and within expiryWarningDays (1 to 730, setting "
                      "DISPENSING/MEDICINE_EXPIRY_WARNING_DAYS, 90 as shipped); batchesExpiring90 is the same figure under its old name, deprecated."),
    "handover": ("409 counselling_waiting while counselling for the order is not done, only when the hospital set DISPENSING/COUNSELLING_BLOCKS_HANDOVER "
                 "before the stock was reserved. 409 batch_recalled, batch_quarantined or batch_expired: the batch is read again at the handover, "
                 "and one that may no longer be used is not given. The time of the handover is the time of this server; occurredAt, the workstation's own time, is only noted in the "
                 "audit record and may be left out. A controlled medicine, or one whose approved rule asks for a witness, needs witnessId with witnessProof: the signed proof of the "
                 "sign-in service (contracts/openapi/medicuria-staff-signin-v1.yaml /internal/step-up, purpose PHARMACY_WITNESS) that this person typed their own staff ID and PIN for this "
                 "dispense and this caller. The PIN is never sent here. 409 witness_required; 403 witness_not_confirmed without a proof; 403 witness_pin_refused for a proof that is wrong "
                 "or too old; 403 witness_must_be_independent for the caller; 503 witness_pin_unavailable when this service has no key to check a proof. "
                 "collectedBy is PATIENT, RELATIVE or WARD_STAFF; 409 recipient_name_required when someone else collects and the setting DISPENSING/RECIPIENT_NAME_REQUIRED asks for the name. "
                 "Payment comes first unless DISPENSING/MEDICINES_WAIT_FOR_PAYMENT is false: 409 payment_required (not paid) or payment_price_missing (no price yet), unless the patient "
                 "is admitted, an emergency or the order urgent, the bill is covered, billing does not answer, or paymentOverrideReason says why it is given unpaid."),
    "reserve": ("Reserves on the earliest-expiring eligible batch of the medicine, also one saved with its product code. 409 medicine_code_ambiguous: the usable stock "
                "carries a product code of more than one medicine. 409 medicines_list_unavailable: the list needed to check a product code could not be read. A patient who needs counselling (setting DISPENSING/COUNSELLING_REQUIRED_FOR) is put on the "
                "counselling list in the same transaction, once for an order, with topic NEW_MEDICINE or CONTROLLED_MEDICINE."),
    "openQuestions": ("Prescriptions with a question waiting for the prescriber: questionId, orderRef and askedAt only. "
                      "Permission pharmacy.read or pharmacy.question.reply."),
    "orderDelivery": ("Whether the newest message of one prescription reached the pharmacy: state RECEIVED, WAITING (sent again by itself) or REFUSED with its reason. "
                      "Same permissions as /orders/{order}/care; 404 when no message of this prescription is known."),
    "orderCare": ("The pharmacy side of one prescription: holds, substitutions, questions with answers, and stops with what was done. "
                  "Permission pharmacy.read; or pharmacy.question.reply / pharmacy.order_care.read when the medication service lets the same person open "
                  "the prescription (404 otherwise, 503 when it cannot be asked)."),
    "replyQuestion": ("The prescriber's answer. Permission pharmacy.question.reply on a prescription this person may open in the medication service, "
                      "or pharmacy.feed for the prescribing service. A question is answered once."),
    "substitutionList": ("Substitutions on prescriptions still to be given, the ones waiting for approval first. requestedBy is the proposer, "
                         "who decides it alone only when singlePersonAllowed is true (setting DISPENSING/SUBSTITUTION_SECOND_PERSON; otherwise 403 approver_must_be_independent)."),
    "confirmStop": ("The pharmacist writes what was done after the prescriber stopped the order: the reserved stock is freed and the prescriber reads it on the order. "
                    "409 outcome_unknown_use_status_lookup while a release answer is missing."),
    "consume": ("Takes the one-use release decision. 403 release_approver_must_be_independent when a controlled medicine (or every medicine, setting "
                "DISPENSING/SECOND_CHECK_SCOPE) was prepared by the same person; 403 pharmacist_required when a technician (no pharmacy.exception.resolve) "
                "releases such a medicine; 403 technician_dispensing_off when the hospital switched technician dispensing off."),
    "requestRelease": ("Asks the medication service for the release ticket. A technician is refused with 403 allergy_needs_pharmacist when an allergy is on "
                       "record, 503 allergy_status_unread when the record could not be read, and 403 technician_dispensing_off when switched off. "
                       "A pharmacist gets 409 allergy_unread_not_acknowledged when the record could not be read; the same person sends allergyUnreadAcknowledged true after "
                       "checking the allergies themselves. With an allergy on record the pharmacist gets 409 allergy_reason_required until allergyReason says why it can be given "
                       "(3 to 600 letters; hospital setting ALLERGY_HOLD, on by default). A changed medicine is checked again here: 409 substitute_interaction_contraindicated when the approved list stops it, "
                       "409 substitute_check_not_acknowledged until substituteCheckDigest carries the digest of the safety check they read, 409 substitute_check_changed when the "
                       "result is no longer the one they read, 409 substitute_override_required or substitute_override_not_permitted for substituteOverrideReasonCode, "
                       "503 substitute_check_unavailable when the approved list could not be read. An older caller may send no body."),
    "substituteCheck": ("Allergy and interaction check of the medicine given instead of the prescribed one: productCode, allergyState, status (NOT_CONFIGURED, NOT_COMPARABLE, "
                        "CLEAR or FINDINGS), contentVersion, findings (code, severity, action, with: orderRef and productCode of the patient's other prescriptions), blocked, "
                        "overrideRequired, overrideReasonCodes, acknowledgementRequired and digest. Recorded allergies are not compared with the medicine: the person reads them. "
                        "503 substitute_check_unavailable when the approved interaction list could not be read."),
}
NOTES.update({
    "openingStockTemplate": ("The opening stock of medicines from an Excel file (owner, 28 December 2026). The workbook for this hospital: one line for each medicine of the approved "
                             "medicines list, with its code, its name and the unit the pharmacy already keeps it in; a person types batch, expiry date, quantity, unit cost and location. "
                             "Answers fileName, mediaType, medicines and contentBase64. 503 medicines_list_unavailable when the medicines list cannot be read. "
                             "Permission: pharmacy.read, pharmacy.stock.propose, pharmacy.stock.approve, or one of the leader jobs."),
    "openingStockCheck": ("Reads a filled file (.xlsx or .csv, as base64) and checks every line. Nothing is written. A line is matched on its medicine code: a code the approved "
                          "medicines list does not hold is the line error medicine_not_on_list (add it to the medicines list first); no medicine is created, changed or removed from a file. "
                          "A line of the template where nothing was typed is left out (notFilled). Answers the totals and the lines, the ones with an error first (errors: stable codes), "
                          "secondPersonRequired, approverJobs, linesLoadedBefore and alreadySent. 422 for a file that cannot be used: opening_file_type_refused, opening_file_macros_refused, "
                          "opening_file_unreadable, opening_file_too_large, opening_file_too_many_rows, opening_file_headings_missing, opening_file_empty. "
                          "Limits are the settings DISPENSING/OPENING_STOCK_MAX_ROWS {\"count\":1..20000} (5000 as shipped) and OPENING_STOCK_MAX_KB {\"count\":64..8192} (2048); an expired batch "
                          "is the line error batch_expired unless DISPENSING/OPENING_STOCK_EXPIRED_ALLOWED {\"required\":true}; a batch and place that an earlier applied file loaded is the line error loaded_before "
                          "unless DISPENSING/OPENING_STOCK_SAME_LINE_ONCE {\"required\":false}. Permission pharmacy.stock.propose."),
    "openingStockSend": ("Sends the file in. It is read and checked again; 422 opening_file_has_errors when a line has an error. "
                         "The same file (SHA-256) is sent in once: a second sending answers 200 with alreadySent true. "
                         "201 WAITING for another person; or 201 APPLIED at once where the hospital's STOCK rule lets one person do both and the file holds no controlled medicine. "
                         "Permission pharmacy.stock.propose."),
    "openingStockDecision": ("decision APPLY or REFUSE. Applying writes, in one transaction, every line through the pharmacy's register: the new batches, a RECEIPT movement asked by the sender "
                             "and approved by this person, and its ledger entry; the controlled medicines register reads those rows. Who may apply: a person holding one of the leader jobs "
                             "the hospital picked (DISPENSING/OPENING_STOCK_APPROVERS, codes of HEAD_PHARMACIST, PHARMACIST, HOSPITAL_DIRECTOR, ADMINISTRATOR, or any JOB_ code of the job catalogue; HEAD_PHARMACIST as shipped), "
                             "never the sender, unless one person is enough and no medicine of the file is controlled: 403 approver_must_be_independent, 403 controlled_needs_two_people. "
                             "The sender may take the file back (REFUSE); a leader's refusal needs a note of 5 letters or more (422 refusal_reason_required). "
                             "409 opening_stock_changed_since_check when a batch of the file was registered, recalled or quarantined since the check; 409 opening_stock_loaded_before when another file loaded the same batch and place meanwhile; 409 invalid_transition when it is decided already."),
    "openingStockList": "The 100 latest files sent in, each with reference, state, totals, who sent and decided it, own, mayApply and mayRefuse; and mayUpload, secondPersonRequired, approverJobs, leaderJobs.",
    "openingStockLines": "The lines of one file, 100 at a time in the order of the file; offset is the number of lines before the first one wanted.",
    "openingStockPrinted": "Every line of one file, for its printed list. Above 10,000 lines it answers 409 list_too_long instead of a cut list.",
})
RECORD = re.compile(r"record (\w+)\(([^)]*)\)")


def records():
    found = {}
    for name in ("ConfigService", "StockService", "DispenseService", "ExceptionService", "CountsCounsellingService", "ReportsService", "SupplyService", "SecondPersonService", "MedicineOpeningService"):
        for match in RECORD.finditer((JAVA / (name + ".java")).read_text(encoding="utf-8")):
            found[(name, match.group(1))] = match.group(2)
    return found


def split_fields(text):
    parts, depth, cur = [], 0, ""
    for ch in text:
        depth += ch == "<"
        depth -= ch == ">"
        if ch == "," and depth == 0:
            parts.append(cur)
            cur = ""
        else:
            cur += ch
    if cur.strip():
        parts.append(cur)
    return [p.strip().rsplit(" ", 1) for p in parts]


def schema_type(java):
    if java == "UUID":
        return {"type": ["string", "null"], "format": "uuid"}
    if java == "boolean":
        return {"type": "boolean"}
    if java == "Integer":
        return {"type": "integer"}
    if java == "long":
        return {"type": "integer", "format": "int64"}
    if java.startswith("List<"):
        return {"type": "array", "items": {"type": "string"}}
    if java.startswith("Map<"):
        return {"type": "object"}
    return {"type": "string"}


def routes():
    source = "\n".join((JAVA / name).read_text(encoding="utf-8") for name in ("Api.java", "SupplyApi.java", "MedicineOpeningApi.java"))
    return [(m.group(1).lower(), m.group(2), m.group(3), m.group(4)) for m in MAPPING.finditer(source)]


def build():
    known = records()
    paths = {}
    for verb, path, method, params in routes():
        op = {"operationId": method, "security": [{"bearerAuth": []}],
              "x-gate": "503 module_not_authorized unless MEDICURIA_M13_ENABLED and MEDICURIA_M13_AUTHORIZATION_REF are both set",
              "parameters": [{"name": n, "in": "path", "required": True, "schema": {"type": "string"}} for n in re.findall(r"\{(\w+)\}", path)],
              "responses": {"200": {"description": "OK"}, "401": {"description": "identity_denied"}, "403": {"description": "permission_denied"},
                            "503": {"description": "module_not_authorized"}}}
        if verb != "get":
            op["parameters"].append({"name": "Idempotency-Key", "in": "header", "required": True, "schema": {"type": "string", "format": "uuid"}})
            op["responses"]["409"] = {"description": "business refusal, stable code"}
        if method in ("configList", "configPropose"):
            for prm in op["parameters"]:
                if prm["name"] == "kind":
                    prm["description"] = ("Governed configuration kind: PRODUCT_CONTROL, MOVEMENT_REASONS, RECIPIENT_CHECKS, PREPARATION_CHECKS, "
                                          "RELEASE_TIMING, COUNT_REASONS, STATISTICS or DISPENSING (keys PARTIAL_REASON_REQUIRED {\"required\":boolean}, "
                                          "PARTIAL_REASONS {\"codes\":[...]}, SECOND_CHECK_SCOPE {\"codes\":[\"CONTROLLED\"]} or {\"codes\":[\"ALL\"]}, "
                                          "COUNSELLING_REQUIRED_FOR {\"codes\":[\"NEW_MEDICINE\",\"CONTROLLED\"]} or {\"codes\":[\"NONE\"]}, "
                                          "COUNSELLING_BLOCKS_HANDOVER {\"required\":boolean}, PRESCRIPTION_GROUP_MINUTES {\"minutes\":0..1440}, MEDICINE_EXPIRY_WARNING_DAYS {\"days\":1..730} and "
                                          "TECHNICIAN_MAY_DISPENSE and MEDICINES_WAIT_FOR_PAYMENT {\"required\":boolean}, default true; NOT_SUPPLIED_REASONS and QUARANTINE_PLACES {\"codes\":[...]}; one code each: "
                                          "SUBSTITUTION_SECOND_PERSON ALWAYS, NOT_APPROVED_SUBSTITUTE or NEVER, RECIPIENT_NAME_REQUIRED ALWAYS, CONTROLLED or NEVER, RETURN_DEFAULT BACK_TO_STOCK or DESTROY; "
                                          "defaults apply until a version is approved).")
        if method == "resolve":
            op["description"] = ("A different authorized worker confirms the local outcome. For a locally resolved stop, "
                                 "the same route retries peer confirmation without repeating reconciliation or dispensing.")
            op["responses"]["200"]["content"] = {"application/json": {"schema": {"type": "object",
                "required": ["exceptionId", "dispenseId", "status"], "properties": {
                    "exceptionId": {"type": "string", "format": "uuid"}, "dispenseId": {"type": "string", "format": "uuid"},
                    "status": {"const": "RESOLVED"}, "m08StopResolved": {"type": "boolean"},
                    "stopConfirmationStatus": {"enum": ["PENDING", "CONFIRMED"]}}}}}
        if method == "fhir":
            op["responses"]["200"] = {
                "description": "The record as an HL7 FHIR R4 MedicationDispense resource (http://hl7.org/fhir/R4/medicationdispense.html). Sent as application/json.",
                "content": {"application/json": {"schema": {"type": "object", "description": "FHIR R4 MedicationDispense. No property is null; every coding.system is a URI.",
                    "required": ["resourceType", "id", "status", "subject"], "properties": {"resourceType": {"const": "MedicationDispense"},
                    "id": {"type": "string", "format": "uuid"}, "status": {"type": "string"}, "subject": {"type": "object"}}}}}}
        if method == "exceptionList":
            op["description"] = ("Resolved stop exceptions expose stopConfirmationStatus as PENDING or CONFIRMED. Each row names its patient (patientRef, patientLabel) "
                                 "and medicine; showing names is audited as a disclosure.")
        if method == "sweep":
            op["description"] = ("Escalate governed timers and retry at most five locally reconciled stops in this scope. "
                                 "Return stopConfirmationsAttempted and stopConfirmationsConfirmed.")
        if method == "reviewDecision":
            op["responses"]["200"]["description"] = (
                "Recorded. CANCEL also releases every open reservation, writes what is still to give as not supplied (PHARMACY_CANCELLED) and refuses a new "
                "reservation of this version (order_cancelled_by_pharmacy). For CANCEL and ASK: questionId, and doctorTold (false when the message to the prescriber did not leave).")
        if method in NOTES:
            op["description"] = NOTES[method]
        if method == "queue":
            op["responses"]["200"]["description"] = ("OK: ACTIVE orders, and orders the prescriber stopped until the stop is settled, with their latest dispense, "
                                                     "hold, question and review state, plus the queue flags")
            op["responses"]["200"]["content"] = {"application/json": {"schema": {"type": "array", "items": {
                "type": "object", "additionalProperties": True, "properties": {
                    "receivedAt": {"type": ["string", "null"], "format": "date-time", "description": "when the order first reached the pharmacy"},
                    "updatedAt": {"type": "string", "format": "date-time", "description": "when the current version arrived"},
                    "prescriptionNumber": {"type": ["string", "null"],
                                           "description": "pharmacy number shared by the orders of one patient that arrived together (setting DISPENSING/PRESCRIPTION_GROUP_MINUTES); "
                                                          "display only; null for an order received before numbers existed"},
                    "prescriptionItems": {"type": "integer", "description": "how many medicines carry this prescription number"},
                    "allergyChangedAt": {"type": ["string", "null"], "format": "date-time", "description": "newest allergy entry in force, when the clinical record could be read"},
                    "allergyAfterOrder": {"type": "boolean",
                                          "description": "an allergy was recorded after this version of the order arrived and no pharmacist reviewed it since (drawn reason on Medication Review)"},
                    "stopRequested": {"type": "boolean", "description": "the prescriber stopped this order or a release already given; it cannot be handed over"},
                    "orderStopId": {"type": ["string", "null"], "format": "uuid",
                                    "description": "stop to confirm with POST /stops/{id}/confirmation; null when the stop is a STOP_REQUESTED exception settled by two people"},
                    "stopReceivedAt": {"type": ["string", "null"], "format": "date-time"},
                    "sourceStatus": {"type": ["string", "null"], "description": "the prescriber's own word: HELD, CANCELLED, DISCONTINUED or COMPLETED"},
                    "approvedSubstitutionId": {"type": ["string", "null"], "format": "uuid", "description": "approved change of medicine for this order version; send it with the reservation"},
                    "approvedSubstituteCode": {"type": ["string", "null"]},
                    "waiting": {"type": "boolean", "description": "still to give, or a stop to settle"},
                    "waitingTotal": {"type": "integer", "description": "all prescriptions still to give; more than the waiting rows means the list is cut"},
                    "suppliedQuantity": {"type": ["string", "number"], "description": "handed over so far"},
                    "latestDispenseAt": {"type": ["string", "null"], "format": "date-time", "description": "when the latest dispense was reserved; a review decided before it is asked again"},
                    "suppliedAt": {"type": ["string", "null"], "format": "date-time"},
                    "notSuppliedReason": {"type": ["string", "null"]},
                    "substitutionWaiting": {"type": "boolean", "description": "a proposed change of medicine waits for its approver"},
                    "allergyState": {"type": "string", "enum": ["HAS_ALLERGIES", "NO_KNOWN_ALLERGIES", "NOT_ASSESSED", "UNKNOWN"],
                                     "description": "from the clinical allergy record (GET /api/v1/clinical/patients/{id}/allergies, acting user's exchanged token); UNKNOWN when not configured, refused or failed: never read as no allergy"},
                    "allergyOnRecord": {"type": ["boolean", "null"],
                                        "description": "true for HAS_ALLERGIES, false for NO_KNOWN_ALLERGIES, null otherwise (drawn chip Has allergy)"},
                    "counsellingRequired": {"type": "boolean",
                                            "description": "the patient has counselling WAITING at the pharmacy (drawn chip Counselling)"}}}}}}
        if method == "fhir":
            op["responses"]["200"] = {
                "description": "The record as an HL7 FHIR R4 MedicationDispense resource (http://hl7.org/fhir/R4/medicationdispense.html). Sent as application/json.",
                "content": {"application/json": {"schema": {
                    "type": "object", "description": "FHIR R4 MedicationDispense. No property is null; every coding.system is a URI.",
                    "required": ["resourceType", "id", "status", "subject"],
                    "properties": {"resourceType": {"const": "MedicationDispense"}, "id": {"type": "string", "format": "uuid"},
                                   "status": {"type": "string"}, "subject": {"type": "object"}}}}}}
        if method == "lastSweep":
            op["description"] = ("Read-only: when the exceptions sweep last ran in this facility, from the audit chain (EXCEPTION_SWEEP/RUN). "
                                 "ran=false when it never ran; otherwise lastRunAt, ranBy, configured, opened and escalated.")
        if method == "orderDelivery":
            op["responses"]["404"] = {"description": "not_found"}
            op["responses"]["200"]["content"] = {"application/json": {"schema": {"type": "object",
                "required": ["orderRef", "state", "kind", "sentAt"], "properties": {
                    "orderRef": {"type": "string", "format": "uuid"}, "state": {"type": "string", "enum": ["RECEIVED", "WAITING", "REFUSED"]},
                    "kind": {"type": "string"}, "sentAt": {"type": "string", "format": "date-time"}, "reason": {"type": ["string", "null"]}}}}}
        body = BODY.search(params)
        if body:
            type_prefix = re.search(r"@RequestBody(?:\(required=false\))? (\w+)\.", params).group(1)
            fields = split_fields(known[(type_prefix, body.group(1))])
            optional = {n for _, n in fields if n in OPTIONAL or (body.group(1), n) in OPTIONAL_IN}
            op["requestBody"] = {"required": "@RequestBody(required=false)" not in params, "content": {"application/json": {"schema": {
                "type": "object", "additionalProperties": False,
                "required": [n for _, n in fields if n not in optional],
                "properties": {n: {"type": ["boolean" if t == "Boolean" else "string", "null"]} if n in optional else schema_type(t) for t, n in fields}}}}}
        paths.setdefault(BASE + path, {})[verb] = op
    return {"openapi": "3.1.0",
            "info": {"title": "Medicuria M13 pharmacy dispensing and medication inventory (GATED BUILD - DO NOT ENABLE until Issue #71 sign-off)", "version": "1.0.0"},
            "components": {"securitySchemes": {"bearerAuth": {"type": "http", "scheme": "bearer", "bearerFormat": "JWT"}}},
            "paths": paths}


if __name__ == "__main__":
    OUT.write_text(json.dumps(build(), indent=1, sort_keys=True) + "\n", encoding="utf-8", newline="\n")
    print("wrote", OUT.relative_to(ROOT))
