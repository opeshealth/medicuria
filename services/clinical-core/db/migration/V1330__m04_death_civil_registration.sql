-- MEDICURIA V1330 - M04: what happens to a signed death afterwards: its declaration at the civil registry and the codes of its causes (23 December 2026).
-- death_civil_registrations: append-only revisions per signed death confirmation (V518). The latest revision is the state in force and holds everything known:
-- the day the death was declared, the number of the act, the registry office, and the code (ICD) of each cause the doctor wrote. Every part is optional, a row
-- without any part is refused. The signed confirmation itself is never changed.
-- The statistics count the deaths with and without a declaration, and with and without a coded underlying cause, from these rows.
-- Grants and policies: R1330. Apply before the clinical service of the same release; the earlier service keeps working.
BEGIN;
CREATE TABLE death_civil_registrations (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 confirmation_id uuid NOT NULL,
 revision integer NOT NULL CHECK (revision >= 1),
 command_id uuid NOT NULL,
 declared_on date,
 act_number varchar(60) CHECK (length(btrim(act_number)) >= 1),
 registry_office varchar(160) CHECK (length(btrim(registry_office)) >= 2),
 code_direct varchar(12) CHECK (code_direct ~ '^[A-Z0-9][A-Z0-9.]{1,11}$'),
 code_due_to varchar(12) CHECK (code_due_to ~ '^[A-Z0-9][A-Z0-9.]{1,11}$'),
 code_underlying varchar(12) CHECK (code_underlying ~ '^[A-Z0-9][A-Z0-9.]{1,11}$'),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, confirmation_id, revision),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id, confirmation_id) REFERENCES death_confirmations (tenant_id, facility_id, confirmation_id),
 CONSTRAINT death_civil_registrations_not_empty CHECK (num_nonnulls(declared_on, act_number, registry_office, code_direct, code_due_to, code_underlying) >= 1),
 CONSTRAINT death_civil_registrations_act_has_day CHECK (act_number IS NULL OR declared_on IS NOT NULL)
);
CREATE FUNCTION death_civil_registrations_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $guard$
DECLARE last integer; died timestamptz;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'death civil registrations are append-only' USING ERRCODE = '23514'; END IF;
 SELECT max(revision) INTO last FROM death_civil_registrations x WHERE x.tenant_id = NEW.tenant_id AND x.facility_id = NEW.facility_id AND x.confirmation_id = NEW.confirmation_id;
 IF NEW.revision <> COALESCE(last, 0) + 1 THEN RAISE EXCEPTION 'death civil registration revisions advance by one' USING ERRCODE = '23514'; END IF;
 -- One day of margin for the difference between the hospital's day and UTC.
 SELECT d.confirmed_at INTO died FROM death_confirmations d WHERE d.tenant_id = NEW.tenant_id AND d.facility_id = NEW.facility_id AND d.confirmation_id = NEW.confirmation_id;
 IF NEW.declared_on < (died AT TIME ZONE 'UTC')::date - 1 OR NEW.declared_on > (NEW.recorded_at AT TIME ZONE 'UTC')::date + 1 THEN
  RAISE EXCEPTION 'the declaration is between the death and today' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END
$guard$;
REVOKE ALL ON FUNCTION death_civil_registrations_guard() FROM PUBLIC;
CREATE TRIGGER death_civil_registrations_guard BEFORE INSERT OR UPDATE OR DELETE ON death_civil_registrations FOR EACH ROW EXECUTE FUNCTION death_civil_registrations_guard();
CREATE TRIGGER death_civil_registrations_no_truncate BEFORE TRUNCATE ON death_civil_registrations FOR EACH STATEMENT EXECUTE FUNCTION death_civil_registrations_guard();
ALTER TABLE death_civil_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE death_civil_registrations FORCE ROW LEVEL SECURITY;
REVOKE ALL ON death_civil_registrations FROM PUBLIC;
-- The register is read by year.
CREATE INDEX IF NOT EXISTS death_confirmations_time ON death_confirmations (tenant_id, facility_id, confirmed_at DESC, confirmation_id);
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
