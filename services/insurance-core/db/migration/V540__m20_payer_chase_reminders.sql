-- M20 drawing 17: the payer_chase_days reminder. When a register case has waited longer than the setting allows (a pre-authorisation, claim submission or appeal still SENT to the payer), one reminder
-- per case version is recorded here in the same transaction as its audit and outbox rows, and the reminder relay hands it to the M37 inbox
-- of the role INSURANCE_OFFICER. Append-only except the delivery state; FORCE RLS per cell and facility.
BEGIN;
CREATE TABLE medicuria_insurance.register_reminders(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 case_id uuid NOT NULL,case_version bigint NOT NULL CHECK(case_version>=1),
 setting_key varchar(48) NOT NULL CHECK(setting_key='payer_chase_days'),limit_value integer NOT NULL CHECK(limit_value>=1),
 state varchar(14) NOT NULL DEFAULT 'PENDING' CHECK(state IN('PENDING','DELIVERED','DEAD_LETTERED')),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts>=0),next_attempt_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 lease_id uuid,lease_until timestamptz,last_error varchar(64),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),delivered_at timestamptz,
 UNIQUE(cell_id,facility_id,case_id,case_version),
 FOREIGN KEY(cell_id,facility_id,case_id) REFERENCES medicuria_insurance.register_cases(cell_id,facility_id,id));
CREATE INDEX m20_register_reminders_due ON medicuria_insurance.register_reminders(cell_id,facility_id,state,next_attempt_at);
CREATE FUNCTION medicuria_insurance.register_reminder_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' OR OLD.state<>'PENDING'
  OR ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.case_id,NEW.case_version,NEW.setting_key,NEW.limit_value,NEW.created_at)
   IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.case_id,OLD.case_version,OLD.setting_key,OLD.limit_value,OLD.created_at)
 THEN RAISE EXCEPTION 'm20_register_reminder_frozen' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m20_register_reminder_guard BEFORE UPDATE OR DELETE ON medicuria_insurance.register_reminders FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.register_reminder_guard();
ALTER TABLE medicuria_insurance.register_reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_insurance.register_reminders FORCE ROW LEVEL SECURITY;
CREATE POLICY scope ON medicuria_insurance.register_reminders USING
 (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true))
 WITH CHECK(cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true));
GRANT SELECT,INSERT,UPDATE ON medicuria_insurance.register_reminders TO medicuria_insurance_runtime;
REVOKE ALL ON FUNCTION medicuria_insurance.register_reminder_guard() FROM PUBLIC;
COMMIT;
