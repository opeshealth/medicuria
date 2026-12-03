-- MEDICURIA M02 V006 - shift/qualification read model fed by an external roster (workforce) feed, plus an idempotent inbox marker.
-- The service never invents shifts: a resource flagged roster_required can only be booked while an unrevoked shift covers the slot (fail closed).
BEGIN;
ALTER TABLE medicuria_schedule.resources
 ADD COLUMN roster_required boolean NOT NULL DEFAULT false,
 ADD COLUMN required_qualification varchar(64) CHECK(required_qualification IS NULL OR required_qualification ~ '^[A-Z][A-Z0-9_]{1,63}$');
CREATE TABLE medicuria_schedule.roster_shifts(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,resource_id uuid NOT NULL,
 staff_ref uuid NOT NULL,starts_at timestamptz NOT NULL,ends_at timestamptz NOT NULL,
 qualifications text[] NOT NULL DEFAULT '{}' CHECK(cardinality(qualifications)<=16),
 source varchar(40) NOT NULL CHECK(source ~ '^[a-z][a-z0-9_.-]{1,39}$'),source_event_id uuid NOT NULL,
 revoked_at timestamptz,ingested_by uuid NOT NULL,ingested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,source,source_event_id),
 FOREIGN KEY(cell_id,facility_id,resource_id) REFERENCES medicuria_schedule.resources(cell_id,facility_id,id),
 CHECK(ends_at>starts_at AND ends_at<=starts_at+interval '24 hours')
);
CREATE INDEX m02_roster_cover ON medicuria_schedule.roster_shifts(cell_id,facility_id,resource_id,starts_at) WHERE revoked_at IS NULL;
CREATE TABLE medicuria_schedule.inbox_messages(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,source varchar(40) NOT NULL,message_id uuid NOT NULL,
 processed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,source,message_id)
);
CREATE FUNCTION medicuria_schedule.roster_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' OR OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL
  OR ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.resource_id,NEW.staff_ref,NEW.starts_at,NEW.ends_at,NEW.qualifications,NEW.source,NEW.source_event_id,NEW.ingested_by,NEW.ingested_at)
     IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.resource_id,OLD.staff_ref,OLD.starts_at,OLD.ends_at,OLD.qualifications,OLD.source,OLD.source_event_id,OLD.ingested_by,OLD.ingested_at)
 THEN RAISE EXCEPTION 'm02_roster_immutable' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m02_roster_guard BEFORE UPDATE OR DELETE ON medicuria_schedule.roster_shifts
 FOR EACH ROW EXECUTE FUNCTION medicuria_schedule.roster_guard();
CREATE FUNCTION medicuria_schedule.inbox_immutable() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN RAISE EXCEPTION 'm02_inbox_immutable' USING ERRCODE='23514';END $f$;
CREATE TRIGGER m02_inbox_immutable BEFORE UPDATE OR DELETE ON medicuria_schedule.inbox_messages
 FOR EACH ROW EXECUTE FUNCTION medicuria_schedule.inbox_immutable();
DO $policy$ DECLARE rel text;BEGIN
 FOREACH rel IN ARRAY ARRAY['roster_shifts','inbox_messages']
 LOOP
  EXECUTE format('ALTER TABLE medicuria_schedule.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_schedule.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('CREATE POLICY hospital_scope ON medicuria_schedule.%I USING
  (cell_id::text=current_setting(''medicuria.cell'',true) AND facility_id::text=current_setting(''medicuria.facility'',true))
  WITH CHECK(cell_id::text=current_setting(''medicuria.cell'',true) AND facility_id::text=current_setting(''medicuria.facility'',true))',rel);
 END LOOP;
END $policy$;
GRANT SELECT,INSERT ON medicuria_schedule.roster_shifts,medicuria_schedule.inbox_messages TO medicuria_schedule_runtime;
GRANT UPDATE(revoked_at) ON medicuria_schedule.roster_shifts TO medicuria_schedule_runtime;
REVOKE ALL ON FUNCTION medicuria_schedule.roster_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_schedule.inbox_immutable() FROM PUBLIC;
COMMIT;
