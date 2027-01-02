-- M24 V1572 (additive): who stands in for the director is named once for every service (owner, 28 December 2026).
--  * The sign-in gives the person a mark for the picked decisions (m24:stand_in_staff_changes, m24:stand_in_leave) for exactly the named days
--    (services/identity/db/director_stand_in_v1.sql). The service writes it in medicuria.hr_stand_in, transaction-local like hr_leader_jobs.
--  * stands_in_for_director answers yes for that mark as well as for a running row of director_stand_ins (V1571). The stamp decided_as, the
--    triggers and every rule about one's own request, file or leave stay as they are.
--  * director_stand_ins gets no new rows from the service; what it holds keeps working until its last day.
--  * decision_notices.decision says which of the director's decisions a notice is about. The notification service tells whoever stands in for that
--    decision together with the director; a notice without it goes to the director alone.
-- An earlier service does not set the value: then only the rows of V1571 count, as before. Undo: U1572.
BEGIN;
SET LOCAL lock_timeout='15s';
CREATE OR REPLACE FUNCTION medicuria_hr.stands_in_for_director(p_decision text) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $f$
 SELECT medicuria_hr.session_holds('medicuria.hr_stand_in',p_decision)
  OR EXISTS(SELECT 1 FROM medicuria_hr.director_stand_ins d WHERE d.user_ref=medicuria_hr.session_actor() AND d.ended_at IS NULL
   AND clock_timestamp()>=d.begins_at AND clock_timestamp()<d.ends_at AND p_decision=ANY(d.decisions)
   AND d.cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND d.facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
$f$;
COMMENT ON FUNCTION medicuria_hr.stands_in_for_director(text) IS 'The caller stands in for the hospital director now for this kind of decision: by the mark of the sign-in, or by an earlier row';
ALTER TABLE medicuria_hr.decision_notices ADD COLUMN decision varchar(30)
 CONSTRAINT decision_notices_for_the_director CHECK(decision IS NULL OR (recipient_job IS NOT DISTINCT FROM 'JOB_HOSPITAL_DIRECTOR' AND decision ~ '^[A-Z][A-Z_]{2,29}$'));
COMMENT ON COLUMN medicuria_hr.decision_notices.decision IS 'The decision of the director it asks for, by its code in medicuria_identity.director_decisions; empty: nobody who stands in is told';
COMMIT;
