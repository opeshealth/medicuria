-- MEDICURIA V513 - the drawn doctor consultation (2-doctor.html, 13 December 2026): three additive changes.
--
-- 1. Hospital setting 'note.second_review_required' (default OFF): whether a clinician's note needs a second person's review
--    before it can be signed. Owner decision recorded 13 December 2026: the drawing has the doctor sign alone. The decision is
--    STAMPED on the note when the draft is created (inside the encrypted case aggregate, snapshot v2) together with the separate
--    "note.single_sign" capability: a trainee or student, who does not hold that capability, still needs a senior whatever this
--    rule says, and changing the rule later never rewrites a note already written. The same keys and defaults are in
--    org.medicuria.workflowrules.WorkflowRule; WorkflowRulesPgIntegrationTest fails when the two differ.
-- 2. Consultation pause: a ticket IN_CONSULTATION keeps its state while paused; paused_reason and paused_at say why and since when
--    (both null or both set), so the doctor can set a consultation aside and resume it, and the consultations list can show why.
-- 3. note_signature_worklist_index gains the note's status, signer, signature time and second-review stamp, written in the same
--    transaction as the case row (V218 pattern): identifiers and times only, no note text. Existing rows keep the safe default
--    (second review required, not signed) until their case is next written.
-- Rollback: DROP the added columns and restore the V505 catalogue function.
CREATE OR REPLACE FUNCTION clinical_workflow_rule_catalogue() RETURNS TABLE(rule_key text, default_on boolean) LANGUAGE sql IMMUTABLE AS $c$
 VALUES
  -- M03 triage and the doctor's queue
  ('triage.first_look_before_call', true),          -- a routine patient is called only after a first look
  ('triage.payment_before_consultation', true),     -- a routine patient is called and reaches the doctor only once payment is cleared (emergencies never wait)
  ('triage.triage_before_consultation', true),      -- a routine patient reaches the doctor's queue only through triage
  ('triage.signed_assessment_before_consultation', true), -- ... and only once the nurse has signed the assessment
  -- M01 registration
  ('registration.sex_required', true),              -- standard registration records male or female (emergency intake never needs it)
  -- M05 notes (V513)
  ('note.second_review_required', false)            -- a note needs a second person's review before signing; off: the author may sign alone (with the single-sign capability)
$c$;
REVOKE ALL ON FUNCTION clinical_workflow_rule_catalogue() FROM PUBLIC;

ALTER TABLE consultation_queue_entries
 ADD COLUMN paused_reason text
  CHECK (paused_reason IS NULL OR (length(btrim(paused_reason)) BETWEEN 1 AND 200 AND paused_reason = btrim(paused_reason) AND paused_reason !~ '[[:cntrl:]<>]')),
 ADD COLUMN paused_at timestamptz,
 ADD CONSTRAINT consultation_queue_entries_pause_stamp CHECK ((paused_at IS NULL) = (paused_reason IS NULL));

ALTER TABLE note_signature_worklist_index
 ADD COLUMN status text,
 ADD COLUMN signer_id uuid,
 ADD COLUMN signed_at timestamptz,
 ADD COLUMN second_review_required boolean NOT NULL DEFAULT true;
COMMENT ON COLUMN note_signature_worklist_index.status IS
 'Mirror of the note status in the encrypted case aggregate, written in the same transaction (V513). NULL on rows not yet rewritten.';
COMMENT ON COLUMN note_signature_worklist_index.second_review_required IS
 'The second-review stamp taken at draft creation (V513); the aggregate stamp is authoritative, this mirror serves the signed-today worklist.';
