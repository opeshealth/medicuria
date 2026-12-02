-- MEDICURIA V065 - M08 release decision identifier. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
-- Contract 4.2 and 4.3 return a decisionId: the consumer's durable reference to the one decision of a ticket. The service supplies it; the default fills existing rows while the column is added
-- (a table rewrite, so the append-only row triggers do not fire) and keeps every row non-null. No authority change: the INSERT grant of R063 is table-wide.
ALTER TABLE medication_release_decisions ADD COLUMN decision_id uuid NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE medication_release_decisions ADD CONSTRAINT medication_release_decisions_id_unique UNIQUE (tenant_id, decision_id);
