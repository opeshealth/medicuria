-- MEDICURIA V492 - M04 "My patients": the clinicians a visit is assigned to, on the encounter worklist index (owner request 2026-12-09).
-- The encounter aggregate already records the responsible clinician and the care team (encounter.assign_clinician, encounter.join_team,
-- encounter.leave_team, encounter.change_responsible; each an audited case command). The aggregate is encrypted, so the worklist cannot
-- filter on it; this version copies the two identifier fields to the index, written in the same transaction as the case row (EncounterWorklistIndex).
-- Additive only and authority-free: identifiers, no text. The existing R043 grants (SELECT, INSERT, UPDATE) and its tenant/facility RLS
-- policies (FORCE ROW LEVEL SECURITY since V043) already cover the new columns, and the service still limits every answer to the caller's care scope.
-- Rows written before this version read "unassigned" until the encounter's next command rewrites them (no SQL backfill of an encrypted aggregate);
-- the screen says so.
BEGIN;
ALTER TABLE encounter_worklist_index
 ADD COLUMN responsible_clinician uuid,
 ADD COLUMN care_team uuid[] NOT NULL DEFAULT '{}'::uuid[]
  CONSTRAINT encounter_worklist_index_care_team_bounded CHECK (cardinality(care_team)<=64 AND array_position(care_team,NULL) IS NULL);
CREATE INDEX encounter_worklist_index_responsible ON encounter_worklist_index (tenant_id, facility_id, responsible_clinician) WHERE responsible_clinician IS NOT NULL;
CREATE INDEX encounter_worklist_index_care_team ON encounter_worklist_index USING gin (care_team);
COMMIT;
