-- MEDICURIA V509 - M05 hospital workflow rule: does a clinical note need a second clinician's review before its author signs it?
-- Owner drawing 2026-12-13 ("Sign and finish"): by default the author signs their own consultation note alone, straight from the draft. A hospital
-- that wants a second review switches 'notes.signing_requires_second_review' on; then a note is signed only after another clinician marked it ready
-- to sign (request_review -> ready_to_sign -> sign), as before. The review path stays available when the rule is off. Basis: single-author signing
-- of one's own note is the norm in outpatient EMRs; a mandatory second review is an optional governance choice of the hospital.
--
-- Where the rule is enforced: notes live only inside the encrypted, hash-chained case snapshot (medicuria_longitudinal_cases_quarantine
-- .encrypted_snapshot, V020); no column holds a note's status, author, reviewer or signer, and the event rows (medicuria_longitudinal_events_quarantine)
-- carry the action and actor but not the note id. A CHECK of the form "signer reviewed by someone else OR single_author_allowed" therefore has no
-- columns to read. The rule is enforced instead in the writing transaction: org.medicuria.longitudinal.NoteActions reads clinical_workflow_rule_on()
-- on the same scoped connection that locks the case row and writes the snapshot, audit event, receipt and outbox row, and the decision is stamped on
-- the note (Note.singleAuthorSigned), which is part of the SHA-256 state digest of the audit chain, so it cannot be changed afterwards. An unreadable
-- rule counts as on (a draft is not signed). The signing-authority registry gate (NoteSigningPolicy, V046) applies in both modes and is unchanged.
--
-- Same keys and defaults as org.medicuria.workflowrules.WorkflowRule (WorkflowRulesPgIntegrationTest compares them). CREATE OR REPLACE keeps the
-- function's owner and the EXECUTE grant of R504, so no runtime-authority overlay is needed. No table, policy or grant changes.
-- Rollback: replace the catalogue function with the V505 list; saved rows for this key would then be refused by the guard trigger, so remove the
-- rule from the catalogue only before any administrator has saved it.
BEGIN;
CREATE OR REPLACE FUNCTION clinical_workflow_rule_catalogue() RETURNS TABLE(rule_key text, default_on boolean) LANGUAGE sql IMMUTABLE AS $c$
 VALUES
  -- M03 triage and the doctor's queue
  ('triage.first_look_before_call', true),          -- a routine patient is called only after a first look
  ('triage.payment_before_consultation', true),     -- a routine patient is called and reaches the doctor only once payment is cleared (emergencies never wait)
  ('triage.triage_before_consultation', true),      -- a routine patient reaches the doctor's queue only through triage
  ('triage.signed_assessment_before_consultation', true), -- ... and only once the nurse has signed the assessment
  -- M01 registration
  ('registration.sex_required', true),              -- standard registration records male or female (emergency intake never needs it)
  -- M05 clinical notes
  ('notes.signing_requires_second_review', false)   -- off: the author signs their own draft alone; on: only after another clinician's review
$c$;
REVOKE ALL ON FUNCTION clinical_workflow_rule_catalogue() FROM PUBLIC;
COMMIT;
