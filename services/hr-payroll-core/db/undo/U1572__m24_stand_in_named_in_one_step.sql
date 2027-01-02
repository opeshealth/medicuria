-- M24 U1572 - takes V1572 back. Run by a person, never by the migrator, together with the return to the earlier HR service. Nothing is lost: a person who
-- was named in the one step no longer decides here or is told of what waits (stop the service of V1572 first: it writes the column that goes), and the rows of V1571 count as before.
BEGIN;
SET LOCAL lock_timeout='15s';
CREATE OR REPLACE FUNCTION medicuria_hr.stands_in_for_director(p_decision text) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $f$
 SELECT EXISTS(SELECT 1 FROM medicuria_hr.director_stand_ins d WHERE d.user_ref=medicuria_hr.session_actor() AND d.ended_at IS NULL
  AND clock_timestamp()>=d.begins_at AND clock_timestamp()<d.ends_at AND p_decision=ANY(d.decisions)
  AND d.cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND d.facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
$f$;
ALTER TABLE medicuria_hr.decision_notices DROP COLUMN IF EXISTS decision;
COMMIT;
