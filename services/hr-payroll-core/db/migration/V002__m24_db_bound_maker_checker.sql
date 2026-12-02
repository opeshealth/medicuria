-- MEDICURIA M24 V002: database-enforced, session-bound maker-checker.
-- Apply with the DATABASE MIGRATION role after V001 (authority-free: no GRANT, no policy, no role creation).
--
-- V001 already holds CHECK(checker <> maker) on every decided record. Those checks compare two values the application
-- WRITES, so a defect (or a compromised service principal) that wrote a forged checker id would satisfy them. V002 binds
-- the identities to the authenticated actor of the transaction: the service sets the transaction-local setting
-- medicuria.actor (the verified OIDC subject) in the same transaction as the scope settings, and these triggers refuse any write by the
-- restricted runtime role where
--   * the maker column is not that actor on INSERT,
--   * a checker column is set to anybody but that actor, or to the maker (or, for payroll runs, to the submitter),
--   * a decision identity is changed after it was recorded,
--   * no actor is present at all (fail closed).
-- Triggers only act for the runtime role (current_user = 'medicuria_hr_runtime'); owner/migration/maintenance sessions are unaffected.
BEGIN;

-- ---------------------------------------------------------------- payroll run: who submitted, who reversed
ALTER TABLE medicuria_hr.payroll_runs
 ADD COLUMN submitted_by uuid, ADD COLUMN reversed_by uuid, ADD COLUMN reversed_at timestamptz;
ALTER TABLE medicuria_hr.payroll_runs
 ADD CONSTRAINT run_approver_not_submitter CHECK(approved_by IS NULL OR submitted_by IS NULL OR approved_by<>submitted_by),
 ADD CONSTRAINT run_reverser_independent CHECK(reversed_by IS NULL OR reversed_by<>prepared_by),
 ADD CONSTRAINT run_reversed_has_actor CHECK(status<>'REVERSED' OR (reversed_by IS NOT NULL AND reversed_at IS NOT NULL)) NOT VALID;

-- ---------------------------------------------------------------- overtime authorisation: the V001 CHECK ended in "OR true" (vacuous)
ALTER TABLE medicuria_hr.roster_shifts DROP CONSTRAINT overtime_authorized;
ALTER TABLE medicuria_hr.roster_shifts
 ADD CONSTRAINT overtime_authorization_consistent
  CHECK((overtime_authorized_by IS NULL)=(overtime_authorized_at IS NULL) AND (overtime_authorized_by IS NULL OR overtime)) NOT VALID;

-- ---------------------------------------------------------------- session actor
CREATE FUNCTION medicuria_hr.session_actor() RETURNS uuid LANGUAGE plpgsql STABLE AS $f$
DECLARE v text := NULLIF(current_setting('medicuria.actor',true),'');
BEGIN
 IF v IS NULL THEN RETURN NULL; END IF;
 RETURN v::uuid;
EXCEPTION WHEN invalid_text_representation THEN RETURN NULL;
END $f$;

-- ---------------------------------------------------------------- generic maker/checker binding (TG_ARGV[0]=maker column, TG_ARGV[1]=checker column)
CREATE FUNCTION medicuria_hr.bind_maker_checker() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE maker text := TG_ARGV[0]; checker text := TG_ARGV[1]; actor uuid; n jsonb; o jsonb;
BEGIN
 IF current_user <> 'medicuria_hr_runtime' THEN RETURN NEW; END IF;
 actor := medicuria_hr.session_actor();
 IF actor IS NULL THEN RAISE EXCEPTION 'm24_maker_checker: no authenticated actor in the session' USING ERRCODE='insufficient_privilege'; END IF;
 n := to_jsonb(NEW);
 IF TG_OP='INSERT' THEN
  IF (n->>maker) IS DISTINCT FROM actor::text THEN RAISE EXCEPTION 'm24_maker_checker: % must be the authenticated actor on %', maker, TG_TABLE_NAME USING ERRCODE='insufficient_privilege'; END IF;
  IF (n->>checker) IS NOT NULL THEN RAISE EXCEPTION 'm24_maker_checker: % cannot be created already decided', TG_TABLE_NAME USING ERRCODE='insufficient_privilege'; END IF;
  RETURN NEW;
 END IF;
 o := to_jsonb(OLD);
 IF (n->>maker) IS DISTINCT FROM (o->>maker) THEN RAISE EXCEPTION 'm24_maker_checker: % is immutable on %', maker, TG_TABLE_NAME USING ERRCODE='insufficient_privilege'; END IF;
 IF (o->>checker) IS NOT NULL THEN
  IF (n->>checker) IS DISTINCT FROM (o->>checker) THEN RAISE EXCEPTION 'm24_maker_checker: recorded % is immutable on %', checker, TG_TABLE_NAME USING ERRCODE='insufficient_privilege'; END IF;
 ELSIF (n->>checker) IS NOT NULL THEN
  IF (n->>checker) IS DISTINCT FROM actor::text THEN RAISE EXCEPTION 'm24_maker_checker: % must be the authenticated actor on %', checker, TG_TABLE_NAME USING ERRCODE='insufficient_privilege'; END IF;
  IF (n->>checker) = (n->>maker) THEN RAISE EXCEPTION 'm24_maker_checker: % cannot decide what % made on %', checker, maker, TG_TABLE_NAME USING ERRCODE='insufficient_privilege'; END IF;
 END IF;
 RETURN NEW;
END $t$;

DO $bind$
DECLARE pair text[];
BEGIN
 FOREACH pair SLICE 1 IN ARRAY ARRAY[
  ARRAY['staff_changes','requested_by','decided_by'],
  ARRAY['contracts','created_by','approved_by'],
  ARRAY['rosters','created_by','reviewed_by'],
  ARRAY['attendance_records','captured_by','decided_by'],
  ARRAY['leave_requests','requested_by','decided_by'],
  ARRAY['rule_sets','created_by','approved_by'],
  ARRAY['pay_adjustments','requested_by','approved_by'],
  ARRAY['payroll_runs','prepared_by','approved_by'],
  ARRAY['payment_instructions','instructed_by','confirmed_by']] LOOP
  EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE ON medicuria_hr.%I FOR EACH ROW EXECUTE FUNCTION medicuria_hr.bind_maker_checker(%L,%L)',
   pair[1]||'_01_bind_actor',pair[1],pair[2],pair[3]);
 END LOOP;
END $bind$;

-- ---------------------------------------------------------------- payroll run: submitter and reverser identities
CREATE FUNCTION medicuria_hr.bind_run_roles() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE actor uuid;
BEGIN
 IF current_user <> 'medicuria_hr_runtime' OR TG_OP<>'UPDATE' THEN RETURN NEW; END IF;
 actor := medicuria_hr.session_actor();
 IF actor IS NULL THEN RAISE EXCEPTION 'm24_maker_checker: no authenticated actor in the session' USING ERRCODE='insufficient_privilege'; END IF;
 IF OLD.submitted_by IS NOT NULL AND NEW.submitted_by IS DISTINCT FROM OLD.submitted_by THEN RAISE EXCEPTION 'm24_maker_checker: recorded submitted_by is immutable' USING ERRCODE='insufficient_privilege'; END IF;
 IF OLD.reversed_by IS NOT NULL AND NEW.reversed_by IS DISTINCT FROM OLD.reversed_by THEN RAISE EXCEPTION 'm24_maker_checker: recorded reversed_by is immutable' USING ERRCODE='insufficient_privilege'; END IF;
 IF NEW.status IS DISTINCT FROM OLD.status THEN
  IF NEW.status='SUBMITTED' AND NEW.submitted_by IS DISTINCT FROM actor THEN
   RAISE EXCEPTION 'm24_maker_checker: submitted_by must be the authenticated actor' USING ERRCODE='insufficient_privilege'; END IF;
  IF NEW.status IN ('APPROVED','REJECTED') AND (actor = NEW.prepared_by OR actor IS NOT DISTINCT FROM NEW.submitted_by) THEN
   RAISE EXCEPTION 'm24_maker_checker: the person who prepared or submitted a payroll run cannot decide it' USING ERRCODE='insufficient_privilege'; END IF;
  IF NEW.status='REVERSED' AND (NEW.reversed_by IS DISTINCT FROM actor OR actor = NEW.prepared_by OR NEW.reversed_at IS NULL) THEN
   RAISE EXCEPTION 'm24_maker_checker: a payroll run is reversed by an independent authenticated actor' USING ERRCODE='insufficient_privilege'; END IF;
 END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER payroll_runs_02_bind_roles BEFORE UPDATE ON medicuria_hr.payroll_runs FOR EACH ROW EXECUTE FUNCTION medicuria_hr.bind_run_roles();

-- ---------------------------------------------------------------- overtime authorisation by someone other than the roster author
CREATE FUNCTION medicuria_hr.bind_overtime_authority() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE actor uuid;
BEGIN
 IF current_user <> 'medicuria_hr_runtime' THEN RETURN NEW; END IF;
 actor := medicuria_hr.session_actor();
 IF actor IS NULL THEN RAISE EXCEPTION 'm24_maker_checker: no authenticated actor in the session' USING ERRCODE='insufficient_privilege'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.overtime_authorized_by IS NOT NULL THEN RAISE EXCEPTION 'm24_maker_checker: a shift cannot be created already overtime-authorised' USING ERRCODE='insufficient_privilege'; END IF;
  RETURN NEW;
 END IF;
 IF OLD.overtime_authorized_by IS NOT NULL THEN
  IF NEW.overtime_authorized_by IS DISTINCT FROM OLD.overtime_authorized_by THEN RAISE EXCEPTION 'm24_maker_checker: recorded overtime authoriser is immutable' USING ERRCODE='insufficient_privilege'; END IF;
 ELSIF NEW.overtime_authorized_by IS NOT NULL THEN
  IF NEW.overtime_authorized_by IS DISTINCT FROM actor
     OR actor = (SELECT created_by FROM medicuria_hr.rosters WHERE id=NEW.roster_id AND cell_id=NEW.cell_id AND facility_id=NEW.facility_id) THEN
   RAISE EXCEPTION 'm24_maker_checker: overtime must be authorised by the authenticated actor, who cannot be the roster author' USING ERRCODE='insufficient_privilege'; END IF;
 END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER roster_shifts_01_bind_overtime BEFORE INSERT OR UPDATE ON medicuria_hr.roster_shifts FOR EACH ROW EXECUTE FUNCTION medicuria_hr.bind_overtime_authority();
COMMIT;
