-- MEDICURIA V1071 (M14): split the sterile-set refusal so the message is accurate (drawing 13-theatre.html "Sterility has expired.").
-- m14_cssd_set_not_sterile: the set is not STERILE or was never given a sterile-until date. m14_cssd_set_expired: its date has passed.
-- Same rule as V538 (a reservation or an issue needs a STERILE, in-date set); only the refusal code differs. Java (M14CssdRules,
-- M14CssdService) raises the same two codes.
BEGIN;
CREATE OR REPLACE FUNCTION medicuria_operations.m14_cssd_set_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF (NEW.cell_id,NEW.facility_id,NEW.set_id,NEW.code,NEW.created_by,NEW.created_at) IS DISTINCT FROM (OLD.cell_id,OLD.facility_id,OLD.set_id,OLD.code,OLD.created_by,OLD.created_at)
    OR NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'm14_cssd_set_immutable'; END IF;
 IF NEW.reserved_case_id IS NOT NULL AND NEW.reserved_case_id IS DISTINCT FROM OLD.reserved_case_id THEN
  IF OLD.reserved_case_id IS NOT NULL THEN RAISE EXCEPTION 'm14_cssd_set_already_reserved'; END IF;
  IF OLD.state<>'STERILE' OR OLD.sterile_until IS NULL THEN RAISE EXCEPTION 'm14_cssd_set_not_sterile'; END IF;
  IF OLD.sterile_until<medicuria_operations.m14_cssd_today() THEN RAISE EXCEPTION 'm14_cssd_set_expired'; END IF;
 END IF;
 IF NEW.state='ISSUED' AND OLD.state<>'ISSUED' THEN
  IF OLD.state<>'STERILE' OR OLD.sterile_until IS NULL THEN RAISE EXCEPTION 'm14_cssd_set_not_sterile'; END IF;
  IF OLD.sterile_until<medicuria_operations.m14_cssd_today() THEN RAISE EXCEPTION 'm14_cssd_set_expired'; END IF;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m14_cssd_set_guard() FROM PUBLIC;
COMMIT;
