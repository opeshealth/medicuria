-- Owner decision 21 December 2026: the doctor's right to make a referral urgent, answer a received referral and close one
-- (m16:escalate, m16:receiving_review, m16:close) is a hospital setting, m16.doctor.mayEscalateAnswerClose, default yes as drawn.
-- It is changed through the same audited two-person proposal as the other register settings (V501): the proposer can never approve
-- their own change, and the existing guard trigger still freezes every decided row. Additive only: the key list grows by one yes/no key.
BEGIN;
ALTER TABLE medicuria_referral.register_setting_changes DROP CONSTRAINT register_setting_changes_setting_key_check;
ALTER TABLE medicuria_referral.register_setting_changes DROP CONSTRAINT register_setting_changes_value_shape;
ALTER TABLE medicuria_referral.register_setting_changes
 ADD CONSTRAINT register_setting_changes_setting_key_check CHECK(setting_key IN('register_single_person_allowed','urgent_referral_answer_hours','referral_letter_on_each_row','handover_requests_transport','m16.doctor.mayEscalateAnswerClose')),
 ADD CONSTRAINT register_setting_changes_value_shape CHECK(
  (setting_key IN('register_single_person_allowed','referral_letter_on_each_row','handover_requests_transport','m16.doctor.mayEscalateAnswerClose') AND value IS NOT NULL AND int_value IS NULL) OR
  (setting_key='urgent_referral_answer_hours' AND value IS NULL AND int_value BETWEEN 1 AND 168));
COMMIT;
