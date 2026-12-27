-- MEDICURIA V1674 (M37, additive): two steps of the messages need a second person only where the hospital wants it. Both settings are kept in M29 and ship 1, as before:
--  * message_routes_need_second_person: who receives the messages for a role (V202, V1066).
--  * message_texts_need_second_person: the text of a message is put in use by another person than its author (V1670).
--  * The rule in force is stamped on the row at the decision, always from the setting and never from what the writer sent; the check reads the stamp.
--  * A decision by the same person writes a line of its own in the audit record. Switching either rule off takes a reason and a second person (V1666).
-- Stored rows are not changed. The earlier service keeps working: it refuses the same person in every case. Needs V1066, V1326 and V1670. Undo: U1674.
BEGIN;
SET LOCAL lock_timeout='10s';
ALTER TABLE medicuria_operations.notification_role_routes ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.notification_role_routes.single_person_allowed IS 'M29 message_routes_need_second_person was 0 when this was decided';
ALTER TABLE medicuria_operations.notification_templates ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.notification_templates.single_person_allowed IS 'M29 message_texts_need_second_person was 0 when this version was put in use';

-- Runs before the guard of the table (triggers of one kind run in the order of their names).
CREATE FUNCTION medicuria_operations.m37_route_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=false; RETURN NEW; END IF;
 NEW.single_person_allowed:=OLD.single_person_allowed;
 IF NEW.approved_by IS DISTINCT FROM OLD.approved_by THEN
  NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M29','message_routes_need_second_person',1)=0;
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER a_notification_role_routes_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.notification_role_routes
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m37_route_person_rule();
-- The check of V202 has no name of its own: it is found by what it says.
DO $c$
DECLARE c text;
BEGIN
 SELECT conname INTO STRICT c FROM pg_constraint WHERE conrelid='medicuria_operations.notification_role_routes'::regclass AND contype='c'
  AND pg_get_constraintdef(oid) ~ 'approved_by <> proposed_by';
 EXECUTE format('ALTER TABLE medicuria_operations.notification_role_routes DROP CONSTRAINT %I',c);
END $c$;
ALTER TABLE medicuria_operations.notification_role_routes ADD CONSTRAINT m37_route_other_person CHECK(approved_by IS NULL OR approved_by<>proposed_by OR single_person_allowed);

-- The function of V1670 with the stamp.
CREATE OR REPLACE FUNCTION medicuria_operations.notification_template_other_person() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.created_by IS DISTINCT FROM (CASE WHEN TG_OP='UPDATE' THEN OLD.created_by ELSE NEW.created_by END) THEN
  RAISE EXCEPTION 'the author of a message text is never changed' USING ERRCODE='23514'; END IF;
 IF TG_OP='INSERT' THEN
  NEW.single_person_allowed:=false;
  IF NEW.active AND NEW.template_ref<>'staff-message' AND current_user='medicuria_operations_runtime' THEN
   RAISE EXCEPTION 'maker_checker_required' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 NEW.single_person_allowed:=OLD.single_person_allowed;
 IF NEW.active AND NOT OLD.active THEN
  NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M29','message_texts_need_second_person',1)=0;
  IF NEW.activated_by IS NULL OR (NEW.activated_by=NEW.created_by AND NOT NEW.single_person_allowed) THEN
   RAISE EXCEPTION 'maker_checker_required' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $f$;

-- The audit list keeps every value it has and gains one (as V1066 did).
DO $k$
DECLARE def text; vals text[];
BEGIN
 SELECT pg_get_constraintdef(oid) INTO STRICT def FROM pg_constraint
  WHERE conrelid='medicuria_operations.notification_settings_audit'::regclass AND conname='notification_settings_audit_event_check';
 SELECT array_agg(DISTINCT v ORDER BY v) INTO vals FROM (
  SELECT r.m[1] AS v FROM regexp_matches(def,'''([A-Z0-9_]+)''','g') AS r(m)
  UNION SELECT unnest(string_to_array(substring(def from '\{([A-Z0-9_,]*)\}'),','))
  UNION SELECT 'M37_DECIDED_WITHOUT_SECOND_PERSON') s WHERE v IS NOT NULL AND v<>'';
 IF NOT ('M37_SETTINGS_CHANGED'=ANY(vals) AND 'M37_ROLE_ROUTE_ACTIVATED'=ANY(vals) AND 'M37_TOLD_ANOTHER_WAY'=ANY(vals)) THEN RAISE EXCEPTION 'm37_audit_events_lost'; END IF;
 ALTER TABLE medicuria_operations.notification_settings_audit DROP CONSTRAINT notification_settings_audit_event_check;
 EXECUTE format('ALTER TABLE medicuria_operations.notification_settings_audit ADD CONSTRAINT notification_settings_audit_event_check CHECK(event::text = ANY(%L::text[]))',vals);
END $k$;
-- One person did both steps: a line of its own, in the transaction of the decision. The text of a message is not copied into it.
CREATE FUNCTION medicuria_operations.m37_one_person_audited() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE
 v jsonb:=to_jsonb(NEW);
 who uuid:=(v->>TG_ARGV[0])::uuid;
 kept jsonb:=jsonb_strip_nulls(jsonb_build_object('roleKey',v->>'role_key','templateRef',v->>'template_ref','locale',v->>'locale','version',NEW.version,'status',v->>'status'));
BEGIN
 INSERT INTO medicuria_operations.notification_settings_audit(audit_id,cell_id,facility_id,event,revision,settings,content_digest,actor_id)
 VALUES(gen_random_uuid(),NEW.cell_id,NEW.facility_id,'M37_DECIDED_WITHOUT_SECOND_PERSON',NEW.version,kept,encode(sha256(convert_to(kept::text,'UTF8')),'hex'),who);
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m37_route_person_rule(),medicuria_operations.m37_one_person_audited() FROM PUBLIC;
CREATE TRIGGER m37_route_one_person_audited AFTER UPDATE ON medicuria_operations.notification_role_routes
 FOR EACH ROW WHEN (OLD.approved_by IS NULL AND NEW.approved_by=NEW.proposed_by) EXECUTE FUNCTION medicuria_operations.m37_one_person_audited('approved_by');
CREATE TRIGGER m37_template_one_person_audited AFTER UPDATE ON medicuria_operations.notification_templates
 FOR EACH ROW WHEN (NEW.active AND NOT OLD.active AND NEW.activated_by=NEW.created_by) EXECUTE FUNCTION medicuria_operations.m37_one_person_audited('activated_by');
COMMIT;
