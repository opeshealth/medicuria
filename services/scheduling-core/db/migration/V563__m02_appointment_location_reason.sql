-- MEDICURIA M02 V563 - where an appointment takes place and why the patient is coming (reception appointment panel: Where, Reason).
-- Additive and nullable: existing rows keep NULL and every existing writer still works. No policy changes: both tables already
-- carry FORCE row-level security, and the runtime role already holds table-level INSERT on them (V001), so the new columns are writable.
-- location belongs to the resource (a clinic, room or provider sits somewhere); reason belongs to the booking.
-- reason is free text told to reception, not a diagnosis; the service returns it only to holders of m02:read_patient.
-- Rollback (service stopped): ALTER TABLE medicuria_schedule.resources DROP COLUMN location;
--                             ALTER TABLE medicuria_schedule.appointments DROP COLUMN reason;
ALTER TABLE medicuria_schedule.resources ADD COLUMN IF NOT EXISTS location varchar(120)
 CHECK(location IS NULL OR length(btrim(location)) BETWEEN 1 AND 120);
ALTER TABLE medicuria_schedule.appointments ADD COLUMN IF NOT EXISTS reason varchar(500)
 CHECK(reason IS NULL OR length(btrim(reason)) BETWEEN 2 AND 500);
