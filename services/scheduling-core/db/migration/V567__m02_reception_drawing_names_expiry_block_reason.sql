-- MEDICURIA M02 V567 - four things the approved Reception drawing (Appointments) needs from scheduling.
-- 1. A resource (the drawn "Service") has an English and a French name. Nullable: a row without a name shows its code.
-- 2. A waiting-list offer can end as EXPIRED, at once when staff press "Offer expired", even before the answer date. EXPIRED is
--    final and keeps the offered slot and answer date, so the row still says what was offered. The slot itself is free again,
--    because only an OFFERED entry holds a slot. The V008 release OFFERED -> WAITING after expiry stays allowed: the previous
--    version of the service still uses it.
-- 3. Reception may block and reopen a clinic slot under the same hospital setting as publishing (m02.reception.mayPublishSlots,
--    V564/V566). The two stamp columns say which setting version a reception block or reopen relied on and which version of the
--    slot row it made; the trigger refuses the change unless that setting version is ON now. AGENTS.md section 4: the database
--    enforces the rule of the Java code. A holder of m02:slot_block leaves the stamp empty and is never affected.
-- 4. The coded reason of a move (and of a cancellation) is stored on the append-only audit row.
-- Additive only: no table, policy or grant changes. resources, slots, waitlist and audit_events already carry FORCE row-level
-- security, and the restricted runtime role already holds table-level INSERT (and UPDATE where needed) on them (V001).
-- No new table, so the M39 cell write fence (V565) already covers everything here.
BEGIN;

ALTER TABLE medicuria_schedule.resources
 ADD COLUMN name_en varchar(120),
 ADD COLUMN name_fr varchar(120),
 ADD CONSTRAINT m02_resource_name_en CHECK(name_en IS NULL OR length(btrim(name_en)) BETWEEN 1 AND 120),
 ADD CONSTRAINT m02_resource_name_fr CHECK(name_fr IS NULL OR length(btrim(name_fr)) BETWEEN 1 AND 120);

ALTER TABLE medicuria_schedule.audit_events
 ADD COLUMN reason_code varchar(64),
 ADD CONSTRAINT m02_audit_reason_code CHECK(reason_code IS NULL OR reason_code ~ '^[A-Z][A-Z0-9_]{1,63}$');

-- Waiting list: allow EXPIRED. The two V001 checks have generated names, so they are found by what they say (as V009 does).
DO $c$ DECLARE c text; BEGIN
 FOR c IN SELECT conname FROM pg_constraint WHERE conrelid='medicuria_schedule.waitlist'::regclass AND contype='c'
   AND (pg_get_constraintdef(oid) LIKE '%offered_slot_id%' OR pg_get_constraintdef(oid) LIKE '%''WAITING''%')
 LOOP EXECUTE format('ALTER TABLE medicuria_schedule.waitlist DROP CONSTRAINT %I',c); END LOOP;
END $c$;
ALTER TABLE medicuria_schedule.waitlist
 DROP CONSTRAINT m02_waitlist_expiry_only_when_offered,
 ADD CONSTRAINT m02_waitlist_status CHECK(status IN('WAITING','OFFERED','BOOKED','CANCELLED','EXPIRED')),
 ADD CONSTRAINT m02_waitlist_offered_slot CHECK((status IN('OFFERED','BOOKED','EXPIRED'))=(offered_slot_id IS NOT NULL)),
 ADD CONSTRAINT m02_waitlist_expiry_only_when_offered CHECK(offer_expires_at IS NULL OR status IN('OFFERED','BOOKED','EXPIRED'));

-- Same guard as V018 with one more transition: OFFERED -> EXPIRED, offer details unchanged.
CREATE OR REPLACE FUNCTION medicuria_schedule.waitlist_state_guard()
RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm02_waitlist_delete_denied' USING ERRCODE='23514';END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'WAITING' OR NEW.version<>1 OR NEW.offered_slot_id IS NOT NULL
   OR NEW.appointment_id IS NOT NULL OR NEW.offer_expires_at IS NOT NULL OR NEW.cancel_reason IS NOT NULL THEN
   RAISE EXCEPTION 'm02_waitlist_intake_denied' USING ERRCODE='23514';END IF;
  RETURN NEW;
 END IF;
 IF NEW.version<>OLD.version+1 OR
  ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.patient_ref,NEW.proof_id,
      NEW.resource_id,NEW.created_by,NEW.created_at,NEW.priority,NEW.preferred_from,NEW.preferred_until)
  IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.patient_ref,OLD.proof_id,
      OLD.resource_id,OLD.created_by,OLD.created_at,OLD.priority,OLD.preferred_from,OLD.preferred_until)
  OR NOT ((OLD.status='WAITING' AND NEW.status='OFFERED') OR
          (OLD.status='OFFERED' AND NEW.status='BOOKED') OR
          (OLD.status='OFFERED' AND NEW.status='EXPIRED' AND NEW.offered_slot_id=OLD.offered_slot_id
           AND NEW.offer_expires_at IS NOT DISTINCT FROM OLD.offer_expires_at) OR
          (OLD.status='OFFERED' AND NEW.status='WAITING' AND OLD.offer_expires_at IS NOT NULL
           AND OLD.offer_expires_at<=clock_timestamp() AND NEW.offered_slot_id IS NULL AND NEW.offer_expires_at IS NULL) OR
          (OLD.status IN('WAITING','OFFERED') AND NEW.status='CANCELLED'
           AND NEW.offered_slot_id IS NULL AND NEW.offer_expires_at IS NULL AND NEW.appointment_id IS NULL)) THEN
  RAISE EXCEPTION 'm02_waitlist_transition_denied' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;

-- Reception block and reopen: the stamp names the slot version it was made for, so an update by a scheduler (or by the previous
-- version of the service, which does not know these columns) that leaves an older stamp in place is not taken for a reception one.
ALTER TABLE medicuria_schedule.slots
 ADD COLUMN reception_block_setting_version bigint,
 ADD COLUMN reception_block_slot_version bigint,
 ADD CONSTRAINT m02_slots_reception_block_stamp
  CHECK((reception_block_setting_version IS NULL)=(reception_block_slot_version IS NULL));

CREATE FUNCTION medicuria_schedule.slot_reception_block_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.reception_block_slot_version IS NOT NULL THEN
   RAISE EXCEPTION 'm02_reception_block_stamp_on_insert' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
 END IF;
 -- No stamp, or an older stamp left as it was: not a reception action.
 IF NEW.reception_block_slot_version IS NULL THEN RETURN NEW; END IF;
 IF NEW.reception_block_slot_version IS NOT DISTINCT FROM OLD.reception_block_slot_version
    AND NEW.reception_block_setting_version IS NOT DISTINCT FROM OLD.reception_block_setting_version
    AND NEW.reception_block_slot_version<>NEW.version THEN RETURN NEW; END IF;
 IF NEW.reception_block_slot_version<>NEW.version OR NEW.version<>OLD.version+1 THEN
  RAISE EXCEPTION 'm02_reception_block_stamp_invalid' USING ERRCODE='23514';
 END IF;
 -- 0 = the hospital never configured the setting (installation default ON, V566); otherwise the current version must be ON.
 IF NEW.reception_block_setting_version=0 THEN
  IF EXISTS(SELECT 1 FROM medicuria_schedule.reception_publish_settings s
     WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id) THEN
   RAISE EXCEPTION 'm02_reception_block_not_allowed' USING ERRCODE='23514';
  END IF;
 ELSIF NOT EXISTS(SELECT 1 FROM medicuria_schedule.reception_publish_settings s
    WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id
      AND s.version=NEW.reception_block_setting_version AND s.mode='ON') THEN
  RAISE EXCEPTION 'm02_reception_block_not_allowed' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m02_slot_reception_block_guard BEFORE INSERT OR UPDATE ON medicuria_schedule.slots
 FOR EACH ROW EXECUTE FUNCTION medicuria_schedule.slot_reception_block_guard();
REVOKE ALL ON FUNCTION medicuria_schedule.slot_reception_block_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_schedule.waitlist_state_guard() FROM PUBLIC;
COMMIT;
