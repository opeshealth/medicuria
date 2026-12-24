-- MEDICURIA U1399 - takes R1399 back. Run by a person, never by the migrator; before U1398.
-- PATIENT SAFETY: without the policy on lab_analyzers a failed control no longer blocks the machine. Run it only when R1399 itself does harm.
-- The guard of V1399 stays: it holds the same rules as V1120, works with every earlier service, and the V1120 text refuses every follow-up.
-- The marks on machines stay: they are facts. A blocked machine cannot be returned by the service until R1399 is applied again.
-- The migrator's list (medicuria_migrator.applied) still names V1399 and R1399 afterwards: remove the line of R1399 by hand, or it will not be applied again.
BEGIN;
DROP POLICY IF EXISTS m12_outbox_arrival_price_insert ON clinical_outbox;
DROP POLICY IF EXISTS m11_analyzer_update ON lab_analyzers;
COMMIT;
