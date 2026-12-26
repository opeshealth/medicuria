-- MEDICURIA V1451 - M10 maternity: a pregnancy that ended without a birth recorded here is closed, with a reason.
-- Until now such a woman stayed in the choice "Admit in labour" for good: only a birth or the end of a labour (V1242) could take her out of it.
-- maternity_pregnancy_closures: who closed which pregnancy, when and why. One per pregnancy, append-only. The pregnancy, its visits and its labours are not touched.
-- A closed pregnancy takes no new visit, labour or planned care; a check after birth stays possible (a birth elsewhere, V1242).
-- Additive: no existing row changes.
-- Apply R1451 straight after this file
BEGIN;
CREATE TABLE maternity_pregnancy_closures (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 pregnancy_id uuid NOT NULL,
 command_id uuid NOT NULL,
 reason text NOT NULL CHECK (reason IN ('PREGNANCY_ENDED_EARLY','BORN_ELSEWHERE','FOLLOWED_ELSEWHERE','DIED','OPENED_IN_ERROR')),
 note text CHECK (note IS NULL OR (note = btrim(note) AND length(note) BETWEEN 1 AND 1000)),
 closed_by uuid NOT NULL,
 closed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, pregnancy_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id, pregnancy_id) REFERENCES maternity_pregnancies(tenant_id, facility_id, pregnancy_id)
);
ALTER TABLE maternity_pregnancy_closures ENABLE ROW LEVEL SECURITY;
ALTER TABLE maternity_pregnancy_closures FORCE ROW LEVEL SECURITY;
REVOKE ALL ON maternity_pregnancy_closures FROM PUBLIC;
CREATE TRIGGER maternity_pregnancy_closures_append_only BEFORE UPDATE OR DELETE ON maternity_pregnancy_closures
 FOR EACH ROW EXECUTE FUNCTION maternity_append_only_guard();

-- A closure and a new labour of the same pregnancy take the same lock, so they never pass each other.
CREATE FUNCTION maternity_pregnancy_closures_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('maternity_pregnancy:' || NEW.pregnancy_id::text, 0));
 IF EXISTS (SELECT 1 FROM maternity_labours l WHERE l.tenant_id = NEW.tenant_id AND l.facility_id = NEW.facility_id AND l.pregnancy_id = NEW.pregnancy_id
            AND l.state IN ('ACTIVE','DELIVERED')) THEN
  RAISE EXCEPTION 'a pregnancy with an open labour or a birth is not closed this way' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $g$;
CREATE TRIGGER maternity_pregnancy_closures_guard BEFORE INSERT ON maternity_pregnancy_closures
 FOR EACH ROW EXECUTE FUNCTION maternity_pregnancy_closures_guard();

CREATE FUNCTION maternity_open_pregnancy_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('maternity_pregnancy:' || NEW.pregnancy_id::text, 0));
 IF EXISTS (SELECT 1 FROM maternity_pregnancy_closures x WHERE x.tenant_id = NEW.tenant_id AND x.facility_id = NEW.facility_id AND x.pregnancy_id = NEW.pregnancy_id) THEN
  RAISE EXCEPTION 'this pregnancy is closed' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $g$;
CREATE TRIGGER maternity_labours_open_pregnancy BEFORE INSERT ON maternity_labours FOR EACH ROW EXECUTE FUNCTION maternity_open_pregnancy_guard();
CREATE TRIGGER maternity_antenatal_visits_open_pregnancy BEFORE INSERT ON maternity_antenatal_visits FOR EACH ROW EXECUTE FUNCTION maternity_open_pregnancy_guard();
CREATE TRIGGER maternity_planned_care_open_pregnancy BEFORE INSERT ON maternity_planned_care FOR EACH ROW EXECUTE FUNCTION maternity_open_pregnancy_guard();
REVOKE ALL ON FUNCTION maternity_pregnancy_closures_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION maternity_open_pregnancy_guard() FROM PUBLIC;
-- The new table is covered by the M39 cell write fence (V145), same idempotent attach call as V1450.
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
