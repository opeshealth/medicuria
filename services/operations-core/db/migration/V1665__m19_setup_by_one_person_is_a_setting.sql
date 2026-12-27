-- MEDICURIA V1665 (M19, additive): whether the everyday billing setup needs a second person is the hospital's choice.
--  * Until now the person who proposed a charge code, a way to pay, an automatic service or the wording of a paper could never approve it (V120, V440,
--    V124). Setting M19 billing_setup_needs_second_person (ships 1, as before). 0: the same person may, when they hold the right to approve.
--  * These four lists only. Accounts, the accounts of each role, currencies, tax rates and the payment rules with the credit limit always need another
--    person: they decide where money is booked and who may owe. Prices have their own setting (V1661).
--  * The rule in force is stamped on the entry at its approval, always from the setting and never from what the writer sent; guards and checks read it.
-- The earlier service keeps working: it refuses the same person in every case. Stored entries are not changed. Needs V1326 and V1661. Undo: U1665.
BEGIN;
ALTER TABLE medicuria_operations.m19_charge_codes ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_operations.m19_tender_types ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_operations.m19_service_tariffs ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_operations.m19_print_templates ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.m19_charge_codes.single_person_allowed IS 'M19 billing_setup_needs_second_person was 0 when this was approved';
COMMENT ON COLUMN medicuria_operations.m19_tender_types.single_person_allowed IS 'M19 billing_setup_needs_second_person was 0 when this was approved';
COMMENT ON COLUMN medicuria_operations.m19_service_tariffs.single_person_allowed IS 'M19 billing_setup_needs_second_person was 0 when this was approved';
COMMENT ON COLUMN medicuria_operations.m19_print_templates.single_person_allowed IS 'M19 billing_setup_needs_second_person was 0 when this was approved';

-- The guard of V1661, shared by every billing list: the three lists of this file join the prices, nothing else changes.
CREATE OR REPLACE FUNCTION medicuria_operations.m19_config_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
DECLARE strip text[]:=ARRAY['status','approved_by','approved_at','retired_at'];
 keys text[]:=ARRAY['cell_id','facility_id','code','role','price_id','policy_id','mapping_id'];k text;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm19_config_no_delete' USING ERRCODE='integrity_constraint_violation'; END IF;
 -- Proposed again after a refusal: the content may be new, the name and the hospital are the same.
 IF OLD.status='RETIRED' AND OLD.approved_by IS NULL AND NEW.status='DRAFT' AND NEW.approved_by IS NULL AND NEW.approved_at IS NULL AND NEW.retired_at IS NULL THEN
  FOREACH k IN ARRAY keys LOOP
   IF to_jsonb(NEW)->k IS DISTINCT FROM to_jsonb(OLD)->k THEN RAISE EXCEPTION 'm19_config_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
  END LOOP;
  RETURN NEW;
 END IF;
 IF OLD.status='DRAFT' AND NEW.status='RETIRED' THEN strip:=strip||'refusal_reason'::text; END IF;
 -- Prices, charge codes, ways to pay and automatic services carry the stamp of the hospital's rule; only an approval writes it (m19_price_person_rule, m19_setup_person_rule).
 IF OLD.status='DRAFT' AND NEW.status='ACTIVE' THEN strip:=strip||'single_person_allowed'::text; END IF;
 -- A price in force is ended by its successor: only its end changes, and only to an earlier moment.
 IF OLD.status='ACTIVE' AND NEW.status='ACTIVE' AND (to_jsonb(NEW)-'effective_until')=(to_jsonb(OLD)-'effective_until') AND (to_jsonb(NEW)->>'effective_until') IS NOT NULL
    AND ((to_jsonb(OLD)->>'effective_until') IS NULL OR (to_jsonb(NEW)->>'effective_until')::timestamptz<(to_jsonb(OLD)->>'effective_until')::timestamptz) THEN RETURN NEW; END IF;
 IF (to_jsonb(NEW)-strip) IS DISTINCT FROM (to_jsonb(OLD)-strip) THEN
  RAISE EXCEPTION 'm19_config_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status='DRAFT' AND NEW.status='ACTIVE' AND NEW.approved_by IS NOT NULL
    AND (NEW.approved_by<>OLD.created_by OR (TG_TABLE_NAME IN('m19_tariff_prices','m19_charge_codes','m19_tender_types','m19_service_tariffs') AND COALESCE((to_jsonb(NEW)->>'single_person_allowed')::boolean,false))) THEN RETURN NEW; END IF;
 -- Refused: never approved, never in force.
 IF OLD.status='DRAFT' AND NEW.status='RETIRED' AND NEW.retired_at IS NOT NULL AND NEW.approved_by IS NULL AND NEW.approved_at IS NULL THEN RETURN NEW; END IF;
 IF OLD.status='ACTIVE' AND NEW.status='RETIRED' AND NEW.retired_at IS NOT NULL
    AND NEW.approved_by IS NOT DISTINCT FROM OLD.approved_by THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'm19_config_invalid_transition' USING ERRCODE='integrity_constraint_violation';
END $f$;

-- The guard of V124 with the stamp.
CREATE OR REPLACE FUNCTION medicuria_operations.m19_print_template_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
DECLARE strip text[]:=ARRAY['status','approved_by','approved_at','retired_at'];
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm19_print_template_no_delete' USING ERRCODE='integrity_constraint_violation'; END IF;
 -- Only an approval writes the stamp of the hospital's rule (m19_setup_person_rule).
 IF OLD.status='DRAFT' AND NEW.status='ACTIVE' THEN strip:=strip||'single_person_allowed'::text; END IF;
 IF (to_jsonb(NEW)-strip) IS DISTINCT FROM (to_jsonb(OLD)-strip) THEN
  RAISE EXCEPTION 'm19_print_template_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status='DRAFT' AND NEW.status='ACTIVE' AND NEW.approved_by IS NOT NULL AND (NEW.approved_by<>OLD.created_by OR NEW.single_person_allowed) THEN RETURN NEW; END IF;
 IF OLD.status='ACTIVE' AND NEW.status='RETIRED' AND NEW.retired_at IS NOT NULL
    AND NEW.approved_by IS NOT DISTINCT FROM OLD.approved_by THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'm19_print_template_invalid_transition' USING ERRCODE='integrity_constraint_violation';
END $f$;

-- Runs before the guards (triggers of one kind run in the order of their names).
CREATE FUNCTION medicuria_operations.m19_setup_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=false; RETURN NEW; END IF;
 NEW.single_person_allowed:=OLD.single_person_allowed;
 IF OLD.status='DRAFT' AND NEW.status='ACTIVE' THEN
  NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M19','billing_setup_needs_second_person',1)=0;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m19_setup_person_rule() FROM PUBLIC;
CREATE TRIGGER a_m19_charge_code_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.m19_charge_codes
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_setup_person_rule();
CREATE TRIGGER a_m19_tender_type_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.m19_tender_types
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_setup_person_rule();
CREATE TRIGGER a_m19_service_tariff_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.m19_service_tariffs
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_setup_person_rule();
CREATE TRIGGER a_m19_print_template_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.m19_print_templates
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_setup_person_rule();

ALTER TABLE medicuria_operations.m19_charge_codes DROP CONSTRAINT m19_cc_mc;
ALTER TABLE medicuria_operations.m19_charge_codes ADD CONSTRAINT m19_cc_mc CHECK(approved_by IS NULL OR approved_by<>created_by OR single_person_allowed);
ALTER TABLE medicuria_operations.m19_tender_types DROP CONSTRAINT m19_tt_mc;
ALTER TABLE medicuria_operations.m19_tender_types ADD CONSTRAINT m19_tt_mc CHECK(approved_by IS NULL OR approved_by<>created_by OR single_person_allowed);
ALTER TABLE medicuria_operations.m19_service_tariffs DROP CONSTRAINT m19_st_mc;
ALTER TABLE medicuria_operations.m19_service_tariffs ADD CONSTRAINT m19_st_mc CHECK(approved_by IS NULL OR approved_by<>created_by OR single_person_allowed);
ALTER TABLE medicuria_operations.m19_print_templates DROP CONSTRAINT m19_pt_mc;
ALTER TABLE medicuria_operations.m19_print_templates ADD CONSTRAINT m19_pt_mc CHECK(approved_by IS NULL OR approved_by<>created_by OR single_person_allowed);
COMMIT;
