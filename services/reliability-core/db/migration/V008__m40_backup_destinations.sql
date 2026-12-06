-- M40 V008 (additive): where backup archives are copied. The destinations themselves (local disk, network share, offsite) are deployment
-- configuration; a facility only chooses which ones are on, and every copy to one is recorded. Choices and copies are audited (audit_events).
BEGIN;
CREATE TABLE medicuria_reliability.backup_destination_choices(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 destination_key varchar(40) NOT NULL CHECK(destination_key ~ '^[a-z][a-z0-9_-]{1,39}$'),
 enabled boolean NOT NULL, changed_by uuid NOT NULL, version bigint NOT NULL CHECK(version>=1),
 changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,destination_key));
CREATE TABLE medicuria_reliability.backup_copies(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, backup_id uuid NOT NULL,
 destination_key varchar(40) NOT NULL CHECK(destination_key ~ '^[a-z][a-z0-9_-]{1,39}$'),
 outcome varchar(10) NOT NULL CHECK(outcome IN ('COPIED','PRESENT','FAILED')),
 detail varchar(60), size_bytes bigint CHECK(size_bytes IS NULL OR size_bytes>=0), copied_by uuid NOT NULL,
 copied_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,facility_id,backup_id) REFERENCES medicuria_reliability.backups(cell_id,facility_id,id));
CREATE INDEX backup_copies_dest ON medicuria_reliability.backup_copies(cell_id,facility_id,destination_key,copied_at DESC);
CREATE TRIGGER backup_copies_immutable BEFORE UPDATE OR DELETE ON medicuria_reliability.backup_copies FOR EACH ROW EXECUTE FUNCTION medicuria_reliability.forbid_mutation();
CREATE TRIGGER backup_copies_no_truncate BEFORE TRUNCATE ON medicuria_reliability.backup_copies FOR EACH STATEMENT EXECUTE FUNCTION medicuria_reliability.forbid_mutation();
CREATE TRIGGER backup_destination_choices_no_truncate BEFORE TRUNCATE ON medicuria_reliability.backup_destination_choices FOR EACH STATEMENT EXECUTE FUNCTION medicuria_reliability.forbid_mutation();
ALTER TABLE medicuria_reliability.backup_destination_choices ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_reliability.backup_destination_choices FORCE ROW LEVEL SECURITY;
ALTER TABLE medicuria_reliability.backup_copies ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_reliability.backup_copies FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_reliability.backup_destination_choices,medicuria_reliability.backup_copies FROM PUBLIC;
CREATE POLICY reliability_scoped_access ON medicuria_reliability.backup_destination_choices FOR ALL TO medicuria_reliability_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
CREATE POLICY reliability_scoped_access ON medicuria_reliability.backup_copies FOR ALL TO medicuria_reliability_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE ON medicuria_reliability.backup_destination_choices TO medicuria_reliability_runtime;
GRANT SELECT,INSERT ON medicuria_reliability.backup_copies TO medicuria_reliability_runtime;
COMMIT;
