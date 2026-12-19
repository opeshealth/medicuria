-- MEDICURIA M24 V736: staff identity card verification.
-- The printed card carries a signed token (HMAC-SHA256 with the installation key MEDICURIA_HR_CARD_SIGNING_KEY) naming the
-- cell, facility, staff record and card revision. It is not a credential: it opens nothing and is different from the gate badge.
-- One card row per person: issuing again raises the revision, so every earlier printed card stops verifying; revoking marks it
-- REVOKED. The public verification read calls medicuria_hr.card_holder(), which returns only what the card itself shows
-- (staff number, name, job title, department, whether employment and the card are current), within the request's cell and facility.
BEGIN;
CREATE TABLE medicuria_hr.staff_cards(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,staff_id uuid NOT NULL,
 revision bigint NOT NULL CHECK(revision>0),
 status varchar(10) NOT NULL CHECK(status IN ('ACTIVE','REVOKED')),
 issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),issued_by uuid NOT NULL,
 revoked_at timestamptz,revoked_by uuid,
 PRIMARY KEY(cell_id,facility_id,staff_id),
 FOREIGN KEY(cell_id,facility_id,staff_id) REFERENCES medicuria_hr.staff(cell_id,facility_id,id),
 CHECK((status='ACTIVE' AND revoked_at IS NULL AND revoked_by IS NULL) OR (status='REVOKED' AND revoked_at IS NOT NULL AND revoked_by IS NOT NULL))
);
CREATE FUNCTION medicuria_hr.staff_card_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'staff_card_no_delete' USING ERRCODE='23514';END IF;
 IF ROW(NEW.cell_id,NEW.facility_id,NEW.staff_id) IS DISTINCT FROM ROW(OLD.cell_id,OLD.facility_id,OLD.staff_id)
  OR NEW.revision<OLD.revision OR (NEW.revision=OLD.revision AND NOT (OLD.status='ACTIVE' AND NEW.status='REVOKED')) THEN
  RAISE EXCEPTION 'staff_card_change_denied' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m24_staff_card_guard BEFORE UPDATE OR DELETE ON medicuria_hr.staff_cards
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.staff_card_guard();
ALTER TABLE medicuria_hr.staff_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_hr.staff_cards FORCE ROW LEVEL SECURITY;
CREATE POLICY hr_scoped_access ON medicuria_hr.staff_cards FOR ALL TO medicuria_hr_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid
  AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid
  AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE(revision,status,issued_at,issued_by,revoked_at,revoked_by) ON medicuria_hr.staff_cards TO medicuria_hr_runtime;

-- The definer (migration owner) reads the four tables only inside the request's cell and facility, like gate_employee (V004).
CREATE POLICY card_projection_owner ON medicuria_hr.staff_cards FOR SELECT TO CURRENT_USER
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
CREATE POLICY card_projection_owner ON medicuria_hr.positions FOR SELECT TO CURRENT_USER
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
CREATE POLICY card_projection_owner ON medicuria_hr.departments FOR SELECT TO CURRENT_USER
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
CREATE FUNCTION medicuria_hr.card_holder(holder uuid,card_revision bigint)
 RETURNS TABLE(staff_number varchar,given_name text,family_name text,position_title varchar,department_name varchar,
  staff_status text,card_status varchar,current_revision bigint,issued_at timestamptz)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $card$
  SELECT s.staff_number,s.given_name::text,s.family_name::text,p.title,d.name,s.status::text,c.status,c.revision,c.issued_at
  FROM medicuria_hr.staff_cards c
  JOIN medicuria_hr.staff s ON (s.cell_id,s.facility_id,s.id)=(c.cell_id,c.facility_id,c.staff_id)
  LEFT JOIN medicuria_hr.positions p ON (p.cell_id,p.facility_id,p.id)=(s.cell_id,s.facility_id,s.position_id)
  LEFT JOIN medicuria_hr.departments d ON (d.cell_id,d.facility_id,d.id)=(s.cell_id,s.facility_id,s.department_id)
  WHERE c.cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid
   AND c.facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid
   AND c.staff_id=holder AND card_revision IS NOT NULL
  LIMIT 1
 $card$;
REVOKE ALL ON FUNCTION medicuria_hr.card_holder(uuid,bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_hr.card_holder(uuid,bigint) TO medicuria_hr_runtime;
REVOKE ALL ON FUNCTION medicuria_hr.staff_card_guard() FROM PUBLIC;
COMMIT;
