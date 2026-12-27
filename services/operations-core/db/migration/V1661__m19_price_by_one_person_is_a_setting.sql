-- MEDICURIA V1661 (M19, additive): whether a new price needs a second person is the hospital's choice.
--  * Until now the person who proposed a price could never approve it (V120). Setting M19 price_needs_second_person (ships 1, as before). 0: the person who
--    proposed it may also approve it, when they hold the right to approve prices.
--  * Prices only. The rest of the billing setup (accounts, taxes, charge codes, tenders, payment rules) always needs another person.
--  * The rule in force is stamped on the price at its approval, always from the setting and never from what the writer sent; the guard and the check read it.
-- The earlier service keeps working: it refuses the same person in every case. Stored prices are not changed. Needs V1326 (hospital_setting). Undo: U1661.
BEGIN;
ALTER TABLE medicuria_operations.m19_tariff_prices ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.m19_tariff_prices.single_person_allowed IS 'M19 price_needs_second_person was 0 when the price was approved';

-- The guard of V1411, shared by every billing list; the two lines about the stamp concern a column that only prices have.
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
 -- Only a price carries the stamp of the hospital's rule, and only its approval writes it (m19_price_person_rule).
 IF OLD.status='DRAFT' AND NEW.status='ACTIVE' THEN strip:=strip||'single_person_allowed'::text; END IF;
 -- A price in force is ended by its successor: only its end changes, and only to an earlier moment.
 IF OLD.status='ACTIVE' AND NEW.status='ACTIVE' AND (to_jsonb(NEW)-'effective_until')=(to_jsonb(OLD)-'effective_until') AND (to_jsonb(NEW)->>'effective_until') IS NOT NULL
    AND ((to_jsonb(OLD)->>'effective_until') IS NULL OR (to_jsonb(NEW)->>'effective_until')::timestamptz<(to_jsonb(OLD)->>'effective_until')::timestamptz) THEN RETURN NEW; END IF;
 IF (to_jsonb(NEW)-strip) IS DISTINCT FROM (to_jsonb(OLD)-strip) THEN
  RAISE EXCEPTION 'm19_config_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status='DRAFT' AND NEW.status='ACTIVE' AND NEW.approved_by IS NOT NULL
    AND (NEW.approved_by<>OLD.created_by OR (TG_TABLE_NAME='m19_tariff_prices' AND COALESCE((to_jsonb(NEW)->>'single_person_allowed')::boolean,false))) THEN RETURN NEW; END IF;
 -- Refused: never approved, never in force.
 IF OLD.status='DRAFT' AND NEW.status='RETIRED' AND NEW.retired_at IS NOT NULL AND NEW.approved_by IS NULL AND NEW.approved_at IS NULL THEN RETURN NEW; END IF;
 IF OLD.status='ACTIVE' AND NEW.status='RETIRED' AND NEW.retired_at IS NOT NULL
    AND NEW.approved_by IS NOT DISTINCT FROM OLD.approved_by THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'm19_config_invalid_transition' USING ERRCODE='integrity_constraint_violation';
END $f$;

-- Runs before m19_tariff_prices_guard (triggers of one kind run in the order of their names).
CREATE FUNCTION medicuria_operations.m19_price_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=false; RETURN NEW; END IF;
 NEW.single_person_allowed:=OLD.single_person_allowed;
 IF OLD.status='DRAFT' AND NEW.status='ACTIVE' THEN
  NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M19','price_needs_second_person',1)=0;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m19_price_person_rule() FROM PUBLIC;
CREATE TRIGGER a_m19_price_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.m19_tariff_prices
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_price_person_rule();

ALTER TABLE medicuria_operations.m19_tariff_prices DROP CONSTRAINT m19_tp_mc;
ALTER TABLE medicuria_operations.m19_tariff_prices ADD CONSTRAINT m19_tp_mc CHECK(approved_by IS NULL OR approved_by<>created_by OR single_person_allowed);
COMMIT;
