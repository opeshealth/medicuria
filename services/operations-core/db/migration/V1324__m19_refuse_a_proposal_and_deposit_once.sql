-- M19 V1324: "Refuse" works on a proposed setup entry, and a deposit is recorded once per intention of the cashier.
-- 1. A proposed price, fee or setup entry can be refused: DRAFT -> RETIRED, with approved_by empty (it was never in force). Until now only
--    DRAFT -> ACTIVE and ACTIVE -> RETIRED were allowed, so a wrong proposal stayed for ever. A refused entry whose key is a name (currency,
--    account, posting role, tax, charge code, way to pay) may be proposed again under the same name; an entry that was once approved never can.
--    A second person still approves: approved_by <> created_by stays in the constraints and in the guard.
-- 2. m19_folio_deposits.business_key: the cashier's key of one deposit or direct payment, kept by the browser until the answer arrives. The unique
--    index means that the same money is never recorded twice after a lost answer or a page reload. Rows already recorded have no key and stay as they are.
-- Rollback: restore m19_config_guard and the shape constraints of V120, V170 and V440; drop the index and the column.
BEGIN;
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
 IF (to_jsonb(NEW)-strip) IS DISTINCT FROM (to_jsonb(OLD)-strip) THEN
  RAISE EXCEPTION 'm19_config_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status='DRAFT' AND NEW.status='ACTIVE' AND NEW.approved_by IS NOT NULL AND NEW.approved_by<>OLD.created_by THEN RETURN NEW; END IF;
 -- Refused: never approved, never in force.
 IF OLD.status='DRAFT' AND NEW.status='RETIRED' AND NEW.retired_at IS NOT NULL AND NEW.approved_by IS NULL AND NEW.approved_at IS NULL THEN RETURN NEW; END IF;
 IF OLD.status='ACTIVE' AND NEW.status='RETIRED' AND NEW.retired_at IS NOT NULL
    AND NEW.approved_by IS NOT DISTINCT FROM OLD.approved_by THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'm19_config_invalid_transition' USING ERRCODE='integrity_constraint_violation';
END $f$;

-- The shape of a row, for the nine lists that billing setup proposes and approves. Every row already stored satisfies the wider rule.
DO $c$
DECLARE r text[];
BEGIN
 FOREACH r SLICE 1 IN ARRAY ARRAY[['m19_currencies','m19_currency_shape'],['m19_ledger_accounts','m19_acct_shape'],['m19_system_accounts','m19_sys_shape'],
   ['m19_tax_rates','m19_tax_shape'],['m19_charge_codes','m19_cc_shape'],['m19_tariff_prices','m19_tp_shape'],['m19_tender_types','m19_tt_shape'],
   ['m19_clearance_policies','m19_clp_shape'],['m19_service_tariffs','m19_st_shape']] LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I DROP CONSTRAINT %I, ADD CONSTRAINT %I CHECK('
   '(status<>''DRAFT'' OR approved_by IS NULL) AND (status<>''ACTIVE'' OR approved_by IS NOT NULL) AND (status=''RETIRED'')=(retired_at IS NOT NULL))',r[1],r[2],r[2]);
 END LOOP;
END $c$;

ALTER TABLE medicuria_operations.m19_folio_deposits ADD COLUMN business_key varchar(120)
 CONSTRAINT m19_deposit_business_key_text CHECK(business_key IS NULL OR length(btrim(business_key))>0);
CREATE UNIQUE INDEX m19_deposits_business_key ON medicuria_operations.m19_folio_deposits(cell_id,facility_id,business_key) WHERE business_key IS NOT NULL;
COMMIT;
