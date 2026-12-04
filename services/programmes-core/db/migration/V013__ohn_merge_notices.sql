-- M01 merges and merge reversals told to OHN, and OHN-04 decisions on them. When M01 merges (or reverses the merge of) two patients who both hold an
-- OHN Health ID link, the M01 outbox relay hands the change to this service, which queues a merge notice in the exchange outbox in the same transaction.
-- The decision of the national MPI comes back as feedback and becomes a PROPOSED identity link change only; a second person approves it (X-F-P08).
-- Patient references never leave the hospital: the notice reference is a name-based UUID of the pair, and only the Health IDs travel.
BEGIN;
CREATE TABLE medicuria_programmes.ohn_merge_notices(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 source_event_id uuid NOT NULL, kind varchar(8) NOT NULL CHECK(kind IN('MERGE','REVERSAL')),
 source_patient_ref uuid NOT NULL, target_patient_ref uuid NOT NULL, CHECK(source_patient_ref<>target_patient_ref),
 notice_ref varchar(120) NOT NULL, notice_version int CHECK(notice_version>=1),
 survivor_health_id varchar(80), retired_health_id varchar(80), message_event_id uuid,
 status varchar(14) NOT NULL CHECK(status IN('NOT_APPLICABLE','SENT','DECIDED')), skip_reason varchar(40),
 decision varchar(8) CHECK(decision IN('ACCEPTED','DECLINED')), decision_message_ref uuid, link_change_ref uuid, link_change varchar(16) CHECK(link_change IN('UNLINK_PROPOSED','LINK_PROPOSED','NONE')),
 occurred_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(), updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,source_event_id),
 CHECK((status='NOT_APPLICABLE')=(skip_reason IS NOT NULL)),
 CHECK(status='NOT_APPLICABLE' OR (notice_version IS NOT NULL AND survivor_health_id IS NOT NULL AND retired_health_id IS NOT NULL AND message_event_id IS NOT NULL)),
 CHECK((status='DECIDED')=(decision IS NOT NULL AND decision_message_ref IS NOT NULL AND link_change IS NOT NULL)));
CREATE UNIQUE INDEX ohn_merge_notices_version ON medicuria_programmes.ohn_merge_notices(cell_id,facility_id,notice_ref,notice_version) WHERE notice_version IS NOT NULL;
CREATE TRIGGER ohn_merge_notices_row BEFORE UPDATE OR DELETE ON medicuria_programmes.ohn_merge_notices FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','decision','decision_message_ref','link_change_ref','link_change','updated_at','version');
CREATE TRIGGER ohn_merge_notices_status BEFORE UPDATE ON medicuria_programmes.ohn_merge_notices FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('SENT>DECIDED');
CREATE TRIGGER ohn_merge_notices_no_truncate BEFORE TRUNCATE ON medicuria_programmes.ohn_merge_notices FOR EACH STATEMENT EXECUTE FUNCTION medicuria_programmes.forbid_mutation();
ALTER TABLE medicuria_programmes.ohn_merge_notices ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_programmes.ohn_merge_notices FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_programmes.ohn_merge_notices FROM PUBLIC;
CREATE POLICY programmes_scoped_access ON medicuria_programmes.ohn_merge_notices FOR ALL TO medicuria_programmes_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE ON medicuria_programmes.ohn_merge_notices TO medicuria_programmes_runtime;
SELECT medicuria_programmes_fence.m39_attach_cell_write_fence();
COMMIT;
