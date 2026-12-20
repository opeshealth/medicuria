-- MEDICURIA V900 - maternity items of the wards and maternity drawing (14-wards-maternity) that V524 did not store:
--  * the call for a caesarean from the labour ward ("Call for caesarean" -> "Send to theatre", Indication);
--  * the check after birth ("Mother and baby after birth": mother - pressure, bleeding, uterus; baby - breathing, temperature, feeding);
--  * the newborn care items ("Newborn care": vitamin K, eye care, breastfeeding started, BCG, polio dose 0, hepatitis B dose).
-- Rides the same M10 GATED BUILD (Issue #71) as V524. Additive, authority-free (R900 holds grants and policies). Tenant and facility
-- bound, FORCE row-level security. Clinical records: append-only, never edited or deleted; a correction is a new entry.
-- Audit (M10 nursing audit chain) and the clinical outbox event are written by the service in the same transaction (NursingDb.outbox).
-- The caesarean call does not close the labour: the labour stays ACTIVE until its birth (mode CAESAREAN) is recorded, so the partograph
-- and the birth stay on the same labour. The labour list shows "Sent to theatre" while a call exists and the labour is open.
CREATE TABLE maternity_caesarean_calls (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 call_id uuid NOT NULL,
 command_id uuid NOT NULL,
 labour_id uuid NOT NULL,
 indication text NOT NULL CHECK (indication = btrim(indication) AND length(indication) BETWEEN 1 AND 2000),
 called_by uuid NOT NULL,
 called_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, call_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id, labour_id) REFERENCES maternity_labours(tenant_id, facility_id, labour_id)
);
CREATE INDEX maternity_caesarean_calls_labour_idx ON maternity_caesarean_calls(tenant_id, facility_id, labour_id, called_at DESC);
CREATE TABLE maternity_postnatal_checks (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 check_id uuid NOT NULL,
 command_id uuid NOT NULL,
 birth_id uuid NOT NULL,
 mother text NOT NULL CHECK (mother = btrim(mother) AND length(mother) BETWEEN 1 AND 2000),
 baby text NOT NULL CHECK (baby = btrim(baby) AND length(baby) BETWEEN 1 AND 2000),
 checked_by uuid NOT NULL,
 checked_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, check_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id, birth_id) REFERENCES maternity_births(tenant_id, facility_id, birth_id)
);
CREATE INDEX maternity_postnatal_checks_birth_idx ON maternity_postnatal_checks(tenant_id, facility_id, birth_id, checked_at DESC);
-- Each care item is recorded once per birth (the drawing shows "To do" until done, then who and when).
CREATE TABLE maternity_newborn_care (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 care_id uuid NOT NULL,
 command_id uuid NOT NULL,
 birth_id uuid NOT NULL,
 care text NOT NULL CHECK (care IN ('VITAMIN_K','EYE_CARE','BREASTFEEDING','BCG','POLIO_0','HEPATITIS_B')),
 done_by uuid NOT NULL,
 done_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, care_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, birth_id, care),
 FOREIGN KEY (tenant_id, facility_id, birth_id) REFERENCES maternity_births(tenant_id, facility_id, birth_id)
);
-- Guards: a caesarean is called only on an ACTIVE labour; newborn care only after a live birth.
CREATE FUNCTION maternity_caesarean_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM maternity_labours l WHERE l.tenant_id = NEW.tenant_id AND l.facility_id = NEW.facility_id
                AND l.labour_id = NEW.labour_id AND l.state = 'ACTIVE') THEN
  RAISE EXCEPTION 'a caesarean is called only during an active labour' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $g$;
CREATE TRIGGER maternity_caesarean_guard BEFORE INSERT ON maternity_caesarean_calls FOR EACH ROW EXECUTE FUNCTION maternity_caesarean_guard();
CREATE FUNCTION maternity_newborn_care_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM maternity_births b WHERE b.tenant_id = NEW.tenant_id AND b.facility_id = NEW.facility_id
                AND b.birth_id = NEW.birth_id AND b.outcome = 'LIVE_BIRTH') THEN
  RAISE EXCEPTION 'newborn care is recorded only after a live birth' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $g$;
CREATE TRIGGER maternity_newborn_care_guard BEFORE INSERT ON maternity_newborn_care FOR EACH ROW EXECUTE FUNCTION maternity_newborn_care_guard();
DO $t$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['maternity_caesarean_calls','maternity_postnatal_checks','maternity_newborn_care'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
  EXECUTE format('REVOKE ALL ON %I FROM PUBLIC', t);
  EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION maternity_append_only_guard()', t||'_append_only', t);
 END LOOP;
END $t$;
REVOKE ALL ON FUNCTION maternity_caesarean_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION maternity_newborn_care_guard() FROM PUBLIC;
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
