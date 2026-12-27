-- MEDICURIA M16 V570 (additive) - what the referral settings promise now holds on every way a patient is referred. Defaults keep today's behaviour.
--  1. The drawn "New referral" form (register screen rprep) knows the patient's valid consent for the hospital it names. Without one the page warns and the
--     form still goes, as it always did. Only referral_form_consent_required (default NO) refuses it. It is a setting of its own: a hospital that asks
--     for the consent on ordinary referrals gets no new stop from this update. Emergency goes without. The rule in force is STAMPED on the row.
--  2. The urgent_referral_answer_hours reminder can name an ordinary referral as well as a register case.
--  3. referral_settings_second_person (default YES): a second person approves a change of these settings. Stamped when the change is decided, so
--     switching it off still needs two people. The list of the evidence issuers (V006) is not touched.
--  4. referral_reply_days_1, _2, _3 (1, 3 and 7 days): the choices "Answer wanted in" of a new referral.
--  5. referral_escalation_second_person (default YES): whoever raised an escalation does not confirm it. Stamped when it is confirmed.
-- Undo: db/undo/U570__m16_consent_urgent_reminders_settings.sql.
BEGIN;
-- ---- 3 and 4: the settings
ALTER TABLE medicuria_referral.register_setting_changes DROP CONSTRAINT register_setting_changes_setting_key_check;
ALTER TABLE medicuria_referral.register_setting_changes DROP CONSTRAINT register_setting_changes_value_shape;
ALTER TABLE medicuria_referral.register_setting_changes
 ADD CONSTRAINT register_setting_changes_setting_key_check CHECK(setting_key IN('register_single_person_allowed','urgent_referral_answer_hours','referral_letter_on_each_row','handover_requests_transport','m16.doctor.mayEscalateAnswerClose','referral_second_person','referral_consent_required','referral_settings_second_person','referral_form_consent_required','referral_escalation_second_person','referral_reply_days_1','referral_reply_days_2','referral_reply_days_3')),
 ADD CONSTRAINT register_setting_changes_value_shape CHECK(
  (setting_key IN('register_single_person_allowed','referral_letter_on_each_row','handover_requests_transport','m16.doctor.mayEscalateAnswerClose','referral_second_person','referral_consent_required','referral_settings_second_person','referral_form_consent_required','referral_escalation_second_person') AND value IS NOT NULL AND int_value IS NULL) OR
  (setting_key='urgent_referral_answer_hours' AND value IS NULL AND int_value BETWEEN 1 AND 168) OR
  (setting_key IN('referral_reply_days_1','referral_reply_days_2','referral_reply_days_3') AND value IS NULL AND int_value BETWEEN 1 AND 90));

ALTER TABLE medicuria_referral.register_setting_changes ADD COLUMN second_person boolean;
-- No approved row means yes. Runs with the caller's rights, so row-level security limits it to the facility.
CREATE FUNCTION medicuria_referral.referral_settings_need_second(c uuid,f uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $f$
 SELECT COALESCE((SELECT s.value FROM medicuria_referral.register_setting_changes s WHERE s.cell_id=c AND s.facility_id=f
  AND s.setting_key='referral_settings_second_person' AND s.status='APPROVED' ORDER BY s.decided_at DESC LIMIT 1),true)
$f$;
REVOKE ALL ON FUNCTION medicuria_referral.referral_settings_need_second(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_referral.referral_settings_need_second(uuid,uuid) TO medicuria_referral_runtime;
-- The application cannot choose the stamp.
CREATE FUNCTION medicuria_referral.register_setting_second_stamp() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 NEW.second_person:=CASE WHEN TG_OP='INSERT' OR NEW.decided_by IS NULL THEN NULL ELSE medicuria_referral.referral_settings_need_second(NEW.cell_id,NEW.facility_id) END;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_referral.register_setting_second_stamp() FROM PUBLIC;
CREATE TRIGGER a_m16_setting_second_stamp BEFORE INSERT OR UPDATE ON medicuria_referral.register_setting_changes
 FOR EACH ROW EXECUTE FUNCTION medicuria_referral.register_setting_second_stamp();
-- The V501 check has a generated name: find it by what it says, and stop if it is not there exactly once.
DO $d$
DECLARE names text[];
BEGIN
 SELECT array_agg(conname::text) INTO names FROM pg_constraint WHERE conrelid='medicuria_referral.register_setting_changes'::regclass AND contype='c' AND position('decided_by <> proposed_by' IN pg_get_constraintdef(oid))>0;
 IF names IS NULL OR cardinality(names)<>1 THEN RAISE EXCEPTION 'expected one check that the decider is another person, found %',names;END IF;
 EXECUTE format('ALTER TABLE medicuria_referral.register_setting_changes DROP CONSTRAINT %I',names[1]);
END $d$;
ALTER TABLE medicuria_referral.register_setting_changes
 ADD CONSTRAINT register_setting_changes_independent CHECK(decided_by IS NULL OR decided_by<>proposed_by OR second_person IS FALSE);

-- ---- 1: the patient's consent on the drawn form
ALTER TABLE medicuria_referral.register_cases ADD COLUMN consent_required boolean,ADD COLUMN consent_proof_id uuid,
 ADD CONSTRAINT register_cases_consent_proof FOREIGN KEY(cell_id,facility_id,consent_proof_id) REFERENCES medicuria_referral.authority_proofs(cell_id,facility_id,proof_id),
 ADD CONSTRAINT register_cases_consent_when_required CHECK(consent_required IS NOT TRUE OR consent_proof_id IS NOT NULL);
CREATE INDEX m16_register_cases_consent ON medicuria_referral.register_cases(cell_id,facility_id,consent_proof_id) WHERE consent_proof_id IS NOT NULL;
CREATE FUNCTION medicuria_referral.register_case_consent_stamp() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN NEW.consent_required:=NULL;NEW.consent_proof_id:=NULL;RETURN NEW;END IF;
 IF NEW.screen='rprep' AND NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN('PENDING','SENT') THEN
  NEW.consent_required:=NEW.fields->>'f5' IS DISTINCT FROM 'Emergency' AND medicuria_referral.referral_setting_on(NEW.cell_id,NEW.facility_id,'referral_form_consent_required');
  IF NEW.consent_proof_id IS DISTINCT FROM OLD.consent_proof_id AND NEW.consent_proof_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM medicuria_referral.authority_proofs p
   WHERE p.cell_id=NEW.cell_id AND p.facility_id=NEW.facility_id AND p.proof_id=NEW.consent_proof_id AND p.kind='PATIENT_CONSENT' AND p.patient_ref=NEW.patient_ref
   AND p.revoked_at IS NULL AND p.valid_from<=clock_timestamp() AND p.valid_until>clock_timestamp())
  THEN RAISE EXCEPTION 'm16_consent_of_another_patient' USING ERRCODE='23514';END IF;
 ELSE NEW.consent_required:=OLD.consent_required;NEW.consent_proof_id:=OLD.consent_proof_id;END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_referral.register_case_consent_stamp() FROM PUBLIC;
CREATE TRIGGER a_m16_register_case_consent_stamp BEFORE INSERT OR UPDATE ON medicuria_referral.register_cases
 FOR EACH ROW EXECUTE FUNCTION medicuria_referral.register_case_consent_stamp();

-- The newest valid consent of a patient for the hospital a form names in words, not recorded for the reader's own hand; NULL when there is none. The name
-- is compared without capitals, spaces and punctuation, with its town, or alone when only one entry has that name. Runs with the caller's rights.
CREATE FUNCTION medicuria_referral.plain_name(t text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $f$
 SELECT regexp_replace(lower(t),U&'[[:space:],.()/\00B7-]+','','g')
$f$;
CREATE FUNCTION medicuria_referral.form_consent(c uuid,f uuid,patient uuid,hospital text,reader uuid) RETURNS uuid LANGUAGE sql STABLE SET search_path=pg_catalog AS $f$
 WITH n AS (SELECT h.hospital_id,medicuria_referral.plain_name(h.name||h.town)=medicuria_referral.plain_name(hospital) AS whole FROM medicuria_referral.receiving_hospitals h
   WHERE h.cell_id=c AND h.facility_id=f AND medicuria_referral.plain_name(hospital) IN(medicuria_referral.plain_name(h.name||h.town),medicuria_referral.plain_name(h.name))),
  one AS (SELECT n.hospital_id,count(*) OVER() AS found FROM n WHERE n.whole OR NOT EXISTS(SELECT 1 FROM n x WHERE x.whole))
 SELECT p.proof_id FROM one JOIN medicuria_referral.authority_proofs p ON p.recipient_facility=one.hospital_id
  WHERE one.found=1 AND p.cell_id=c AND p.facility_id=f AND p.patient_ref=patient AND p.referral_id IS NULL AND p.kind='PATIENT_CONSENT' AND p.external_actor<>reader
   AND p.revoked_at IS NULL AND p.valid_from<=clock_timestamp() AND p.valid_until>clock_timestamp() ORDER BY p.valid_until DESC,p.proof_id LIMIT 1
$f$;
REVOKE ALL ON FUNCTION medicuria_referral.plain_name(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_referral.form_consent(uuid,uuid,uuid,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_referral.plain_name(text) TO medicuria_referral_runtime;
GRANT EXECUTE ON FUNCTION medicuria_referral.form_consent(uuid,uuid,uuid,text,uuid) TO medicuria_referral_runtime;

-- ---- 5: who may confirm that an escalation was seen
CREATE FUNCTION medicuria_referral.escalation_needs_second(c uuid,f uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $f$
 SELECT COALESCE((SELECT s.value FROM medicuria_referral.register_setting_changes s WHERE s.cell_id=c AND s.facility_id=f
  AND s.setting_key='referral_escalation_second_person' AND s.status='APPROVED' ORDER BY s.decided_at DESC LIMIT 1),true)
$f$;
REVOKE ALL ON FUNCTION medicuria_referral.escalation_needs_second(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_referral.escalation_needs_second(uuid,uuid) TO medicuria_referral_runtime;
ALTER TABLE medicuria_referral.referral_escalations ADD COLUMN second_person_required boolean;
CREATE FUNCTION medicuria_referral.escalation_second_stamp() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 NEW.second_person_required:=CASE WHEN NEW.acknowledged_by IS NULL THEN NULL WHEN TG_OP='UPDATE' AND OLD.acknowledged_by IS NOT NULL THEN OLD.second_person_required
  ELSE medicuria_referral.escalation_needs_second(NEW.cell_id,NEW.facility_id) END;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_referral.escalation_second_stamp() FROM PUBLIC;
CREATE TRIGGER a_m16_escalation_second_stamp BEFORE INSERT OR UPDATE ON medicuria_referral.referral_escalations
 FOR EACH ROW EXECUTE FUNCTION medicuria_referral.escalation_second_stamp();
-- The V003 check has a generated name: found by what it says, as above.
DO $d$
DECLARE names text[];
BEGIN
 SELECT array_agg(conname::text) INTO names FROM pg_constraint WHERE conrelid='medicuria_referral.referral_escalations'::regclass AND contype='c' AND position('acknowledged_by <> raised_by' IN pg_get_constraintdef(oid))>0;
 IF names IS NULL OR cardinality(names)<>1 THEN RAISE EXCEPTION 'expected one check that another person confirms an escalation, found %',names;END IF;
 EXECUTE format('ALTER TABLE medicuria_referral.referral_escalations DROP CONSTRAINT %I',names[1]);
END $d$;
ALTER TABLE medicuria_referral.referral_escalations
 ADD CONSTRAINT referral_escalations_independent CHECK(acknowledged_by IS NULL OR acknowledged_by<>raised_by OR second_person_required IS FALSE);

-- ---- 2: a reminder is about a register case or about a referral; case_version is the version of the one it names
ALTER TABLE medicuria_referral.register_reminders ALTER COLUMN case_id DROP NOT NULL,ADD COLUMN referral_id uuid,ADD COLUMN referral_facility uuid,
 ADD CONSTRAINT register_reminders_one_subject CHECK((case_id IS NULL)<>(referral_id IS NULL) AND (referral_id IS NULL)=(referral_facility IS NULL)),
 ADD CONSTRAINT register_reminders_referral FOREIGN KEY(cell_id,referral_facility,referral_id) REFERENCES medicuria_referral.referrals(cell_id,facility_id,id);
CREATE UNIQUE INDEX m16_register_reminders_one_referral ON medicuria_referral.register_reminders(cell_id,facility_id,referral_id,case_version) WHERE referral_id IS NOT NULL;
CREATE INDEX m16_register_reminders_referral ON medicuria_referral.register_reminders(cell_id,referral_facility,referral_id) WHERE referral_id IS NOT NULL;
CREATE OR REPLACE FUNCTION medicuria_referral.register_reminder_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' OR OLD.state<>'PENDING'
  OR ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.case_id,NEW.referral_id,NEW.referral_facility,NEW.case_version,NEW.setting_key,NEW.limit_value,NEW.created_at)
   IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.case_id,OLD.referral_id,OLD.referral_facility,OLD.case_version,OLD.setting_key,OLD.limit_value,OLD.created_at)
 THEN RAISE EXCEPTION 'm16_register_reminder_frozen' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
COMMIT;
