-- MEDICURIA M16 V568 (additive) - the hospitals this hospital refers patients to, by name, town and telephone number.
-- Until now a receiving hospital could only be named by its technical identifier. The identifier of an entry here is the one a referral already
-- carries (referrals.recipient_facility); a hospital that runs Medicuria keeps its own identifier, another gets a new one. A doctor may add a hospital by
-- name when referring; the administrator corrects, completes or hides an entry. Entries are never deleted: old referrals keep their name.
-- Runtime rights are granted here as in V563. Rollback: the release before, then DROP TABLE medicuria_referral.receiving_hospitals.
BEGIN;
CREATE TABLE medicuria_referral.receiving_hospitals(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,hospital_id uuid NOT NULL,
 name varchar(160) NOT NULL CHECK(length(btrim(name))>=2 AND name !~ '[[:cntrl:]<>]'),
 town varchar(80) NOT NULL DEFAULT '' CHECK(town !~ '[[:cntrl:]<>]'),
 phone varchar(40) NOT NULL DEFAULT '' CHECK(phone ~ '^[0-9+() ./-]*$'),
 active boolean NOT NULL DEFAULT true,version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 created_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_by uuid NOT NULL,updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,hospital_id),CHECK(hospital_id<>facility_id)
);
CREATE UNIQUE INDEX m16_receiving_hospitals_name ON medicuria_referral.receiving_hospitals(cell_id,facility_id,lower(name),lower(town));
ALTER TABLE medicuria_referral.receiving_hospitals ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_referral.receiving_hospitals FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_referral.receiving_hospitals FROM PUBLIC;
CREATE POLICY scope ON medicuria_referral.receiving_hospitals TO medicuria_referral_runtime
 USING(cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true))
 WITH CHECK(cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true));
GRANT SELECT,INSERT ON medicuria_referral.receiving_hospitals TO medicuria_referral_runtime;
GRANT UPDATE(name,town,phone,active,version,updated_by,updated_at) ON medicuria_referral.receiving_hospitals TO medicuria_referral_runtime;
-- The M39 cell write fence covers the new table as well.
DO $fence$ BEGIN
 IF to_regprocedure('medicuria_referral_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_referral_fence.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
