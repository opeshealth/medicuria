-- MEDICURIA V1532 (M24, additive): V1531's protect_staff_detail() still read NEW.version directly, which PL/pgSQL resolves for
-- staff_detail_edits too (it has staff_version, not version), so every detail-edit history row failed with 'record "new" has no field "version"'.
-- The version checks now run only for staff_identity and read version through to_jsonb. Every rule stays as V536 wrote it.
CREATE OR REPLACE FUNCTION medicuria_hr.protect_staff_detail() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE actor uuid; editor uuid; sid uuid;
BEGIN
 IF TG_TABLE_NAME='staff_detail_edits' AND TG_OP<>'INSERT' THEN
  RAISE EXCEPTION 'm24_immutable_record: detail edits are only ever added to' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm24_immutable_record: identity details are never deleted' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF current_user = 'medicuria_hr_runtime' THEN
  actor := medicuria_hr.session_actor();
  IF actor IS NULL THEN RAISE EXCEPTION 'm24_maker_checker: no authenticated actor in the session' USING ERRCODE='insufficient_privilege'; END IF;
  IF TG_TABLE_NAME='staff_detail_edits' THEN editor := (to_jsonb(NEW)->>'edited_by')::uuid;
  ELSE editor := (to_jsonb(NEW)->>'updated_by')::uuid; END IF;
  IF editor IS DISTINCT FROM actor THEN RAISE EXCEPTION 'm24_maker_checker: the editor must be the authenticated actor' USING ERRCODE='insufficient_privilege'; END IF;
  sid := NEW.staff_id;
  IF EXISTS(SELECT 1 FROM medicuria_hr.staff WHERE id=sid AND user_ref=actor) THEN
   RAISE EXCEPTION 'm24_maker_checker: nobody edits their own staff record' USING ERRCODE='insufficient_privilege'; END IF;
 END IF;
 IF TG_TABLE_NAME='staff_identity' THEN
  IF TG_OP='UPDATE' AND (to_jsonb(NEW)->>'version')::bigint IS DISTINCT FROM (to_jsonb(OLD)->>'version')::bigint+1 THEN
   RAISE EXCEPTION 'm24_stale_version' USING ERRCODE='integrity_constraint_violation'; END IF;
  IF TG_OP='INSERT' AND (to_jsonb(NEW)->>'version')::bigint IS DISTINCT FROM 1 THEN
   RAISE EXCEPTION 'm24_invalid_transition: identity details start at version 1' USING ERRCODE='integrity_constraint_violation'; END IF;
 END IF;
 RETURN NEW;
END $t$;
