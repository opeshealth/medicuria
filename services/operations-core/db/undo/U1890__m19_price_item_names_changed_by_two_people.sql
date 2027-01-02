-- Undo of V1890. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- It stops when an item change was approved: the charge code then carries words the earlier guard would never have let in, and the table is the
-- only record of who decided them. A hospital that approved such a change keeps V1890; the earlier service runs with it in place.
-- The migrator's list (medicuria_migrator.applied) still names V1890 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='10s';
-- Row-level security would hide the rows from the check: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
LOCK TABLE medicuria_operations.m19_charge_codes, medicuria_operations.m19_charge_code_changes IN ACCESS EXCLUSIVE MODE;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.m19_charge_code_changes WHERE status='APPROVED') THEN RAISE EXCEPTION 'item changes were approved: keep V1890'; END IF;
END $u$;
-- The guard of V1665 again.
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

DROP TABLE medicuria_operations.m19_charge_code_changes;
DROP FUNCTION medicuria_operations.m19_charge_code_change_guard();
DROP FUNCTION medicuria_operations.m19_charge_code_change_person_rule();
COMMIT;
