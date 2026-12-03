-- MEDICURIA M19 - V129: the database itself refuses a printed copy whose digest is not the SHA-256 (lowercase hex) of the stored
-- UTF-8 HTML, so a digest-stamped copy cannot be stored with a stamp that does not match its content. Applies to every printable.
-- Existing rows are untouched (insert-time check only; rows are append-only).
BEGIN;
CREATE FUNCTION medicuria_operations.m19_print_digest_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.content_digest IS DISTINCT FROM encode(sha256(convert_to(NEW.body_html,'UTF8')),'hex') THEN
  RAISE EXCEPTION 'm19_print_digest_mismatch' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m19_print_documents_digest BEFORE INSERT ON medicuria_operations.m19_print_documents
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_print_digest_guard();
COMMIT;
