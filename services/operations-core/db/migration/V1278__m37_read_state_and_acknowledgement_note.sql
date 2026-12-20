-- MEDICURIA V1278 (M37, additive): the drawn Notifications page (4-reception.html) needs a read state apart from the acknowledgement,
-- a note kept with the acknowledgement, and the time of the acknowledgement.
--  * notification_reads: one append-only row per person and message ("Mark read", "Mark all read"). Reading never changes the job state, so
--    a critical alert stays unacknowledged, keeps its deadline and is still escalated.
--  * notification_jobs.acknowledged_at, acknowledgement_note, acknowledgement_note_required: written once, by the acknowledgement. The last
--    column is the hospital rule stamped on the row, so PostgreSQL refuses a missing note even if the service did not.
--  * notification_settings.critical_acknowledgement_note: FORM (default, as drawn: a form that offers the note must carry it for a critical
--    message), ALWAYS (refused from every screen without a note) or OFF. Changes are audited by the existing V194 trigger.
-- The previous version keeps running: every new column is nullable or has a default.
BEGIN;
CREATE TABLE medicuria_operations.notification_reads(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, item_id uuid NOT NULL,
 actor_id uuid NOT NULL,
 read_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,item_id,actor_id),
 FOREIGN KEY(cell_id,facility_id,item_id) REFERENCES medicuria_operations.items(cell_id,facility_id,id)
);
CREATE FUNCTION medicuria_operations.m37_read_immutable() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN RAISE EXCEPTION 'notification_read_immutable' USING ERRCODE='23000'; END $f$;
CREATE TRIGGER m37_read_immutable BEFORE UPDATE OR DELETE ON medicuria_operations.notification_reads
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m37_read_immutable();
REVOKE ALL ON FUNCTION medicuria_operations.m37_read_immutable() FROM PUBLIC;
ALTER TABLE medicuria_operations.notification_reads ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.notification_reads FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.notification_reads FROM PUBLIC;
CREATE POLICY operations_scoped_m37 ON medicuria_operations.notification_reads FOR ALL TO medicuria_operations_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_operations.notification_reads TO medicuria_operations_runtime;

ALTER TABLE medicuria_operations.notification_jobs
 ADD COLUMN acknowledged_at timestamptz,
 ADD COLUMN acknowledgement_note varchar(500),
 ADD COLUMN acknowledgement_note_required boolean NOT NULL DEFAULT false,
 ADD CONSTRAINT notification_acknowledgement_note_check CHECK(acknowledgement_note IS NULL OR length(btrim(acknowledgement_note))>=1),
 ADD CONSTRAINT notification_acknowledgement_note_required_check CHECK(NOT acknowledgement_note_required OR acknowledgement_note IS NOT NULL);

-- An acknowledgement is only ever added: its time, note and stamped rule never change afterwards.
CREATE FUNCTION medicuria_operations.m37_acknowledgement_kept() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF OLD.acknowledged_at IS NOT NULL AND (NEW.acknowledged_at IS DISTINCT FROM OLD.acknowledged_at
    OR NEW.acknowledged_by IS DISTINCT FROM OLD.acknowledged_by
    OR NEW.acknowledgement_note IS DISTINCT FROM OLD.acknowledgement_note
    OR NEW.acknowledgement_note_required IS DISTINCT FROM OLD.acknowledgement_note_required) THEN
  RAISE EXCEPTION 'notification_acknowledgement_immutable' USING ERRCODE='23000';
 END IF;
 -- Every path that acknowledges (this service's own page, and the generic item transition) gets its time, and the ALWAYS rule.
 IF NEW.state='ACKNOWLEDGED' AND OLD.state<>'ACKNOWLEDGED' THEN
  NEW.acknowledged_at:=COALESCE(NEW.acknowledged_at,clock_timestamp());
  IF EXISTS(SELECT 1 FROM medicuria_operations.notification_settings s WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id
      AND s.critical_acknowledgement_note='ALWAYS')
     AND EXISTS(SELECT 1 FROM medicuria_operations.items i WHERE i.cell_id=NEW.cell_id AND i.facility_id=NEW.facility_id AND i.id=NEW.item_id
      AND upper(btrim(COALESCE(i.fields->>'severity','')))='CRITICAL') THEN
   NEW.acknowledgement_note_required:=true;
  END IF;
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m37_acknowledgement_kept BEFORE UPDATE ON medicuria_operations.notification_jobs
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m37_acknowledgement_kept();
REVOKE ALL ON FUNCTION medicuria_operations.m37_acknowledgement_kept() FROM PUBLIC;

ALTER TABLE medicuria_operations.notification_settings
 ADD COLUMN critical_acknowledgement_note varchar(8) NOT NULL DEFAULT 'FORM'
  CHECK(critical_acknowledgement_note IN('FORM','ALWAYS','OFF'));

-- M39 cell write fence on the new table (as V519): without it a fleet process refuses to start.
DO $$ BEGIN
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $$;
COMMIT;
