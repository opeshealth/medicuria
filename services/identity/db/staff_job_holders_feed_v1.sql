-- MEDICURIA job holders feed, IDENTITY side (apply as the identity owner). Apply after job_roles_v1.sql and workforce_grant_feed_reader_v1.sql.
-- The grant sync may READ who holds which job, so that operations-core can send urgent alerts to the holders (operations V1323).
-- Forced row-level security (m33_facility_scope) keeps every read inside the cell and facility the session names. It cannot write anything.
BEGIN;
GRANT SELECT(cell_id,facility_id,actor_id,profile_code,starts_at,ends_at,status) ON medicuria_identity.staff_assignments TO medicuria_identity_grant_feed_reader;
COMMIT;
