-- M24 V1461 (additive): "Ask HR about my pay" (2-doctor.html My profile > My pay). A member of staff files a PAY_QUERY self-request about
-- their own pay; payroll staff (m24:payroll_prepare) answer it by deciding the request with a note. Same rules as V1161: own request only,
-- decided by somebody else (CHECK decided_by<>requested_by stays), decided requests frozen. The period asked about is optional (pay_period,
-- YYYY-MM). Apply after V1161.
BEGIN;
ALTER TABLE medicuria_hr.staff_self_requests DROP CONSTRAINT staff_self_requests_kind_check;
ALTER TABLE medicuria_hr.staff_self_requests ADD CONSTRAINT staff_self_requests_kind_check CHECK(kind IN ('CARD_LOST','ATTENDANCE_CORRECTION','PAY_QUERY'));
ALTER TABLE medicuria_hr.staff_self_requests ADD COLUMN pay_period varchar(7) CHECK(pay_period IS NULL OR pay_period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$');
ALTER TABLE medicuria_hr.staff_self_requests ADD CONSTRAINT staff_self_requests_pay_period_kind CHECK(pay_period IS NULL OR kind='PAY_QUERY');
COMMIT;
