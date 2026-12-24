-- Undo of V573. Put the old scheduling service back first: the new one writes these tables. HR reports the absences again after a new V573.
BEGIN;
DROP TABLE medicuria_schedule.desk_notices;
DROP TABLE medicuria_schedule.appointment_staff_gaps;
DROP TABLE medicuria_schedule.staff_absences;
COMMIT;
