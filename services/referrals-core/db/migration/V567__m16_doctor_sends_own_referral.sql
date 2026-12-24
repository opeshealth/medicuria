-- Owner decision 22 December 2026: the doctor has the final say on their own referrals. A second person who authorises, sends or closes a referral is now a
-- hospital setting, referral_second_person, OFF by default. It is changed through the same audited proposal as the other register settings (V501).
-- The two "not the same person" checks of V001 and the one of V004 stay, and read the setting in force, which a trigger STAMPS on the row when the
-- step is done; the application cannot choose the stamp. A row authorised or sent before this migration has no stamp and keeps the check as it was.
-- Unchanged: nobody answers a referral they wrote (V566), the evidence each step needs, and the setting change itself, which the proposer cannot approve.
-- Rollback: approve referral_second_person = yes and referral_consent_required = yes; the stamped rows stay readable.
BEGIN;
ALTER TABLE medicuria_referral.register_setting_changes DROP CONSTRAINT register_setting_changes_setting_key_check;
ALTER TABLE medicuria_referral.register_setting_changes DROP CONSTRAINT register_setting_changes_value_shape;
ALTER TABLE medicuria_referral.register_setting_changes
 ADD CONSTRAINT register_setting_changes_setting_key_check CHECK(setting_key IN('register_single_person_allowed','urgent_referral_answer_hours','referral_letter_on_each_row','handover_requests_transport','m16.doctor.mayEscalateAnswerClose','referral_second_person','referral_consent_required')),
 ADD CONSTRAINT register_setting_changes_value_shape CHECK(
  (setting_key IN('register_single_person_allowed','referral_letter_on_each_row','handover_requests_transport','m16.doctor.mayEscalateAnswerClose','referral_second_person','referral_consent_required') AND value IS NOT NULL AND int_value IS NULL) OR
  (setting_key='urgent_referral_answer_hours' AND value IS NULL AND int_value BETWEEN 1 AND 168));

-- A referral setting in force: the newest approved change, else off. Runs with the caller's rights, so row-level security limits it to the facility.
CREATE FUNCTION medicuria_referral.referral_setting_on(c uuid,f uuid,k text) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $f$
 SELECT COALESCE((SELECT s.value FROM medicuria_referral.register_setting_changes s WHERE s.cell_id=c AND s.facility_id=f
  AND s.setting_key=k AND s.status='APPROVED' ORDER BY s.decided_at DESC LIMIT 1),false)
$f$;
REVOKE ALL ON FUNCTION medicuria_referral.referral_setting_on(uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_referral.referral_setting_on(uuid,uuid,text) TO medicuria_referral_runtime;

-- One stamp per step: the setting may change between the authorisation and the sending.
ALTER TABLE medicuria_referral.referrals ADD COLUMN authorize_second_person boolean,ADD COLUMN send_second_person boolean;
CREATE FUNCTION medicuria_referral.referral_second_person_stamp() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.authorized_by IS NOT DISTINCT FROM OLD.authorized_by THEN NEW.authorize_second_person:=OLD.authorize_second_person;
 ELSE NEW.authorize_second_person:=CASE WHEN NEW.authorized_by IS NULL THEN NULL ELSE medicuria_referral.referral_setting_on(NEW.cell_id,NEW.facility_id,'referral_second_person') END;END IF;
 IF NEW.sent_by IS NOT DISTINCT FROM OLD.sent_by THEN NEW.send_second_person:=OLD.send_second_person;
 ELSE NEW.send_second_person:=CASE WHEN NEW.sent_by IS NULL THEN NULL ELSE medicuria_referral.referral_setting_on(NEW.cell_id,NEW.facility_id,'referral_second_person') END;END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_referral.referral_second_person_stamp() FROM PUBLIC;
CREATE TRIGGER a_m16_second_person_stamp BEFORE UPDATE ON medicuria_referral.referrals
 FOR EACH ROW EXECUTE FUNCTION medicuria_referral.referral_second_person_stamp();

-- The two V001 checks have generated names: find each by what it says, and stop if it is not there exactly once.
DO $d$
DECLARE says text;names text[];
BEGIN
 FOREACH says IN ARRAY ARRAY['creator_id <> COALESCE(authorized_by','authorized_by <> sent_by'] LOOP
  SELECT array_agg(conname::text) INTO names FROM pg_constraint WHERE conrelid='medicuria_referral.referrals'::regclass AND contype='c' AND position(says IN pg_get_constraintdef(oid))>0;
  IF names IS NULL OR cardinality(names)<>1 THEN RAISE EXCEPTION 'expected one check with "%", found %',says,names;END IF;
  EXECUTE format('ALTER TABLE medicuria_referral.referrals DROP CONSTRAINT %I',names[1]);
 END LOOP;
END $d$;
ALTER TABLE medicuria_referral.referrals DROP CONSTRAINT referrals_reopen_independent;
ALTER TABLE medicuria_referral.referrals
 ADD CONSTRAINT referrals_authorize_independent CHECK(authorized_by IS NULL OR authorized_by<>creator_id OR authorize_second_person IS FALSE),
 ADD CONSTRAINT referrals_reopen_independent CHECK(reopened_by IS NULL OR authorized_by IS NULL OR authorized_by<>reopened_by OR authorize_second_person IS FALSE),
 ADD CONSTRAINT referrals_send_independent CHECK(authorized_by IS NULL OR sent_by IS NULL OR authorized_by<>sent_by OR send_second_person IS FALSE);

-- The patient's consent proof for a referral is also a setting, referral_consent_required, OFF by default (same decision). A proof that is given is still
-- recorded and still checked when the referral is written. The rule in force is stamped when the referral is written, authorised and sent. A referral
-- written before this migration always has its proof.
ALTER TABLE medicuria_referral.referrals ALTER COLUMN consent_proof_id DROP NOT NULL,ADD COLUMN consent_required boolean;
CREATE FUNCTION medicuria_referral.referral_consent_stamp() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' OR (NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN('AUTHORIZED','SENT'))
 THEN NEW.consent_required:=medicuria_referral.referral_setting_on(NEW.cell_id,NEW.facility_id,'referral_consent_required');
 ELSE NEW.consent_required:=OLD.consent_required;END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_referral.referral_consent_stamp() FROM PUBLIC;
CREATE TRIGGER a_m16_consent_stamp BEFORE INSERT OR UPDATE ON medicuria_referral.referrals
 FOR EACH ROW EXECUTE FUNCTION medicuria_referral.referral_consent_stamp();
ALTER TABLE medicuria_referral.referrals
 ADD CONSTRAINT referrals_consent_when_required CHECK(consent_proof_id IS NOT NULL OR consent_required IS FALSE);
COMMIT;
