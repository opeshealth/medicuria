-- MEDICURIA M24 V1540: the link between a staff record and a sign-in account may be asked for by the administrator who prepares that account
-- (staff accounts, December 2026), instead of by the person after their first sign-in. A second person of HR still decides it, as before.
-- requested_by NULL: asked by the person themselves (V365), whose rule stays: the person never decides their own link.
-- Safety, not a setting: whoever asked never decides, and nobody asks here for themselves.
-- Additive: one column and two checks. No row, policy or grant is changed (the runtime role already writes this table).
BEGIN;
ALTER TABLE medicuria_hr.account_link_requests ADD COLUMN requested_by uuid;
ALTER TABLE medicuria_hr.account_link_requests ADD CONSTRAINT link_requester_not_subject CHECK(requested_by IS NULL OR requested_by<>user_ref);
ALTER TABLE medicuria_hr.account_link_requests ADD CONSTRAINT link_decider_not_requester CHECK(decided_by IS NULL OR requested_by IS NULL OR decided_by<>requested_by);
COMMIT;
