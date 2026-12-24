-- Owner decision 21 December 2026: nobody approves their own work, and the database enforces it too. A doctor may now answer a referral
-- (m16:receiving_review), so the person who wrote a referral can never be the one who records its acceptance or refusal.
-- A trigger, not a CHECK: it judges only a new answer, so a referral answered before this rule can still be transferred and closed.
BEGIN;
CREATE FUNCTION medicuria_referral.referral_no_self_answer() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.acceptance_actor IS NOT NULL AND NEW.acceptance_actor IS DISTINCT FROM OLD.acceptance_actor AND NEW.acceptance_actor=NEW.creator_id
 THEN RAISE EXCEPTION 'm16_self_answer' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m16_referral_no_self_answer BEFORE UPDATE ON medicuria_referral.referrals
 FOR EACH ROW EXECUTE FUNCTION medicuria_referral.referral_no_self_answer();
COMMIT;
