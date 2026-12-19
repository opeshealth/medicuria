-- V640 - M37: which role the front desk's "Alert emergency nurse" reaches is a hospital setting (default EMERGENCY_NURSE).
-- Who forms that role stays the two-person role route (m37.roleRecipients). Changes are audited by the existing
-- m37_settings_audited trigger (V194) in the same transaction. Additive, M37-owned.
BEGIN;
ALTER TABLE medicuria_operations.notification_settings
 ADD COLUMN emergency_alert_role varchar(64) NOT NULL DEFAULT 'EMERGENCY_NURSE'
  CHECK (emergency_alert_role ~ '^[A-Z][A-Z0-9_]{2,63}$');
COMMIT;
