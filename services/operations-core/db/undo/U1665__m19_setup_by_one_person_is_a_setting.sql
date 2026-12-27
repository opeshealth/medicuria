-- MEDICURIA U1665 (operations-core) - takes V1665 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- It stops when one person proposed and approved an entry of the billing setup: the earlier checks refuse every later change of it, so it could not even
-- be ended. Afterwards these lists always need another person again. Lost: the stamps; the audit records stay. Run it before U1661.
-- The migrator's list (medicuria_migrator.applied) still names V1665 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_operations.m19_charge_codes,medicuria_operations.m19_tender_types,medicuria_operations.m19_service_tariffs,medicuria_operations.m19_print_templates IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the check: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.m19_charge_codes WHERE approved_by=created_by)
  OR EXISTS(SELECT 1 FROM medicuria_operations.m19_tender_types WHERE approved_by=created_by)
  OR EXISTS(SELECT 1 FROM medicuria_operations.m19_service_tariffs WHERE approved_by=created_by)
  OR EXISTS(SELECT 1 FROM medicuria_operations.m19_print_templates WHERE approved_by=created_by)
  THEN RAISE EXCEPTION 'one person decided an entry of the billing setup: keep V1665'; END IF;
END $u$;
DROP TRIGGER a_m19_charge_code_person_rule ON medicuria_operations.m19_charge_codes;
DROP TRIGGER a_m19_tender_type_person_rule ON medicuria_operations.m19_tender_types;
DROP TRIGGER a_m19_service_tariff_person_rule ON medicuria_operations.m19_service_tariffs;
DROP TRIGGER a_m19_print_template_person_rule ON medicuria_operations.m19_print_templates;
DROP FUNCTION medicuria_operations.m19_setup_person_rule();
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
CREATE OR REPLACE FUNCTION medicuria_operations.m19_print_template_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
DECLARE strip text[]:=ARRAY['status','approved_by','approved_at','retired_at'];
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm19_print_template_no_delete' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF (to_jsonb(NEW)-strip) IS DISTINCT FROM (to_jsonb(OLD)-strip) THEN
  RAISE EXCEPTION 'm19_print_template_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status='DRAFT' AND NEW.status='ACTIVE' AND NEW.approved_by IS NOT NULL AND NEW.approved_by<>OLD.created_by THEN RETURN NEW; END IF;
 IF OLD.status='ACTIVE' AND NEW.status='RETIRED' AND NEW.retired_at IS NOT NULL
    AND NEW.approved_by IS NOT DISTINCT FROM OLD.approved_by THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'm19_print_template_invalid_transition' USING ERRCODE='integrity_constraint_violation';
END $f$;
ALTER TABLE medicuria_operations.m19_charge_codes DROP CONSTRAINT m19_cc_mc;
ALTER TABLE medicuria_operations.m19_charge_codes ADD CONSTRAINT m19_cc_mc CHECK(approved_by IS NULL OR approved_by<>created_by),DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_operations.m19_tender_types DROP CONSTRAINT m19_tt_mc;
ALTER TABLE medicuria_operations.m19_tender_types ADD CONSTRAINT m19_tt_mc CHECK(approved_by IS NULL OR approved_by<>created_by),DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_operations.m19_service_tariffs DROP CONSTRAINT m19_st_mc;
ALTER TABLE medicuria_operations.m19_service_tariffs ADD CONSTRAINT m19_st_mc CHECK(approved_by IS NULL OR approved_by<>created_by),DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_operations.m19_print_templates DROP CONSTRAINT m19_pt_mc;
ALTER TABLE medicuria_operations.m19_print_templates ADD CONSTRAINT m19_pt_mc CHECK(approved_by IS NULL OR approved_by<>created_by),DROP COLUMN single_person_allowed;
COMMIT;
