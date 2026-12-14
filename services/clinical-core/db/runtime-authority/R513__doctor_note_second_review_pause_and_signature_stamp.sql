-- MEDICURIA R513 (runtime-authority overlay) - the V513 columns. Apply AFTER V513, only where the restricted runtime role exists.
-- The runtime role may stamp a consultation pause (reason and time together, never one without the other) and mirror the note
-- signature stamp facts onto the worklist index in the same transaction as the case row. Row policies are those of R421 and R218.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R513';
 END IF;
END $guard$;
GRANT UPDATE (paused_reason,paused_at) ON consultation_queue_entries TO medicuria_clinical_runtime;
GRANT UPDATE (status,signer_id,signed_at,second_review_required) ON note_signature_worklist_index TO medicuria_clinical_runtime;
COMMIT;
