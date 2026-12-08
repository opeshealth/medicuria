-- M18 S09 correction requests: the patient writes the statement in their own words (audit W9-03).
-- Staff-opened requests keep their statement reference. A request holds a reference, a text, or both; never neither.
-- Additive: existing rows keep their reference and get no text.
BEGIN;
ALTER TABLE medicuria_portal.correction_requests ALTER COLUMN statement_ref DROP NOT NULL;
ALTER TABLE medicuria_portal.correction_requests
 ADD COLUMN statement_text text CHECK(statement_text IS NULL OR length(btrim(statement_text)) BETWEEN 3 AND 2000);
ALTER TABLE medicuria_portal.correction_requests
 ADD CONSTRAINT correction_statement_present CHECK(statement_ref IS NOT NULL OR statement_text IS NOT NULL);

CREATE OR REPLACE FUNCTION medicuria_portal.correction_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'portal_correction_no_delete' USING ERRCODE='23514';END IF;
 IF OLD.status<>'OPEN' OR NEW.status NOT IN ('ACCEPTED','DECLINED') OR NEW.version<>OLD.version+1
  OR ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.subject_ref,NEW.target_ref,NEW.statement_ref,NEW.statement_text,NEW.opened_by,NEW.created_at)
  IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.subject_ref,OLD.target_ref,OLD.statement_ref,OLD.statement_text,OLD.opened_by,OLD.created_at)
 THEN RAISE EXCEPTION 'portal_correction_transition_denied' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_portal.correction_guard() FROM PUBLIC;
COMMIT;
