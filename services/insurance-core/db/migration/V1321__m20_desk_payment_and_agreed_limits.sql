-- MEDICURIA M20 V1321 (additive). Two things.
-- 1. A payment that the insurance desk records on a claim of the register is posted to billing, by the same route as the Claims page, and the posting is
--    kept here: one row for each answer that paid, only ever added. Answers recorded before have no row: they were never posted.
-- 2. Setting claim_over_agreement: what happens when a claim asks for more than the insurer agreed to (amount or quantity of the authorisation).
--    WARN (shipped): the claim may go on and the person is told. REFUSE: the check of the claim fails. OFF: not compared, as before.
-- Apply before the insurance service of the same release; the earlier service keeps working.
BEGIN;
SET LOCAL lock_timeout='10s';
CREATE TABLE medicuria_insurance.register_settlements(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 case_id uuid NOT NULL,case_version bigint NOT NULL,claim_case uuid NOT NULL,
 amount_minor bigint NOT NULL CHECK(amount_minor>0),currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
 payment_ref varchar(160) NOT NULL CHECK(length(btrim(payment_ref))>=1),
 ledger_posting_ref varchar(160) NOT NULL CHECK(length(btrim(ledger_posting_ref))>=1),
 settled_by uuid NOT NULL,settled_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),
 UNIQUE(cell_id,facility_id,case_id,case_version),
 FOREIGN KEY(cell_id,facility_id,case_id) REFERENCES medicuria_insurance.register_cases(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,claim_case) REFERENCES medicuria_insurance.register_cases(cell_id,facility_id,id)
);
CREATE INDEX fkx_register_settlements_claim ON medicuria_insurance.register_settlements(cell_id,facility_id,claim_case);
CREATE TRIGGER m20_register_settlements_immutable BEFORE UPDATE OR DELETE ON medicuria_insurance.register_settlements
 FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.register_case_no_delete();
-- The payments of one claim never pass what the claim asked for, whoever writes them. The claim is locked, so two at once take turns.
CREATE FUNCTION medicuria_insurance.register_settlement_within_claim() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE c record;paid numeric;
BEGIN
 SELECT amount_minor,currency INTO c FROM medicuria_insurance.register_cases
  WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND id=NEW.claim_case AND screen='claims' FOR UPDATE;
 SELECT COALESCE(sum(amount_minor),0) INTO paid FROM medicuria_insurance.register_settlements
  WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND claim_case=NEW.claim_case;
 IF c.amount_minor IS NULL OR c.currency<>NEW.currency OR paid+NEW.amount_minor>c.amount_minor THEN
  RAISE EXCEPTION 'm20_register_settlement_over_claim' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m20_register_settlement_within_claim BEFORE INSERT ON medicuria_insurance.register_settlements
 FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.register_settlement_within_claim();
ALTER TABLE medicuria_insurance.register_settlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_insurance.register_settlements FORCE ROW LEVEL SECURITY;
CREATE POLICY scope ON medicuria_insurance.register_settlements TO medicuria_insurance_runtime USING
 (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true))
 WITH CHECK(cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true));
GRANT SELECT,INSERT ON medicuria_insurance.register_settlements TO medicuria_insurance_runtime;

ALTER TABLE medicuria_insurance.register_setting_changes DROP CONSTRAINT register_setting_changes_setting_key_check;
ALTER TABLE medicuria_insurance.register_setting_changes DROP CONSTRAINT register_setting_changes_value_shape;
ALTER TABLE medicuria_insurance.register_setting_changes
 ADD CONSTRAINT register_setting_changes_setting_key_check CHECK(setting_key IN('register_single_person_allowed','payer_chase_days','insurer_answer_recorder','claim_second_person_required','insurer_setup_second_person','insurer_agreement_second_person','claim_check_second_person','claim_payment_answer_second_person','claim_write_off_second_person','reception_records_cover','claim_over_agreement')),
 ADD CONSTRAINT register_setting_changes_value_shape CHECK(
  (setting_key IN('register_single_person_allowed','claim_second_person_required','insurer_setup_second_person','insurer_agreement_second_person','claim_check_second_person','claim_payment_answer_second_person','claim_write_off_second_person','reception_records_cover') AND value IS NOT NULL AND int_value IS NULL AND text_value IS NULL) OR
  (setting_key='payer_chase_days' AND value IS NULL AND int_value IS NOT NULL AND int_value BETWEEN 1 AND 365 AND text_value IS NULL) OR
  (setting_key='insurer_answer_recorder' AND value IS NULL AND int_value IS NULL AND text_value IS NOT NULL
   AND text_value IN('FINANCE_MANAGER','INSURANCE_OFFICER','EITHER')) OR
  (setting_key='claim_over_agreement' AND value IS NULL AND int_value IS NULL AND text_value IS NOT NULL
   AND text_value IN('WARN','REFUSE','OFF')));
-- The choice in force: the newest approved decision; none means WARN. Read under the caller's own row-level security.
CREATE FUNCTION medicuria_insurance.claim_over_agreement(cell uuid,facility uuid) RETURNS text LANGUAGE sql STABLE AS $f$
 SELECT COALESCE((SELECT c.text_value::text FROM medicuria_insurance.register_setting_changes c WHERE c.cell_id=cell AND c.facility_id=facility
  AND c.setting_key='claim_over_agreement' AND c.status='APPROVED' ORDER BY c.decided_at DESC LIMIT 1),'WARN')
$f$;
ALTER TABLE medicuria_insurance.claim_validations ADD COLUMN over_agreement boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_insurance.claim_validations.over_agreement IS 'True when the claim asked for more than the insurer agreed to, in amount or quantity (V1321)';
CREATE FUNCTION medicuria_insurance.claim_over_agreement_refused() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.over_agreement AND NEW.outcome='PASS' AND medicuria_insurance.claim_over_agreement(NEW.cell_id,NEW.facility_id)='REFUSE' THEN
  RAISE EXCEPTION 'm20_claim_over_agreement' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m20_claim_over_agreement_refused BEFORE INSERT ON medicuria_insurance.claim_validations
 FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.claim_over_agreement_refused();
DO $fence$
BEGIN
 IF to_regprocedure('medicuria_insurance_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_insurance_fence.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
