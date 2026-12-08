-- M11 critical-result call attempts record WHO was reached (audit AC-05). A call that reached someone names that clinician;
-- other outcomes (no answer, message left) name nobody. Existing rows predate the rule and are left as they were (NOT VALID).
ALTER TABLE lab_critical_attempts ADD COLUMN reached_staff_id uuid;
ALTER TABLE lab_critical_attempts ADD CONSTRAINT lab_critical_attempts_reached_named
 CHECK ((outcome_code = 'REACHED') = (reached_staff_id IS NOT NULL)) NOT VALID;
