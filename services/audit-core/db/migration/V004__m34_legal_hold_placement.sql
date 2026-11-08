-- M34 V004: runtime may place legal holds and set rescinded_at only.
-- hold_guard (V001) still forbids rebinding, un-rescinding and deletion.
BEGIN;
GRANT INSERT ON synqoria_audit.retention_holds TO synqoria_audit_runtime;
GRANT UPDATE(rescinded_at) ON synqoria_audit.retention_holds TO synqoria_audit_runtime;
COMMIT;
