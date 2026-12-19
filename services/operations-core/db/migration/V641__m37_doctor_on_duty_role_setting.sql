-- V641 - M37: which role the ward's "Escalate" message reaches when the patient has no open observation alert (recipient
-- "alert:doctor-on-duty") is a hospital setting (default DOCTOR). Who forms that role stays the two-person role route
-- (m37.roleRecipients). Changes are audited by the existing m37_settings_audited trigger (V194). Additive, M37-owned.
BEGIN;
ALTER TABLE medicuria_operations.notification_settings
 ADD COLUMN doctor_on_duty_role varchar(64) NOT NULL DEFAULT 'DOCTOR'
  CHECK (doctor_on_duty_role ~ '^[A-Z][A-Z0-9_]{2,63}$');
COMMIT;
