BEGIN;

CREATE TABLE medicuria_hr.gate_authorities (
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 witness_origin text NOT NULL, signing_public_key text NOT NULL,
 PRIMARY KEY (cell_id,facility_id)
);

CREATE TABLE medicuria_hr.gate_visits (
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, staff_id uuid NOT NULL,
 entered_at timestamptz NOT NULL, entry_gate text NOT NULL, entry_witness uuid NOT NULL,
 entry_method text NOT NULL CHECK (entry_method IN ('SELF','BADGE')),
 exited_at timestamptz, exit_gate text, exit_witness uuid, attendance_id uuid,
 exit_method text CHECK (exit_method IN ('SELF','BADGE')),
 FOREIGN KEY (cell_id,facility_id,staff_id) REFERENCES medicuria_hr.staff(cell_id,facility_id,id),
 FOREIGN KEY (cell_id,facility_id,attendance_id) REFERENCES medicuria_hr.attendance_records(cell_id,facility_id,id),
 CHECK (exited_at IS NULL OR exited_at>entered_at),
 CHECK ((exited_at IS NULL)=(exit_gate IS NULL) AND (exited_at IS NULL)=(exit_witness IS NULL)
        AND (exited_at IS NULL)=(attendance_id IS NULL) AND (exited_at IS NULL)=(exit_method IS NULL))
);
CREATE UNIQUE INDEX gate_one_open_visit ON medicuria_hr.gate_visits(cell_id,facility_id,staff_id) WHERE exited_at IS NULL;
CREATE UNIQUE INDEX gate_one_attendance ON medicuria_hr.gate_visits(attendance_id) WHERE attendance_id IS NOT NULL;

ALTER TABLE medicuria_hr.gate_authorities ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_hr.gate_authorities FORCE ROW LEVEL SECURITY;
CREATE POLICY gate_trust_read ON medicuria_hr.gate_authorities FOR SELECT TO medicuria_hr_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid
 AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT ON medicuria_hr.gate_authorities TO medicuria_hr_runtime;

ALTER TABLE medicuria_hr.gate_visits ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_hr.gate_visits FORCE ROW LEVEL SECURITY;
CREATE POLICY gate_visit_scope ON medicuria_hr.gate_visits FOR ALL TO medicuria_hr_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid
 AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid
 AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT, INSERT ON medicuria_hr.gate_visits TO medicuria_hr_runtime;
GRANT UPDATE(exited_at,exit_gate,exit_witness,exit_method,attendance_id) ON medicuria_hr.gate_visits TO medicuria_hr_runtime;

CREATE TABLE medicuria_hr.staff_badges (
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, staff_id uuid NOT NULL,
 badge_hash text CHECK (badge_hash ~ '^[a-f0-9]{64}$'), revision bigint NOT NULL CHECK (revision>0),
 PRIMARY KEY (cell_id,facility_id,staff_id), UNIQUE (badge_hash),
 FOREIGN KEY (cell_id,facility_id,staff_id) REFERENCES medicuria_hr.staff(cell_id,facility_id,id)
);
ALTER TABLE medicuria_hr.staff_badges ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_hr.staff_badges FORCE ROW LEVEL SECURITY;
CREATE POLICY badge_scope ON medicuria_hr.staff_badges FOR ALL TO medicuria_hr_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid
 AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid
 AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE(badge_hash,revision) ON medicuria_hr.staff_badges TO medicuria_hr_runtime;

-- Narrow projection for attendance involving confidential employees. The definer can read only
-- the current site under FORCE RLS, and the function repeats the scope even for privileged installers.
CREATE POLICY gate_projection_owner ON medicuria_hr.staff FOR SELECT TO CURRENT_USER
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid
 AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
CREATE POLICY gate_projection_owner ON medicuria_hr.staff_badges FOR SELECT TO CURRENT_USER
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid
 AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
CREATE FUNCTION medicuria_hr.gate_employee(badge text)
 RETURNS TABLE(id uuid,staff_number varchar,is_self boolean)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $gate$
  SELECT s.id,s.staff_number,s.user_ref IS NOT DISTINCT FROM medicuria_hr.session_actor()
  FROM medicuria_hr.staff s
  WHERE s.cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid
   AND s.facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid
   AND medicuria_hr.session_actor() IS NOT NULL AND s.status='ACTIVE'
   AND ((badge IS NULL AND s.user_ref=medicuria_hr.session_actor()) OR
        (badge IS NOT NULL AND EXISTS (SELECT 1 FROM medicuria_hr.staff_badges b WHERE
          (b.cell_id,b.facility_id,b.staff_id)=(s.cell_id,s.facility_id,s.id) AND b.badge_hash=badge)))
  LIMIT 2
 $gate$;
REVOKE ALL ON FUNCTION medicuria_hr.gate_employee(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_hr.gate_employee(text) TO medicuria_hr_runtime;

CREATE FUNCTION medicuria_hr.guard_gate_visit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.entry_witness IS DISTINCT FROM medicuria_hr.session_actor() OR NEW.exited_at IS NOT NULL THEN
   RAISE EXCEPTION 'invalid gate entry' USING ERRCODE='23514';
  END IF;
 ELSIF OLD.exited_at IS NOT NULL OR NEW.exited_at IS NULL OR NEW.exit_witness IS DISTINCT FROM medicuria_hr.session_actor() THEN
  RAISE EXCEPTION 'invalid gate exit' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_gate_visit BEFORE INSERT OR UPDATE ON medicuria_hr.gate_visits
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.guard_gate_visit();
COMMIT;
