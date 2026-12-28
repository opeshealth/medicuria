-- MEDICURIA M20 V1302 (additive): a cover check never ends before it starts (launch test of 28 December 2026).
-- The drawn eligibility register keeps its validity as text in fields (f4 valid from, f5 valid to). The service refuses an end before the start
-- (InsuranceRegisterStore.validity); this trigger is the same rule in the database, so nothing reaches the table around the service:
--   a new cover check is refused when both dates are written and are not two dates in order;
--   a cover check becomes "covered" (OK) only with two dates in order.
-- Whether the cover holds on the hospital's day is checked by the service, which knows the hospital's time zone.
-- Rows written before are left as they are: an older check with dates out of order stays readable and can still be recorded "not covered".
-- Apply before the insurance service of the same release; the earlier service keeps working (the database then refuses what it let through).
BEGIN;
SET LOCAL lock_timeout='10s';
CREATE FUNCTION medicuria_insurance.register_cover_dates_in_order() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE first text:=NEW.fields->>'f4';last text:=NEW.fields->>'f5';shape constant text:='^[0-9]{4}-[0-9]{2}-[0-9]{2}$';
BEGIN
 IF NEW.screen<>'eligibility' THEN RETURN NEW;END IF;
 IF TG_OP='UPDATE' AND NOT(NEW.status='OK' AND OLD.status<>'OK') THEN RETURN NEW;END IF;
 IF first IS NULL OR last IS NULL THEN
  IF TG_OP='UPDATE' THEN RAISE EXCEPTION 'm20_cover_dates_not_in_order' USING ERRCODE='23514';END IF;
  RETURN NEW;
 END IF;
 IF first!~shape OR last!~shape OR last<first THEN RAISE EXCEPTION 'm20_cover_dates_not_in_order' USING ERRCODE='23514';END IF;
 -- A date the calendar does not have (2026-02-31) stops here with the database's own date error.
 PERFORM first::date,last::date;
 RETURN NEW;
END $f$;
CREATE TRIGGER m20_register_cover_dates BEFORE INSERT OR UPDATE ON medicuria_insurance.register_cases
 FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.register_cover_dates_in_order();
COMMIT;
