-- M24 V1591 (additive): a final settlement keeps who sent it back, and when. Until now only the note stayed on the row, so the register of
-- decisions showed the approvals of a person and not the settlements they sent back. The database writes both itself from the session, so the
-- earlier service fills them too and nobody can write another name. Rows sent back before keep an empty name; the audit trail has it.
-- Apply before the HR service of the same release. Undo: U1591.
BEGIN;
SET LOCAL lock_timeout='15s';
ALTER TABLE medicuria_hr.final_settlements ADD COLUMN sent_back_by uuid, ADD COLUMN sent_back_at timestamptz;
ALTER TABLE medicuria_hr.final_settlements ADD CONSTRAINT settlement_sent_back_whole CHECK((sent_back_by IS NULL)=(sent_back_at IS NULL));
ALTER TABLE medicuria_hr.final_settlements ADD CONSTRAINT settlement_sent_back_by_another CHECK(sent_back_by IS NULL OR sent_back_by<>entered_by);
COMMENT ON COLUMN medicuria_hr.final_settlements.sent_back_by IS 'Who sent the settlement back, at the check or at the approval; written by the database';
CREATE FUNCTION medicuria_hr.settlement_sent_back() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF current_user<>'medicuria_hr_runtime' THEN RETURN NEW; END IF;
 IF TG_OP='INSERT' THEN NEW.sent_back_by:=NULL;NEW.sent_back_at:=NULL;RETURN NEW; END IF;
 IF NEW.status='SENT_BACK' AND OLD.status<>'SENT_BACK' THEN
  IF medicuria_hr.leaving_is_own(NEW.staff_id) THEN
   RAISE EXCEPTION 'm24_decider_is_subject: nobody sends back their own settlement' USING ERRCODE='insufficient_privilege'; END IF;
  NEW.sent_back_by:=medicuria_hr.session_actor();NEW.sent_back_at:=clock_timestamp();
 ELSE NEW.sent_back_by:=OLD.sent_back_by;NEW.sent_back_at:=OLD.sent_back_at;
 END IF;
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION medicuria_hr.settlement_sent_back() FROM PUBLIC;
CREATE TRIGGER settlement_names_who_sent_back BEFORE INSERT OR UPDATE ON medicuria_hr.final_settlements
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.settlement_sent_back();
COMMIT;
