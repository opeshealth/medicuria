-- MEDICURIA M16 V100 - referrals sent TO this facility. Until now a facility saw only the referrals it wrote (policy "scope":
-- facility_id = the session facility), so the doctor's Referrals page could not tell "sent" from "received". This adds one
-- permissive, SELECT-only policy for the runtime role: a referral of the same cell whose recipient_facility is the session
-- facility, once it has actually been sent. It grants no write: every UPDATE/INSERT still passes only the original "scope"
-- policy of the writing facility, and every existing query keeps its explicit facility_id filter, so nothing it returns changes.
-- Read by GET /api/v1/referrals/received (m16:read). Additive only.
BEGIN;
CREATE POLICY received_read ON medicuria_referral.referrals FOR SELECT TO medicuria_referral_runtime USING
 (cell_id::text=current_setting('medicuria.cell',true)
  AND recipient_facility::text=current_setting('medicuria.facility',true)
  AND status IN('SENT','ACCEPTED','REJECTED','TRANSFERRED','ATTENDED','CLOSED'));
COMMIT;
