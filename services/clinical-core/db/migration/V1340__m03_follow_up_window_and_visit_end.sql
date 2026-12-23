-- MEDICURIA V1340 - M03: two hospital settings of the consultation (consultation_home_settings, V1171 and V1238), versions stay append-only.
-- 1. close_visit_at_finish: false (as before: only the ticket is finished). When true, finishing a consultation also ends the outpatient visit, unless the
--    patient is admitted, an admission is asked for, or a test of the visit has no result yet.
-- 2. follow_up_days: when a patient comes back to the same consultation point within this many days, reception is told and is proposed the visit type
--    "Follow-up". 15 by default, 0 to 90; 0 proposes nothing. It changes no price: the hospital's own fee for a follow-up decides that.
-- Additive; the table grant of R1171 covers both columns, so no runtime overlay is needed.
-- Rollback: ConsultationJdbc of the release before, then drop the two columns.
BEGIN;
ALTER TABLE consultation_home_settings ADD COLUMN close_visit_at_finish boolean NOT NULL DEFAULT false;
ALTER TABLE consultation_home_settings ADD COLUMN follow_up_days integer NOT NULL DEFAULT 15 CHECK (follow_up_days BETWEEN 0 AND 90);
COMMIT;
