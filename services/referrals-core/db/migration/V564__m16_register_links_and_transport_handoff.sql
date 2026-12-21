-- MEDICURIA M16 V564 (additive) - the drawn referral records reach the next person (drawing 17).
--  * register_cases.source_case: the referral form a worklist line, an acceptance or a follow-up belongs to; source_referral: the referral
--    another hospital sent here, when a review is about it. Written once with the record, frozen like the rest of it.
--  * referral_notices: the receiving hospital may accept without a fixed date when it names the receiving person and the place in the
--    message, as the drawn Acceptance page does. A date is still allowed only on an acceptance, and an acceptance always says something.
--  * register_handoffs: one transport request per departure handover, handed to the transport register (M25) by the reminder relay. Pending
--    rows wait and are tried again; a refused one is kept with its reason. Nothing leaves the hospital.
--  * handover_requests_transport: hospital setting (default yes), changed by a two-person proposal like the other register settings.
BEGIN;
ALTER TABLE medicuria_referral.register_cases ADD COLUMN source_case uuid,ADD COLUMN source_referral uuid;
ALTER TABLE medicuria_referral.register_cases ADD CONSTRAINT m16_register_case_source
 FOREIGN KEY(cell_id,facility_id,source_case) REFERENCES medicuria_referral.register_cases(cell_id,facility_id,id);
CREATE INDEX m16_register_cases_source ON medicuria_referral.register_cases(cell_id,facility_id,source_case) WHERE source_case IS NOT NULL;
CREATE OR REPLACE FUNCTION medicuria_referral.register_case_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.version<>OLD.version+1 OR ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.screen,NEW.fields,NEW.patient_ref,NEW.payer_id,NEW.amount_minor,
    NEW.currency,NEW.created_by,NEW.command_id,NEW.created_at,NEW.source_case,NEW.source_referral) IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.screen,OLD.fields,
    OLD.patient_ref,OLD.payer_id,OLD.amount_minor,OLD.currency,OLD.created_by,OLD.command_id,OLD.created_at,OLD.source_case,OLD.source_referral)
  OR NOT EXISTS(SELECT 1 FROM medicuria_referral.register_transitions t WHERE t.screen=OLD.screen AND t.from_status=OLD.status AND t.to_status=NEW.status)
 THEN RAISE EXCEPTION 'm16_invalid_register_transition' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;

-- The unnamed V563 check (kind='ACCEPTED')=(appointment_at IS NOT NULL) is found by its text, then replaced.
DO $relax$ DECLARE c text;BEGIN
 FOR c IN SELECT conname FROM pg_constraint WHERE conrelid='medicuria_referral.referral_notices'::regclass AND contype='c'
   AND pg_get_constraintdef(oid) LIKE '%appointment_at%' LOOP
  EXECUTE format('ALTER TABLE medicuria_referral.referral_notices DROP CONSTRAINT %I',c);
 END LOOP;
END $relax$;
ALTER TABLE medicuria_referral.referral_notices
 ADD CONSTRAINT m16_notice_appointment CHECK(appointment_at IS NULL OR kind='ACCEPTED'),
 ADD CONSTRAINT m16_notice_acceptance_says_who CHECK(kind<>'ACCEPTED' OR appointment_at IS NOT NULL OR message IS NOT NULL);

CREATE TABLE medicuria_referral.register_handoffs(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,case_id uuid NOT NULL,
 target varchar(24) NOT NULL CHECK(target='TRANSPORT_REQUEST'),
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object' AND length(payload::text)<=20000),
 state varchar(14) NOT NULL DEFAULT 'PENDING' CHECK(state IN('PENDING','DELIVERED','DEAD_LETTERED')),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts>=0),next_attempt_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 lease_id uuid,lease_until timestamptz,last_error varchar(64),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),delivered_at timestamptz,
 UNIQUE(cell_id,facility_id,case_id,target),
 FOREIGN KEY(cell_id,facility_id,case_id) REFERENCES medicuria_referral.register_cases(cell_id,facility_id,id));
CREATE INDEX m16_register_handoffs_due ON medicuria_referral.register_handoffs(cell_id,facility_id,state,next_attempt_at);
CREATE FUNCTION medicuria_referral.register_handoff_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' OR OLD.state<>'PENDING' OR ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.case_id,NEW.target,NEW.payload,NEW.created_at)
   IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.case_id,OLD.target,OLD.payload,OLD.created_at)
 THEN RAISE EXCEPTION 'm16_register_handoff_frozen' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m16_register_handoff_guard BEFORE UPDATE OR DELETE ON medicuria_referral.register_handoffs FOR EACH ROW EXECUTE FUNCTION medicuria_referral.register_handoff_guard();
ALTER TABLE medicuria_referral.register_handoffs ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_referral.register_handoffs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_referral.register_handoffs FROM PUBLIC;
CREATE POLICY scope ON medicuria_referral.register_handoffs TO medicuria_referral_runtime USING
 (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true))
 WITH CHECK(cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true));
GRANT SELECT,INSERT,UPDATE ON medicuria_referral.register_handoffs TO medicuria_referral_runtime;
REVOKE ALL ON FUNCTION medicuria_referral.register_handoff_guard() FROM PUBLIC;

ALTER TABLE medicuria_referral.register_setting_changes DROP CONSTRAINT register_setting_changes_setting_key_check;
ALTER TABLE medicuria_referral.register_setting_changes DROP CONSTRAINT register_setting_changes_value_shape;
ALTER TABLE medicuria_referral.register_setting_changes
 ADD CONSTRAINT register_setting_changes_setting_key_check CHECK(setting_key IN('register_single_person_allowed','urgent_referral_answer_hours','referral_letter_on_each_row','handover_requests_transport')),
 ADD CONSTRAINT register_setting_changes_value_shape CHECK(
  (setting_key IN('register_single_person_allowed','referral_letter_on_each_row','handover_requests_transport') AND value IS NOT NULL AND int_value IS NULL) OR
  (setting_key='urgent_referral_answer_hours' AND value IS NULL AND int_value BETWEEN 1 AND 168));

DO $fence$ BEGIN
 IF to_regprocedure('medicuria_referral_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_referral_fence.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
