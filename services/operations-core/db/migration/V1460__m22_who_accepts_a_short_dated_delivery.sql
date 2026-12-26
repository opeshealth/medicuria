-- MEDICURIA V1460 (M21/M22, additive): who accepts a delivery that expires soon is a hospital setting (M22 short_dated_acceptance).
--  OTHER_PERSON_NAMED     another person is named at the receipt (the rule before this migration, and the default)
--  OTHER_PERSON_CONFIRMS  that person releases the goods in their own account; until then the stock is held
--  RECEIVER_ALONE         the receiver accepts alone, with a reason
-- The rule used is stamped on the receipt line. PostgreSQL then checks what the service checks: the stamp is the hospital's rule of that moment, a
-- reason is written, the person named is active staff with the right and is not the receiver, and expired goods are never put in stock.
-- Lines stored before this migration are not changed and keep an empty stamp. The service version before this one runs on: the stamp is filled in here.
-- Needs V524, V1326 (hospital_setting) and V1327 (hospital_today). Undo: services/operations-core/db/undo/U1460.
BEGIN;
ALTER TABLE medicuria_operations.procurement_receipt_lines
 ADD COLUMN short_dated_rule varchar(32),
 ADD CONSTRAINT procurement_receipt_lines_short_dated_rule CHECK(short_dated_rule IS NULL OR (
  short_dated_rule IN('OTHER_PERSON_NAMED','OTHER_PERSON_CONFIRMS','RECEIVER_ALONE')
  AND short_dated_reason IS NOT NULL AND length(btrim(short_dated_reason))>=5
  AND ((short_dated_rule='RECEIVER_ALONE')=(short_dated_approved_by IS NULL))
  AND (short_dated_rule<>'OTHER_PERSON_CONFIRMS' OR quarantined)));

CREATE FUNCTION medicuria_operations.m21_short_dated_receipt_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE today date:=medicuria_operations.hospital_today(); rule text; receiver uuid; rights text[];
BEGIN
 IF NEW.stock_item_id IS NULL OR NEW.quantity_accepted<=0 OR NEW.expiry_date IS NULL THEN
  IF NEW.short_dated_rule IS NOT NULL THEN RAISE EXCEPTION 'short_dated_rule_not_needed' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 IF NEW.expiry_date<=today THEN RAISE EXCEPTION 'lot_expired' USING ERRCODE='23514'; END IF;
 -- The same two limits as the service, with the same installed values (30 and 90 days).
 IF NEW.expiry_date>=today+GREATEST(medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M22','expiry_warning_days',30),
   medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M22','receipt_min_shelf_life_days',90))::integer THEN
  IF NEW.short_dated_rule IS NOT NULL THEN RAISE EXCEPTION 'short_dated_rule_not_needed' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 rule:=COALESCE((SELECT s.value #>> '{}' FROM medicuria_operations.facility_settings s WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id
  AND s.module_id='M22' AND s.setting_key='short_dated_acceptance'),'OTHER_PERSON_NAMED');
 NEW.short_dated_rule:=COALESCE(NEW.short_dated_rule,rule);
 IF NEW.short_dated_rule<>rule THEN RAISE EXCEPTION 'short_dated_rule_mismatch' USING ERRCODE='23514'; END IF;
 IF rule<>'RECEIVER_ALONE' THEN
  SELECT r.received_by INTO receiver FROM medicuria_operations.procurement_receipts r
   WHERE r.cell_id=NEW.cell_id AND r.facility_id=NEW.facility_id AND r.receipt_id=NEW.receipt_id;
  IF receiver IS NULL OR NEW.short_dated_approved_by IS NULL OR NEW.short_dated_approved_by=receiver
  THEN RAISE EXCEPTION 'short_dated_receipt_refused' USING ERRCODE='23514'; END IF;
  rights:=CASE WHEN rule='OTHER_PERSON_CONFIRMS' THEN ARRAY['m22:adjust'] ELSE ARRAY['m21:receive','m22:receive','m22:adjust'] END;
  IF NOT EXISTS(SELECT 1 FROM medicuria_operations.workforce_grants g WHERE g.cell_id=NEW.cell_id AND g.facility_id=NEW.facility_id
    AND g.actor_id=NEW.short_dated_approved_by AND g.active AND g.valid_until>clock_timestamp() AND g.permissions && rights)
  THEN RAISE EXCEPTION 'short_dated_person_not_allowed' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m21_short_dated_receipt_guard() FROM PUBLIC;
CREATE TRIGGER m21_short_dated_receipt BEFORE INSERT ON medicuria_operations.procurement_receipt_lines
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m21_short_dated_receipt_guard();

-- Goods that wait for a confirmation are released by the person named on the receipt line, nobody else. Rejecting them stays open to every inspector.
CREATE FUNCTION medicuria_operations.m22_short_dated_release_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.state='RELEASED' AND OLD.state IS DISTINCT FROM NEW.state AND EXISTS(SELECT 1 FROM medicuria_operations.procurement_receipt_lines l
   WHERE l.cell_id=NEW.cell_id AND l.facility_id=NEW.facility_id AND l.receipt_id=NEW.receipt_id AND l.line_no=NEW.line_no
    AND l.short_dated_rule='OTHER_PERSON_CONFIRMS' AND l.short_dated_approved_by IS DISTINCT FROM NEW.released_by)
 THEN RAISE EXCEPTION 'short_dated_confirmation_needed' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m22_short_dated_release_guard() FROM PUBLIC;
CREATE TRIGGER m22_short_dated_release BEFORE UPDATE ON medicuria_operations.stock_intake_holds
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m22_short_dated_release_guard();
COMMIT;
