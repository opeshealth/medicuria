-- M24 V365 (additive): the signed-in person's own staff profile.
--  * account link requests: a person asks to link their account to a staff number; a second person (HR) approves.
--  * contacts, address, emergency contact, languages, consultation points: self-declared by the person.
--  * credentials (licence, registration, certificate, qualification, speciality): entered by the person as PENDING and
--    verified or rejected by a second authorised person. No row here grants any clinical privilege (P03/M05 remain the authority).
-- No photo or document file is stored: there is no governed staff document store; only metadata and a filing reference.
-- Apply with the DATABASE MIGRATION role after V009.
BEGIN;

CREATE TABLE medicuria_hr.account_link_requests(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 user_ref uuid NOT NULL,
 staff_number varchar(32) NOT NULL CHECK(staff_number ~ '^[A-Z0-9_-]{1,32}$'),
 status varchar(10) NOT NULL CHECK(status IN ('REQUESTED','APPROVED','REJECTED')),
 requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 decided_by uuid, decided_at timestamptz, decision_note varchar(300),
 version bigint NOT NULL CHECK(version>=1),
 UNIQUE(cell_id,facility_id,id),
 CONSTRAINT link_checker_independent CHECK(decided_by IS NULL OR decided_by<>user_ref),
 CONSTRAINT link_decided CHECK((status='REQUESTED')=(decided_by IS NULL)));
CREATE UNIQUE INDEX one_open_link_request ON medicuria_hr.account_link_requests(cell_id,facility_id,user_ref) WHERE status='REQUESTED';

CREATE TABLE medicuria_hr.staff_profiles(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, staff_id uuid NOT NULL,
 preferred_name varchar(120),
 work_phone varchar(30), personal_phone varchar(30), work_email varchar(160), personal_email varchar(160),
 address_line varchar(200), city varchar(80), region varchar(80), country varchar(80),
 emergency_name varchar(120), emergency_relationship varchar(60), emergency_phone varchar(30),
 languages text[] NOT NULL DEFAULT '{}' CHECK(cardinality(languages)<=10),
 consultation_points text[] NOT NULL DEFAULT '{}' CHECK(cardinality(consultation_points)<=10),
 updated_by uuid NOT NULL, updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 version bigint NOT NULL CHECK(version>=1),
 PRIMARY KEY(cell_id,facility_id,staff_id),
 FOREIGN KEY(cell_id,facility_id,staff_id) REFERENCES medicuria_hr.staff(cell_id,facility_id,id));

CREATE TABLE medicuria_hr.staff_credentials(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, staff_id uuid NOT NULL,
 kind varchar(14) NOT NULL CHECK(kind IN ('LICENCE','REGISTRATION','CERTIFICATE','QUALIFICATION','SPECIALITY')),
 title varchar(160) NOT NULL CHECK(length(btrim(title))>0),
 number varchar(80), issuer varchar(160), issued_on date, expires_on date,
 document_ref varchar(120),                                     -- where the original is filed; never a file
 status varchar(10) NOT NULL CHECK(status IN ('PENDING','VERIFIED','REJECTED','WITHDRAWN')),
 entered_by uuid NOT NULL, entered_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 decided_by uuid, decided_at timestamptz, decision_note varchar(300),
 withdrawn_at timestamptz,
 version bigint NOT NULL CHECK(version>=1),
 UNIQUE(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,staff_id) REFERENCES medicuria_hr.staff(cell_id,facility_id,id),
 CHECK(expires_on IS NULL OR issued_on IS NULL OR expires_on>=issued_on),
 CONSTRAINT credential_checker_independent CHECK(decided_by IS NULL OR decided_by<>entered_by),
 CONSTRAINT credential_verified_by_someone CHECK(status NOT IN ('VERIFIED','REJECTED') OR decided_by IS NOT NULL));
CREATE INDEX staff_credentials_owner ON medicuria_hr.staff_credentials(cell_id,facility_id,staff_id,kind);
CREATE INDEX staff_credentials_pending ON medicuria_hr.staff_credentials(cell_id,facility_id,entered_at) WHERE status='PENDING';

-- session-bound maker-checker, as in V002: the service principal can neither forge the maker nor the checker, nor edit what was entered
CREATE TRIGGER credential_maker_checker BEFORE INSERT OR UPDATE ON medicuria_hr.staff_credentials
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.bind_maker_checker('entered_by','decided_by');
CREATE FUNCTION medicuria_hr.protect_staff_credential() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'PENDING' THEN RAISE EXCEPTION 'm24_invalid_transition: a credential starts PENDING' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm24_immutable_record: credentials are never deleted' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF (NEW.id,NEW.cell_id,NEW.facility_id,NEW.staff_id,NEW.kind,NEW.title,NEW.number,NEW.issuer,NEW.issued_on,NEW.expires_on,NEW.document_ref,NEW.entered_by,NEW.entered_at)
    IS DISTINCT FROM (OLD.id,OLD.cell_id,OLD.facility_id,OLD.staff_id,OLD.kind,OLD.title,OLD.number,OLD.issuer,OLD.issued_on,OLD.expires_on,OLD.document_ref,OLD.entered_by,OLD.entered_at)
 THEN RAISE EXCEPTION 'm24_immutable_record: entered credential content is immutable' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.status<>OLD.status AND NOT ((OLD.status='PENDING' AND NEW.status IN ('VERIFIED','REJECTED','WITHDRAWN'))
     OR (OLD.status IN ('VERIFIED','REJECTED') AND NEW.status='WITHDRAWN'))
 THEN RAISE EXCEPTION 'm24_invalid_transition: credential % -> %',OLD.status,NEW.status USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER credential_protect BEFORE INSERT OR UPDATE OR DELETE ON medicuria_hr.staff_credentials
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.protect_staff_credential();

DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['account_link_requests','staff_profiles','staff_credentials'] LOOP
  EXECUTE format('ALTER TABLE medicuria_hr.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_hr.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_hr.%I FROM PUBLIC',rel);
  EXECUTE format('CREATE POLICY hr_scoped_access ON medicuria_hr.%I FOR ALL TO medicuria_hr_runtime '||
   'USING (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE ON medicuria_hr.%I TO medicuria_hr_runtime',rel);
 END LOOP;
END $rls$;

-- The signed-in person's own staff record, including a CONFIDENTIAL one (they may always see themselves). It takes no argument:
-- the account is the transaction's authenticated actor and the scope is the transaction's cell and facility (as gate_employee, V004).
CREATE FUNCTION medicuria_hr.self_staff()
 RETURNS TABLE(id uuid,staff_number varchar,given_name varchar,family_name varchar,status varchar,department_id uuid,position_id uuid,hire_date date,termination_date date)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $self$
  SELECT s.id,s.staff_number,s.given_name,s.family_name,s.status,s.department_id,s.position_id,s.hire_date,s.termination_date
  FROM medicuria_hr.staff s
  WHERE s.cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid
   AND s.facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid
   AND medicuria_hr.session_actor() IS NOT NULL AND s.user_ref=medicuria_hr.session_actor() AND s.status<>'TERMINATED'
  LIMIT 2
 $self$;
REVOKE ALL ON FUNCTION medicuria_hr.self_staff() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_hr.self_staff() TO medicuria_hr_runtime;
REVOKE ALL ON FUNCTION medicuria_hr.protect_staff_credential() FROM PUBLIC;

SELECT medicuria_hr_fence.m39_attach_cell_write_fence();
COMMIT;
