-- MEDICURIA V1077 (M14): drawn 13-theatre.html items that change records, all add-only.
--  * "Sign record": the surgeon signs their own operation record (m14_operative_notes, V1076). One signature per note, only by its author;
--    a signed note never changes (it never could) and a correction stays a new row, which is signed in its turn. No second signature.
--  * Counts: "Counted", "Added during the operation", "Counted at closing". A COUNT event may carry count_added; the closing count is
--    right when before + added = after. The V083 rule (a discrepancy needs a note) is kept and now counts the added items.
--  * Set return "Condition" (Complete / Piece missing / Piece damaged) with "Say which piece." (a note) when not complete, and the case a
--    set is issued "For case" (set event case_id, already in V538).
BEGIN;
CREATE TABLE medicuria_operations.m14_operative_note_signatures(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, note_id uuid NOT NULL,
 signed_by uuid NOT NULL, signed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,note_id),
 FOREIGN KEY(cell_id,facility_id,note_id) REFERENCES medicuria_operations.m14_operative_notes(cell_id,facility_id,note_id)
);
CREATE FUNCTION medicuria_operations.m14_sign_own_note() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_operative_notes n WHERE n.cell_id=NEW.cell_id AND n.facility_id=NEW.facility_id
    AND n.note_id=NEW.note_id AND n.recorded_by=NEW.signed_by) THEN RAISE EXCEPTION 'm14_sign_own_record_only'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m14_sign_own_note BEFORE INSERT ON medicuria_operations.m14_operative_note_signatures FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_sign_own_note();
CREATE TRIGGER m14_note_signatures_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.m14_operative_note_signatures FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_forbid_mutation();
CREATE TRIGGER m14_note_signatures_no_truncate BEFORE TRUNCATE ON medicuria_operations.m14_operative_note_signatures FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m14_forbid_mutation();
ALTER TABLE medicuria_operations.m14_operative_note_signatures ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.m14_operative_note_signatures FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.m14_operative_note_signatures FROM PUBLIC;
CREATE POLICY operations_scoped_domain ON medicuria_operations.m14_operative_note_signatures FOR ALL TO medicuria_operations_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_operations.m14_operative_note_signatures TO medicuria_operations_runtime;
REVOKE ALL ON FUNCTION medicuria_operations.m14_sign_own_note() FROM PUBLIC;

-- Counts with items added during the operation: replace the V083 shape check by the same check that counts count_added.
ALTER TABLE medicuria_operations.m14_intraop_events ADD COLUMN count_added integer CHECK(count_added>=0);
-- Drop the V083 shape check by its name (m14_intraop_shape). A text search for TEAM_MEMBER would also match the event_kind column check.
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='medicuria_operations.m14_intraop_events'::regclass AND conname='m14_intraop_shape') THEN
  RAISE EXCEPTION 'v1077_intraop_shape_check_not_found'; END IF;
END $$;
ALTER TABLE medicuria_operations.m14_intraop_events DROP CONSTRAINT m14_intraop_shape;
ALTER TABLE medicuria_operations.m14_intraop_events ADD CONSTRAINT m14_intraop_event_shape CHECK(
  (event_kind='TEAM_MEMBER' AND staff_id IS NOT NULL AND length(btrim(COALESCE(text_value,'')))>0 AND item_code IS NULL AND count_before IS NULL AND count_after IS NULL AND count_added IS NULL) OR
  (event_kind='COUNT' AND item_code IS NOT NULL AND count_before IS NOT NULL AND count_after IS NOT NULL AND staff_id IS NULL
    AND (count_before+COALESCE(count_added,0)=count_after OR length(btrim(COALESCE(note,'')))>0)) OR
  (event_kind='SPECIMEN' AND length(btrim(COALESCE(text_value,'')))>0 AND item_code IS NULL AND staff_id IS NULL AND count_before IS NULL AND count_after IS NULL AND count_added IS NULL) OR
  (event_kind='EVENT' AND length(btrim(COALESCE(text_value,'')))>0 AND item_code IS NULL AND staff_id IS NULL AND count_before IS NULL AND count_after IS NULL AND count_added IS NULL));

ALTER TABLE medicuria_operations.m14_cssd_set_events ADD COLUMN return_condition varchar(16) CHECK(return_condition IN('COMPLETE','PIECE_MISSING','PIECE_DAMAGED'));
ALTER TABLE medicuria_operations.m14_cssd_set_events ADD CONSTRAINT m14_cssd_return_condition_note CHECK(return_condition IS NULL OR return_condition='COMPLETE' OR length(btrim(COALESCE(note,'')))>=3);
COMMIT;
