-- MEDICURIA V1572 (M02, additive): the patient portal asks once a minute for the bookings moved or cancelled in the last 7 days. The index keeps it small.
CREATE INDEX m02_outbox_booking_changes ON medicuria_schedule.outbox(cell_id,facility_id,created_at)
 WHERE event_type IN ('m02.appointment.RESCHEDULE','m02.appointment.CANCELLED');
