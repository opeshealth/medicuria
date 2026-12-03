-- Medicuria V153 - M01 a merge can be proposed again after a rejection. Forward-only: V002 and V023 are not edited. No GRANT or CREATE POLICY: R003 already covers both tables.
-- A merge proposal and its rejection do not change the patient, so its revision stays the same. V002 accepts one outbox event of a type per patient revision,
-- so it refused every later proposal (and rejection) at that revision. These two event types are now unique per command. Every other event keeps the V002 rule.
-- The second index allows one open proposal per pair of patients in either direction. It cannot be built while both directions are pending: the migration then stops
-- and changes nothing, and a person must reject one of the two first. Nothing is decided automatically.
-- Rollback (only while no pair has two requests or two rejections at one revision, otherwise the constraint fails and nothing changes), in one transaction:
--  ALTER TABLE clinical_outbox ADD UNIQUE (tenant_id, facility_id, aggregate_type, aggregate_id, aggregate_revision, event_type);
--  DROP INDEX clinical_outbox_one_per_revision_v153; DROP INDEX clinical_outbox_merge_one_per_command_v153; DROP INDEX patient_merge_one_pending_per_pair;
CREATE UNIQUE INDEX patient_merge_one_pending_per_pair ON patient_merge_requests
 (tenant_id, (LEAST(source_patient_id, target_patient_id)), (GREATEST(source_patient_id, target_patient_id))) WHERE status = 'PENDING';
CREATE UNIQUE INDEX clinical_outbox_one_per_revision_v153 ON clinical_outbox
 (tenant_id, facility_id, aggregate_type, aggregate_id, aggregate_revision, event_type) WHERE event_type NOT IN ('patient.merge.requested','patient.merge.rejected');
CREATE UNIQUE INDEX clinical_outbox_merge_one_per_command_v153 ON clinical_outbox
 (tenant_id, facility_id, event_type, correlation_id) WHERE event_type IN ('patient.merge.requested','patient.merge.rejected');
-- The V002 constraint has a generated name, so it is found by definition. Exactly one must match.
DO $replace$
DECLARE names text[];
BEGIN
 SELECT array_agg(conname::text) INTO names FROM pg_constraint WHERE conrelid='clinical_outbox'::regclass AND contype='u'
  AND pg_get_constraintdef(oid)='UNIQUE (tenant_id, facility_id, aggregate_type, aggregate_id, aggregate_revision, event_type)';
 IF COALESCE(array_length(names,1),0) <> 1 THEN
  RAISE EXCEPTION 'expected exactly one V002 outbox revision constraint, found %', names;
 END IF;
 EXECUTE format('ALTER TABLE clinical_outbox DROP CONSTRAINT %I',names[1]);
END $replace$;
