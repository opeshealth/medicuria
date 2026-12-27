-- MEDICURIA V1701 (M25, additive): a delay or problem of a trip follows the same settings in both doors.
--  * The drawn register asks escalated_delay_second_person (ships 0) for an escalated delay and register_single_person_allowed (ships 0) for the rest. The
--    working screen asked another person in every case (V036), so one dispatcher could close an escalation on one page and not on the other.
--  * Now an ESCALATION of a trip follows escalated_delay_second_person, every other kind (a DELAY nobody escalated too) register_single_person_allowed.
--  * What changes as shipped: nothing on the register. On the WORKING SCREEN the person who reported an escalation may now answer it too, until
--    the hospital sets escalated_delay_second_person to 1; that then holds for both. It ships 0 on purpose: with one dispatcher an escalated trip could never go on.
--  * The rule in force is stamped on the answer, always from the setting and never from what the writer sent; the trigger of V036 reads the stamp.
-- The earlier service keeps working: it refuses the same person in every case. Stored rows are not changed. Needs V1326 (hospital_setting). Undo: U1701.
BEGIN;
SET LOCAL lock_timeout='10s';
ALTER TABLE medicuria_operations.transport_exception_resolutions ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.transport_exception_resolutions.single_person_allowed IS 'The hospital let the person who reported it also answer it, when it was answered';
CREATE OR REPLACE FUNCTION medicuria_operations.m25_exception_resolver_independent() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE k text; raiser uuid;
BEGIN
 SELECT e.kind,e.raised_by INTO k,raiser FROM medicuria_operations.transport_exceptions e WHERE e.exception_id=NEW.exception_id;
 NEW.single_person_allowed:=CASE WHEN k='ESCALATION'
  THEN medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M25','escalated_delay_second_person',0)<>1
  ELSE medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M25','register_single_person_allowed',0)=1 END;
 IF raiser=NEW.resolved_by AND NOT NEW.single_person_allowed THEN
  RAISE EXCEPTION 'an exception must be resolved by a different actor than the one who raised it' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
COMMIT;
