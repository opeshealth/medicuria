-- MEDICURIA V1995 (M27, additive): a body of a police case leaves the mortuary only with the clearance of the police or the court written on its release.
--  * Until now policeClearance was an optional text that nothing read: a body reported to the police could be authorised and handed over without it.
--  * A police case is a body whose intake carries the police notice (POLICE_NOTIFIED), or whose written cause of death says that it is unknown or violent
--    (accident, assault, weapon, suicide, poisoning, drowning, burns ...; English and French). The words are in m27_cause_needs_police, in this one place; the
--    service asks the same function. An intake with no cause written is not a police case by itself: the attendant marks it with the police notice.
--  * Setting M27 police_clearance_before_release (ships 1). 0: the clearance is optional, as before. Switching it off takes two people (V1666 by name).
--  * Checked when a release is asked for, when it is authorised, and when the body is handed over: the police may be told after the authorisation. The release keeps
--    what was written on it, so a clearance that comes later is written on a new release. The rule in force is stamped on the row; the check reads the stamp.
-- Stored rows are not changed; an open release of a police case without a clearance is refused when it is authorised or handed over, and asked for again.
-- The earlier service keeps working: such a release is refused as a conflict. Needs V940, V941, V1326, V1425, V1991. Undo: U1995.
BEGIN;
SET LOCAL lock_timeout='10s';
CREATE FUNCTION medicuria_operations.m27_cause_needs_police(p_cause text) RETURNS boolean LANGUAGE sql IMMUTABLE AS $f$
 SELECT c ~ '^[? .-]*[?][? .-]*$' OR c ~ ('\m(unknown|undetermined|unexplained|not (yet )?determined|inconnue?s?|indeterminee?s?|inexpliquee?s?|non (determinee?|elucidee?)|a determiner'
  ||'|violen[a-z]*|accident[a-z]*|homicid[a-z]*|murder[a-z]*|meurtr[a-z]*|assassin[a-z]*|suicid[a-z]*|assault[a-z]*|agress[a-z]*|gun ?shots?|bullets?|par balles?|armes? (a feu|blanches?)'
  ||'|stab(bed|bing)?|knife|couteau|poison[a-z]*|empoison[a-z]*|intoxication|overdose|surdose|drown(ed|ing)|noyades?|noyee?s?|strang[a-z]*|hang(ed|ing)|pendaison|pendue?'
  ||'|electrocut[a-z]*|burn(s|ed|t)?|brulures?|brulee?s?|trauma(s|tic|tiques?|tism|tismes?)?|polytrauma[a-z]*|blessures?|head injur(y|ies)|(suspicious|suspect) death|(mort|deces) suspecte?)\M')
 FROM (SELECT regexp_replace(translate(lower(coalesce(p_cause,'')),'àâäéèêëîïôöùûüç','aaaeeeeiioouuuc'),
  -- Natural causes that carry one of the words, and causes that say the word is not true.
  '\m(accidents? (vasculaires?|ischemiques?|cardio-?vasculaires?|cardiaques?|hemorragiques?)|cerebro-?vascular accidents?|(unknown primary|primary unknown|primitif inconnu)|(no|without|sans|aucune?|pas de|non|not)( signs? of| signes? de| trace de)? (violen[a-z]*|trauma[a-z]*|accident[a-z]*|suspecte?))\M','','g') AS c) q
$f$;
-- True while the hospital asks for the clearance, the body is a police case and no clearance is written. The words of somebody who has none are not a clearance.
CREATE FUNCTION medicuria_operations.m27_police_clearance_missing(p_cell uuid,p_facility uuid,p_intake uuid,p_clearance text) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT medicuria_operations.hospital_setting(p_cell,p_facility,'M27','police_clearance_before_release',1)=1
  AND EXISTS(SELECT 1 FROM medicuria_operations.mortuary_register_records i WHERE i.cell_id=p_cell AND i.facility_id=p_facility AND i.record_id=p_intake AND i.kind='INTAKE'
   AND (i.police_notified_at IS NOT NULL OR medicuria_operations.m27_cause_needs_police(i.fields->>'causeOfDeath')))
  AND (length(btrim(coalesce(p_clearance,'')))<3
   OR translate(lower(btrim(p_clearance,' .')),'éè','ee') IN('none','not yet','pending','waiting','n/a','non','aucun','aucune','neant','pas encore','en attente','en cours'))
$f$;
REVOKE ALL ON FUNCTION medicuria_operations.m27_cause_needs_police(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_operations.m27_police_clearance_missing(uuid,uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_operations.m27_cause_needs_police(text) TO medicuria_operations_runtime;
GRANT EXECUTE ON FUNCTION medicuria_operations.m27_police_clearance_missing(uuid,uuid,uuid,text) TO medicuria_operations_runtime;

ALTER TABLE medicuria_operations.mortuary_register_records ADD COLUMN police_clearance_missing boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.mortuary_register_records.police_clearance_missing IS 'stamped when a release is asked for or authorised and when a body is handed over: the hospital asks for a clearance this police case does not have';
CREATE FUNCTION medicuria_operations.mortuary_register_police_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE body uuid:=NEW.intake_record_id; clearance text:=NEW.fields->>'policeClearance';
BEGIN
 IF TG_OP='UPDATE' AND NOT (NEW.kind='RELEASE' AND NEW.status='OK' AND OLD.status<>'OK') AND NOT (NEW.kind='HANDOVER' AND NEW.status='DONE' AND OLD.status<>'DONE') THEN
  NEW.police_clearance_missing:=OLD.police_clearance_missing; RETURN NEW; END IF;
 IF NEW.kind NOT IN('RELEASE','HANDOVER') THEN NEW.police_clearance_missing:=false; RETURN NEW; END IF;
 IF NEW.kind='HANDOVER' THEN
  SELECT r.intake_record_id,r.fields->>'policeClearance' INTO body,clearance FROM medicuria_operations.mortuary_register_records r
   WHERE r.cell_id=NEW.cell_id AND r.facility_id=NEW.facility_id AND r.record_id=NEW.release_record_id AND r.kind='RELEASE';
 END IF;
 -- A police notice written at this very moment is waited for.
 PERFORM 1 FROM medicuria_operations.mortuary_register_records i WHERE i.cell_id=NEW.cell_id AND i.facility_id=NEW.facility_id AND i.record_id=body FOR SHARE;
 NEW.police_clearance_missing:=medicuria_operations.m27_police_clearance_missing(NEW.cell_id,NEW.facility_id,body,clearance);
 IF NEW.police_clearance_missing THEN RAISE EXCEPTION 'mortuary_police_clearance_required' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.mortuary_register_police_rule() FROM PUBLIC;
CREATE TRIGGER mortuary_register_police_rule BEFORE INSERT OR UPDATE ON medicuria_operations.mortuary_register_records
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.mortuary_register_police_rule();
ALTER TABLE medicuria_operations.mortuary_register_records ADD CONSTRAINT mortuary_register_police_clearance CHECK(NOT police_clearance_missing);

-- V1991 with this setting among the named ones.
CREATE OR REPLACE FUNCTION medicuria_operations.facility_settings_switch_off_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE safe jsonb:=CASE WHEN NEW.setting_key LIKE '%second\_person' THEN '1'::jsonb WHEN NEW.setting_key LIKE '%\_person\_allowed' THEN '0'::jsonb
  WHEN NEW.setting_key IN('supplier_payment_separate_people','request_receipt_by_other_required','invoice_cancellation_needs_request','supplier_change_confirmation','stores_journal_requires_signed_period','cssd_failed_biological_test_stops_steriliser','police_clearance_before_release') THEN '1'::jsonb
  WHEN NEW.setting_key IN('theatre_exception_before_confirmation','recall_close_releases_stock','cashier_collects_own_posted_charges','consultation_accepts_unverified_transfer','services_accept_unverified_transfer','discharge_accepts_unverified_transfer') THEN '0'::jsonb END;
 every_change boolean:=(NEW.module_id,NEW.setting_key) IN(('M29','staff_app_download'),('M21','two_signatures_above_minor'));
 base bigint:=0;
BEGIN
 IF NULLIF(current_setting('medicuria.cell',true),'') IS NULL OR (NOT every_change AND (safe IS NULL OR NEW.value=safe)) THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' THEN
  IF (every_change AND OLD.value=NEW.value) OR (NOT every_change AND OLD.value<>safe) THEN RETURN NEW; END IF;
  base:=OLD.version;
 END IF;
 IF medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M29','switch_off_needs_second_person',1)<>1 THEN RETURN NEW; END IF;
 -- The table of proposals refuses an approval by the proposer.
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.facility_setting_proposals p WHERE p.cell_id=NEW.cell_id AND p.facility_id=NEW.facility_id
   AND p.module_id=NEW.module_id AND p.setting_key=NEW.setting_key AND p.base_version=base AND p.value=NEW.value AND p.status='APPROVED' AND p.decided_by=NEW.updated_by) THEN
  RAISE EXCEPTION 'switch_off_needs_second_person' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.facility_settings_switch_off_rule() FROM PUBLIC;
COMMIT;
