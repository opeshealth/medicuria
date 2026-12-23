-- MEDICURIA M33 additive: the names for the lines of the activity log (contracts/openapi/medicuria-staff-signin-v1.yaml, readStaffNames).
-- Apply after staff_account_approval_v1.sql, as the same owner. Safe to apply again. Changes no table.
--
-- The caller names the people; there is no way to ask for everybody. One row per asked person: the name of the staff account, else of the account
-- made at installation, else NULL (then only the staff ID of the sign-in is shown). A person of another facility only is left out.
-- Nothing else about the person leaves: no contact, no job, no state of the account.
BEGIN;
DO $g$ BEGIN
 IF to_regclass('medicuria_identity.staff_request_people') IS NULL THEN RAISE EXCEPTION 'apply staff_account_approval_v1.sql first'; END IF;
END $g$;
CREATE OR REPLACE FUNCTION medicuria_identity.staff_line_names(p_cell uuid,p_fac uuid,p_people uuid[]) RETURNS TABLE(user_ref uuid,person_name text,staff_id text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity,pg_temp AS $$
#variable_conflict use_column
BEGIN
 PERFORM medicuria_identity.m33s_scope(p_cell,p_fac);
 IF p_cell IS NULL OR p_fac IS NULL OR p_people IS NULL OR cardinality(p_people) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'INVALID_REQUEST' USING ERRCODE='22023'; END IF;
 RETURN QUERY
 SELECT a.who,COALESCE(o.given_name||' '||o.family_name,q.display_name)::text,o.staff_id::text
  FROM (SELECT DISTINCT x AS who FROM unnest(p_people) x WHERE x IS NOT NULL) a
  LEFT JOIN medicuria_identity.staff_account_people o ON o.cell_id=p_cell AND o.facility_id=p_fac AND o.subject_id=a.who
  LEFT JOIN medicuria_identity.staff_request_people q ON q.cell_id=p_cell AND q.facility_id=p_fac AND q.person_id=a.who
  WHERE o.subject_id IS NOT NULL OR q.person_id IS NOT NULL
   OR NOT (EXISTS(SELECT 1 FROM medicuria_identity.staff_account_people e WHERE e.cell_id=p_cell AND e.subject_id=a.who)
    OR EXISTS(SELECT 1 FROM medicuria_identity.staff_request_people e WHERE e.cell_id=p_cell AND e.person_id=a.who));
END $$;
REVOKE ALL ON FUNCTION medicuria_identity.staff_line_names(uuid,uuid,uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_identity.staff_line_names(uuid,uuid,uuid[]) TO medicuria_identity_m33_screens_runtime;
COMMIT;
