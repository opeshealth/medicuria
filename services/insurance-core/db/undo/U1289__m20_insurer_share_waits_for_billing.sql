-- Undo of V1289. The waiting shares are then made when their claims are settled, as before; put the earlier service version back first.
BEGIN;
DROP TABLE medicuria_insurance.claim_shares;
DROP FUNCTION medicuria_insurance.claim_share_guard();
COMMIT;
