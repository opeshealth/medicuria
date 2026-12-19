-- M40 V209 (additive): declared service interruptions with the downtime (paper) procedure, what still works locally,
-- restoration and the close-out once paper entries are caught up. Every change is audited with its outbox event (Db.audit).
-- A row is never deleted; only its status moves forward OPEN -> RESTORED -> CLOSED.
BEGIN;
CREATE TABLE medicuria_reliability.service_interruptions(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 affected varchar(300) NOT NULL CHECK(length(btrim(affected))>0),
 still_works varchar(1000) NOT NULL CHECK(length(btrim(still_works))>0),
 downtime_procedure varchar(2000) NOT NULL CHECK(length(btrim(downtime_procedure))>0),
 status varchar(10) NOT NULL CHECK(status IN ('OPEN','RESTORED','CLOSED')),
 started_at timestamptz NOT NULL, declared_by uuid NOT NULL, declared_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 restored_at timestamptz, restored_by uuid,
 closed_at timestamptz, closed_by uuid,
 version bigint NOT NULL CHECK(version>=1),
 UNIQUE(cell_id,facility_id,id),
 CONSTRAINT interruption_restored CHECK(status='OPEN' OR (restored_at IS NOT NULL AND restored_by IS NOT NULL)),
 CONSTRAINT interruption_closed CHECK(status<>'CLOSED' OR (closed_at IS NOT NULL AND closed_by IS NOT NULL)),
 CONSTRAINT interruption_time_order CHECK(restored_at IS NULL OR restored_at>=started_at));
CREATE INDEX service_interruptions_recent ON medicuria_reliability.service_interruptions(cell_id,facility_id,declared_at DESC,id);
CREATE FUNCTION medicuria_reliability.interruption_forward_only() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF OLD.status='CLOSED' OR (OLD.status='RESTORED' AND NEW.status<>'CLOSED') OR (OLD.status='OPEN' AND NEW.status NOT IN ('RESTORED'))
  OR NEW.affected<>OLD.affected OR NEW.still_works<>OLD.still_works OR NEW.downtime_procedure<>OLD.downtime_procedure
  OR NEW.started_at<>OLD.started_at OR NEW.declared_by<>OLD.declared_by OR NEW.cell_id<>OLD.cell_id OR NEW.facility_id<>OLD.facility_id
  OR NEW.version<>OLD.version+1 THEN
  RAISE EXCEPTION 'm40_interruption_forward_only';
 END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER service_interruptions_forward BEFORE UPDATE ON medicuria_reliability.service_interruptions FOR EACH ROW EXECUTE FUNCTION medicuria_reliability.interruption_forward_only();
CREATE TRIGGER service_interruptions_no_delete BEFORE DELETE ON medicuria_reliability.service_interruptions FOR EACH ROW EXECUTE FUNCTION medicuria_reliability.forbid_mutation();
CREATE TRIGGER service_interruptions_no_truncate BEFORE TRUNCATE ON medicuria_reliability.service_interruptions FOR EACH STATEMENT EXECUTE FUNCTION medicuria_reliability.forbid_mutation();
ALTER TABLE medicuria_reliability.service_interruptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_reliability.service_interruptions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_reliability.service_interruptions FROM PUBLIC;
CREATE POLICY reliability_scoped_access ON medicuria_reliability.service_interruptions FOR ALL TO medicuria_reliability_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE ON medicuria_reliability.service_interruptions TO medicuria_reliability_runtime;
COMMIT;
