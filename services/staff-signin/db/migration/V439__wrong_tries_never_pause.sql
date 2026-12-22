-- Wrong passwords and PINs never pause or lock an account, not for a minute and whatever the settings say (owner order, 22 December 2026:
-- hospital staff must reach their patients). They are counted, audited and only make the answers come a little later. The database keeps the
-- rule for every writer: locked_until stays empty, and a write that counts a wrong try cannot set admin_locked. A lock set by an
-- administrator or when the person left the hospital is another write; it still refuses sign-in and stays as it is.
BEGIN;
-- An installation may carry an earlier form of this rule that was made by hand.
DROP TRIGGER IF EXISTS wrong_tries_never_freeze ON medicuria_signin.credentials;
DROP FUNCTION IF EXISTS medicuria_signin.wrong_tries_never_freeze();
CREATE FUNCTION medicuria_signin.wrong_tries_never_pause() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 NEW.locked_until:=NULL;
 IF TG_OP='UPDATE' AND NEW.failures>OLD.failures THEN
  NEW.admin_locked:=OLD.admin_locked;
  NEW.failures:=LEAST(NEW.failures,18); -- the longest wait is reached long before; every try is in the audit
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER wrong_tries_never_pause BEFORE INSERT OR UPDATE ON medicuria_signin.credentials
 FOR EACH ROW EXECUTE FUNCTION medicuria_signin.wrong_tries_never_pause();
-- Pauses that are running now end. Row security also binds the owner, who names no hospital here, so it is lifted for this one statement only.
ALTER TABLE medicuria_signin.credentials NO FORCE ROW LEVEL SECURITY;
UPDATE medicuria_signin.credentials SET locked_until=NULL,updated_at=clock_timestamp() WHERE locked_until IS NOT NULL;
ALTER TABLE medicuria_signin.credentials FORCE ROW LEVEL SECURITY;
ALTER TABLE medicuria_signin.credentials ADD CONSTRAINT credentials_never_paused CHECK(locked_until IS NULL);
COMMIT;
