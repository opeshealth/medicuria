-- Long-term follow-up of patients treated for HIV or tuberculosis, and of the baby of a mother living with HIV (23 December 2026): who is followed, the day
-- of the next visit, what was seen or done to reach the patient, and how the follow-up ended. The missed-visit list is computed from the day of the next
-- visit; no interval is proposed, the care team enters the day. The register has its own right (programmes:followup:*): surveillance, coverage and finance
-- staff do not see it. Audit and outbox carry identifiers only, never the programme.
BEGIN;
CREATE TABLE medicuria_programmes.followup_enrolments(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 patient_ref uuid NOT NULL, programme varchar(24) NOT NULL CHECK(programme IN('HIV','TB','HIV_EXPOSED_INFANT')),
 started_on date NOT NULL, programme_number varchar(80), note varchar(1000),
 status varchar(10) NOT NULL DEFAULT 'ACTIVE' CHECK(status IN('ACTIVE','ENDED')),
 next_due_on date NOT NULL, last_seen_on date,
 outcome varchar(24) CHECK(outcome IN('COMPLETED','TRANSFERRED','LOST','DIED','NOT_INFECTED','ENTERED_IN_ERROR')), end_reason varchar(300), ended_by uuid, ended_at timestamptz,
 created_by uuid NOT NULL, command_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,command_id),UNIQUE(cell_id,facility_id,id),
 CHECK((status='ENDED')=(outcome IS NOT NULL AND end_reason IS NOT NULL AND ended_by IS NOT NULL AND ended_at IS NOT NULL)));
-- One running follow-up per patient and programme.
CREATE UNIQUE INDEX followup_one_active ON medicuria_programmes.followup_enrolments(cell_id,facility_id,patient_ref,programme) WHERE status='ACTIVE';
CREATE INDEX followup_due ON medicuria_programmes.followup_enrolments(cell_id,facility_id,next_due_on) WHERE status='ACTIVE';
CREATE TRIGGER followup_enrolments_row BEFORE UPDATE OR DELETE ON medicuria_programmes.followup_enrolments FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','next_due_on','last_seen_on','outcome','end_reason','ended_by','ended_at','version');
CREATE TRIGGER followup_enrolments_status BEFORE UPDATE ON medicuria_programmes.followup_enrolments FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('ACTIVE>ENDED');
CREATE TABLE medicuria_programmes.followup_entries(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, enrolment_id uuid NOT NULL,
 -- SEEN: the patient came. CONTACT: a call or a home visit after a missed day.
 kind varchar(10) NOT NULL CHECK(kind IN('SEEN','CONTACT')), entry_on date NOT NULL, next_due_on date NOT NULL, note varchar(1000),
 recorded_by uuid NOT NULL, command_id uuid NOT NULL, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,command_id),
 CHECK(kind='SEEN' OR note IS NOT NULL),
 FOREIGN KEY(cell_id,facility_id,enrolment_id) REFERENCES medicuria_programmes.followup_enrolments(cell_id,facility_id,id));
CREATE INDEX followup_entries_of ON medicuria_programmes.followup_entries(cell_id,facility_id,enrolment_id,recorded_at DESC);
CREATE TRIGGER followup_entries_immutable BEFORE UPDATE OR DELETE ON medicuria_programmes.followup_entries FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.forbid_mutation();
DO $protect$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['followup_enrolments','followup_entries'] LOOP
  EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON medicuria_programmes.%I FOR EACH STATEMENT EXECUTE FUNCTION medicuria_programmes.forbid_mutation()',rel||'_no_truncate',rel);
  EXECUTE format('ALTER TABLE medicuria_programmes.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_programmes.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_programmes.%I FROM PUBLIC',rel);
  EXECUTE format('CREATE POLICY programmes_scoped_access ON medicuria_programmes.%I FOR ALL TO medicuria_programmes_runtime '||
   'USING (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
 END LOOP;
END $protect$;
GRANT SELECT,INSERT,UPDATE ON medicuria_programmes.followup_enrolments TO medicuria_programmes_runtime;
GRANT SELECT,INSERT ON medicuria_programmes.followup_entries TO medicuria_programmes_runtime;
SELECT medicuria_programmes_fence.m39_attach_cell_write_fence();
COMMIT;
