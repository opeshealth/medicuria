-- Who approves a staff account and an added job (owner decision, December 2026: "Administrator adds and human resources get a notification to
-- approve"). Hospital setting m33.staff.accountApprover:
--   HUMAN_RESOURCES       (default) a person whose approved job holds m33:staff_account_approve
--   SECOND_ADMINISTRATOR  another administrator, with the VERIFY and APPROVE authorities
-- The value is stamped on every request in the identity database, which repeats the check there; a change applies to the next request only.
-- Never a setting: nobody approves what they prepared, nor their own account.
BEGIN;
ALTER TABLE medicuria_signin.settings ADD COLUMN staff_account_approver varchar(24) NOT NULL DEFAULT 'HUMAN_RESOURCES'
 CHECK(staff_account_approver IN('HUMAN_RESOURCES','SECOND_ADMINISTRATOR'));
COMMIT;
