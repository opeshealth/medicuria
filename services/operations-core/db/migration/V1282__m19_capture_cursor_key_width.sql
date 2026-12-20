-- M19 V1282: the cursor key RECEPTION_ARRIVAL (V1277) has 17 characters and m19_capture_cursors.source_kind held 16, so that cursor could
-- never be stored: at charge point TRIAGE it was not kept at now, and a hospital switching to RECEPTION would have been charged again for the
-- arrivals already charged at triage. Widening the column changes no stored value and rewrites no row.
BEGIN;
ALTER TABLE medicuria_operations.m19_capture_cursors ALTER COLUMN source_kind TYPE varchar(40);
COMMIT;
