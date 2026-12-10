-- M24 V502 (additive): visitor gate passes and the visitor blocklist.
--  * A pass is issued for one visitor for at most 24 hours and carries a random 8-character code (printed or shown as a QR).
--  * The gate attendant looks the code up, checks the visitor in and out; the attendant on each step is the transaction's
--    authenticated actor (bound here, so the service cannot record somebody else).
--  * A blocklist entry matches on the normalized name or the phone digits; removing one keeps the row (never deleted).
-- Personal values (name, phone) stay in these rows; audit and outbox carry ids and states only.
-- Version note: V501 is taken repo-wide by operations-core (facility images), so this is V502.
-- Apply with the DATABASE MIGRATION role after V366.
BEGIN;

CREATE TABLE medicuria_hr.visitor_passes(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 code char(8) NOT NULL CHECK(code ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$'),
 visitor_name varchar(120) NOT NULL CHECK(length(btrim(visitor_name))>0),
 name_key varchar(120) NOT NULL,
 phone varchar(30), phone_key varchar(30),
 patient_ref varchar(64), ward_label varchar(120),
 valid_from timestamptz NOT NULL, valid_until timestamptz NOT NULL,
 status varchar(11) NOT NULL CHECK(status IN ('ISSUED','CHECKED_IN','CHECKED_OUT','REVOKED')),
 issued_by uuid NOT NULL, issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 checked_in_by uuid, checked_in_at timestamptz,
 checked_out_by uuid, checked_out_at timestamptz,
 revoked_by uuid, revoked_at timestamptz, revoke_reason varchar(300),
 version bigint NOT NULL CHECK(version>=1),
 UNIQUE(cell_id,facility_id,id),
 UNIQUE(cell_id,facility_id,code),
 CONSTRAINT visitor_pass_window CHECK(valid_until>valid_from AND valid_until<=valid_from+interval '24 hours'),
 CONSTRAINT visitor_pass_in CHECK((status IN ('CHECKED_IN','CHECKED_OUT'))=(checked_in_at IS NOT NULL AND checked_in_by IS NOT NULL)),
 CONSTRAINT visitor_pass_out CHECK((status='CHECKED_OUT')=(checked_out_at IS NOT NULL AND checked_out_by IS NOT NULL)),
 CONSTRAINT visitor_pass_revoked CHECK((status='REVOKED')=(revoked_at IS NOT NULL AND revoked_by IS NOT NULL)));
CREATE INDEX visitor_passes_on_site ON medicuria_hr.visitor_passes(cell_id,facility_id,checked_in_at) WHERE status='CHECKED_IN';

CREATE TABLE medicuria_hr.visitor_blocks(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 name varchar(120), name_key varchar(120),
 phone varchar(30), phone_key varchar(30),
 reason varchar(300) NOT NULL CHECK(length(btrim(reason))>0),
 status varchar(7) NOT NULL CHECK(status IN ('ACTIVE','REMOVED')),
 blocked_by uuid NOT NULL, blocked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 removed_by uuid, removed_at timestamptz,
 version bigint NOT NULL CHECK(version>=1),
 UNIQUE(cell_id,facility_id,id),
 CONSTRAINT visitor_block_target CHECK(name_key IS NOT NULL OR phone_key IS NOT NULL),
 CONSTRAINT visitor_block_removed CHECK((status='REMOVED')=(removed_at IS NOT NULL AND removed_by IS NOT NULL)));
CREATE INDEX visitor_blocks_name ON medicuria_hr.visitor_blocks(cell_id,facility_id,name_key) WHERE status='ACTIVE';
CREATE INDEX visitor_blocks_phone ON medicuria_hr.visitor_blocks(cell_id,facility_id,phone_key) WHERE status='ACTIVE';

-- Lifecycle guard: content is immutable, only the forward transitions are allowed, nothing is deleted, and every actor
-- column written in this transaction is the authenticated session actor (V002 medicuria_hr.session_actor()).
CREATE FUNCTION medicuria_hr.protect_visitor_pass() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE who uuid := medicuria_hr.session_actor();
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm24_immutable_record: visitor passes are never deleted' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'ISSUED' OR NEW.issued_by IS DISTINCT FROM who THEN
   RAISE EXCEPTION 'm24_invalid_transition: a pass starts ISSUED by the session actor' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 IF (NEW.id,NEW.cell_id,NEW.facility_id,NEW.code,NEW.visitor_name,NEW.name_key,NEW.phone,NEW.phone_key,NEW.patient_ref,NEW.ward_label,NEW.valid_from,NEW.valid_until,NEW.issued_by,NEW.issued_at)
    IS DISTINCT FROM (OLD.id,OLD.cell_id,OLD.facility_id,OLD.code,OLD.visitor_name,OLD.name_key,OLD.phone,OLD.phone_key,OLD.patient_ref,OLD.ward_label,OLD.valid_from,OLD.valid_until,OLD.issued_by,OLD.issued_at)
 THEN RAISE EXCEPTION 'm24_immutable_record: issued pass content is immutable' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.status<>OLD.status AND NOT ((OLD.status='ISSUED' AND NEW.status IN ('CHECKED_IN','REVOKED')) OR (OLD.status='CHECKED_IN' AND NEW.status='CHECKED_OUT'))
 THEN RAISE EXCEPTION 'm24_invalid_transition: visitor pass % -> %',OLD.status,NEW.status USING ERRCODE='integrity_constraint_violation'; END IF;
 IF (NEW.checked_in_by IS DISTINCT FROM OLD.checked_in_by AND NEW.checked_in_by IS DISTINCT FROM who)
    OR (NEW.checked_out_by IS DISTINCT FROM OLD.checked_out_by AND NEW.checked_out_by IS DISTINCT FROM who)
    OR (NEW.revoked_by IS DISTINCT FROM OLD.revoked_by AND NEW.revoked_by IS DISTINCT FROM who)
 THEN RAISE EXCEPTION 'm24_actor_mismatch: the recorded actor must be the session actor' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER visitor_pass_protect BEFORE INSERT OR UPDATE OR DELETE ON medicuria_hr.visitor_passes
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.protect_visitor_pass();

CREATE FUNCTION medicuria_hr.protect_visitor_block() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE who uuid := medicuria_hr.session_actor();
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm24_immutable_record: blocklist entries are never deleted' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'ACTIVE' OR NEW.blocked_by IS DISTINCT FROM who THEN
   RAISE EXCEPTION 'm24_invalid_transition: a block starts ACTIVE by the session actor' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 IF (NEW.id,NEW.cell_id,NEW.facility_id,NEW.name,NEW.name_key,NEW.phone,NEW.phone_key,NEW.reason,NEW.blocked_by,NEW.blocked_at)
    IS DISTINCT FROM (OLD.id,OLD.cell_id,OLD.facility_id,OLD.name,OLD.name_key,OLD.phone,OLD.phone_key,OLD.reason,OLD.blocked_by,OLD.blocked_at)
 THEN RAISE EXCEPTION 'm24_immutable_record: block content is immutable' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.status<>OLD.status AND NOT (OLD.status='ACTIVE' AND NEW.status='REMOVED')
 THEN RAISE EXCEPTION 'm24_invalid_transition: visitor block % -> %',OLD.status,NEW.status USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.removed_by IS DISTINCT FROM OLD.removed_by AND NEW.removed_by IS DISTINCT FROM who
 THEN RAISE EXCEPTION 'm24_actor_mismatch: the recorded actor must be the session actor' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER visitor_block_protect BEFORE INSERT OR UPDATE OR DELETE ON medicuria_hr.visitor_blocks
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.protect_visitor_block();
REVOKE ALL ON FUNCTION medicuria_hr.protect_visitor_pass() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_hr.protect_visitor_block() FROM PUBLIC;

DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['visitor_passes','visitor_blocks'] LOOP
  EXECUTE format('ALTER TABLE medicuria_hr.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_hr.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_hr.%I FROM PUBLIC',rel);
  EXECUTE format('CREATE POLICY hr_scoped_access ON medicuria_hr.%I FOR ALL TO medicuria_hr_runtime '||
   'USING (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE ON medicuria_hr.%I TO medicuria_hr_runtime',rel);
 END LOOP;
END $rls$;

SELECT medicuria_hr_fence.m39_attach_cell_write_fence();
COMMIT;
