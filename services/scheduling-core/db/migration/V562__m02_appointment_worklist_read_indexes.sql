-- MEDICURIA V562: indexes for the appointment lists and day view.
-- Plain CREATE INDEX IF NOT EXISTS inside one transaction: each build blocks writes (not reads) to its table until commit; apply in a quiet
-- period. Every index leads with the tenant/cell and facility columns that the row-level security policies add. No table, column, row,
-- constraint, policy or grant is changed. Safe to apply again.
BEGIN;
-- Day/range view: appointments joined to slots WHERE s.starts_at >= ? AND < ? ORDER BY s.starts_at (with count(*)); m02_slots_available
-- leads with status and cannot serve a range on starts_at alone.
CREATE INDEX IF NOT EXISTS m02_slots_start ON medicuria_schedule.slots (cell_id, facility_id, starts_at, id);
-- Collection lists and cursor pages ordered by created_at DESC, id.
CREATE INDEX IF NOT EXISTS m02_appointments_recent ON medicuria_schedule.appointments (cell_id, facility_id, created_at DESC, id);
CREATE INDEX IF NOT EXISTS m02_waitlist_recent ON medicuria_schedule.waitlist (cell_id, facility_id, created_at DESC, id);
COMMIT;
