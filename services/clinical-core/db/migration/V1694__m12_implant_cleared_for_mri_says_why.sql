-- MEDICURIA V1694 (M12, additive): a patient with an implant or metal in the body is cleared for an MRI scan with a note that says why it is safe.
-- imaging_settings.mri_implant_note_required (default true). Until now the answer "yes" was cleared with no word about the implant. Other machines are not
-- concerned. Off, the scan goes ahead as before. The database checks it as the service does, for a new set of arrival answers only; no stored row changes.
-- No new grant: the column belongs to a table the runtime role already reads and adds to, and the function runs as the writer.
-- Apply with the service of the same release. Undo: db/undo/U1694.
BEGIN;
ALTER TABLE imaging_settings ADD COLUMN mri_implant_note_required boolean NOT NULL DEFAULT true;
CREATE FUNCTION imaging_arrival_implant_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $guard$
BEGIN
 IF COALESCE(btrim(NEW.allergy_note), '') = ''
    AND EXISTS (SELECT 1 FROM jsonb_each_text(NEW.answers) q WHERE q.key ~* 'implant|metal|pacemaker|stimulateur' AND upper(btrim(q.value)) NOT IN ('NO','NON','N','NOT APPLICABLE'))
    AND EXISTS (SELECT 1 FROM imaging_requests r WHERE r.tenant_id = NEW.tenant_id AND r.facility_id = NEW.facility_id AND r.request_id = NEW.request_id AND r.modality_code = 'MR')
    AND COALESCE((SELECT st.mri_implant_note_required FROM imaging_settings st WHERE st.tenant_id = NEW.tenant_id AND st.facility_id = NEW.facility_id
      ORDER BY st.version DESC LIMIT 1), true) THEN
  RAISE EXCEPTION 'an implant or metal is cleared for MRI with a note (facility setting)' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $guard$;
REVOKE ALL ON FUNCTION imaging_arrival_implant_guard() FROM PUBLIC;
CREATE TRIGGER imaging_arrival_screenings_implant BEFORE INSERT ON imaging_arrival_screenings FOR EACH ROW
 WHEN (NEW.kind = 'ARRIVAL' AND NEW.outcome = 'CLEARED') EXECUTE FUNCTION imaging_arrival_implant_guard();
COMMIT;
