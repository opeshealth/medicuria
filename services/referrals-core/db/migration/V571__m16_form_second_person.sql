-- MEDICURIA M16 V571 (additive) - referral_second_person also holds on the drawn referral form (register screen rprep), as on an ordinary referral (V567).
-- Where the hospital switched it on (default NO, as today): the author of the form does not sign it (a0), and whoever signed it does not send it (a1).
-- The rule in force is STAMPED on the step by the trigger; the application cannot choose it. Steps taken before this migration have no stamp and stay valid.
-- Undo: db/undo/U571__m16_form_second_person.sql.
BEGIN;
SET LOCAL lock_timeout='10s';
ALTER TABLE medicuria_referral.register_steps ADD COLUMN form_second_person boolean,
 ADD CONSTRAINT register_steps_form_independent CHECK(form_second_person IS NOT TRUE OR actor_id<>(CASE step WHEN 'a0' THEN case_creator ELSE previous_actor END));
CREATE FUNCTION medicuria_referral.register_step_second_stamp() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 NEW.form_second_person:=CASE WHEN NEW.screen='rprep' AND NEW.step IN('a0','a1') THEN medicuria_referral.referral_setting_on(NEW.cell_id,NEW.facility_id,'referral_second_person') END;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_referral.register_step_second_stamp() FROM PUBLIC;
CREATE TRIGGER a_m16_register_step_second_stamp BEFORE INSERT ON medicuria_referral.register_steps
 FOR EACH ROW EXECUTE FUNCTION medicuria_referral.register_step_second_stamp();
COMMIT;
