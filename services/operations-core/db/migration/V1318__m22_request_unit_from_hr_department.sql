-- V1318 (M22, additive): a person's department in the staff register can give their stock request unit (owner request, 22 December 2026:
-- "You are not a member of any requesting unit" stopped every account).
--  * source says who gave the membership: ADMINISTRATOR (the stores manager or an administrator, added_by names them, as before) or
--    DEPARTMENT (the service, from the department HR recorded for the person; nobody added it, so added_by is empty).
--  * A DEPARTMENT membership follows the person: the runtime role may delete those rows, and only those. An ADMINISTRATOR membership can
--    still not be deleted by the service.
-- The hospital switch is the M22 setting request_unit_from_department. No existing row changes its meaning.
BEGIN;
ALTER TABLE medicuria_operations.stock_request_unit_members ADD COLUMN source varchar(16) NOT NULL DEFAULT 'ADMINISTRATOR';
ALTER TABLE medicuria_operations.stock_request_unit_members ALTER COLUMN added_by DROP NOT NULL;
ALTER TABLE medicuria_operations.stock_request_unit_members ADD CONSTRAINT stock_request_unit_members_source
 CHECK(source IN('ADMINISTRATOR','DEPARTMENT') AND (source='DEPARTMENT')=(added_by IS NULL));
CREATE POLICY department_rows_only_deleted ON medicuria_operations.stock_request_unit_members AS RESTRICTIVE
 FOR DELETE TO medicuria_operations_runtime USING(source='DEPARTMENT');
GRANT DELETE ON medicuria_operations.stock_request_unit_members TO medicuria_operations_runtime;
COMMIT;
