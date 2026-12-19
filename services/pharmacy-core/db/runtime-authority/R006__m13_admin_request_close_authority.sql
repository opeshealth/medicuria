-- M13 runtime authority for V013: the runtime may close a request (UPDATE); DELETE stays refused.
BEGIN;
GRANT UPDATE ON medicuria_pharmacy.admin_requests TO medicuria_pharmacy_runtime;
COMMIT;
