-- Optional. Two-person registration of the M24 gate witness (medicuria_hr.gate_authorities). Apply to medicuria_hr after hr-payroll-core V004,
-- as medicuria_hr_migrator (the owner of that table). See docs/deployment/M24_GATE_ATTENDANCE.md and ../M33_AUTHORITY_COMMISSIONING.md.
-- A DBA first creates medicuria_hr_commissioner NOLOGIN NOINHERIT with no elevated attributes, and one personal NOINHERIT login per
-- operator that has only that role WITH ADMIN FALSE, INHERIT FALSE, SET TRUE. Nothing is seeded.
BEGIN;
DO $guard$ BEGIN
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='medicuria_hr_commissioner'
  AND NOT (rolcanlogin OR rolinherit OR rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication)) THEN
  RAISE EXCEPTION 'restricted role medicuria_hr_commissioner required'; END IF;
 -- The table has FORCE RLS and only a runtime read policy, so the owner must be the migrator, which has BYPASSRLS.
 IF NOT EXISTS(SELECT FROM pg_class c JOIN pg_roles r ON r.oid=c.relowner WHERE c.oid='medicuria_hr.gate_authorities'::regclass
  AND r.rolname=current_user AND (r.rolbypassrls OR r.rolsuper)) THEN
  RAISE EXCEPTION 'apply as the BYPASSRLS owner of medicuria_hr.gate_authorities'; END IF;
END $guard$;
CREATE SCHEMA IF NOT EXISTS medicuria_hr_commissioning;
REVOKE ALL ON SCHEMA medicuria_hr_commissioning FROM PUBLIC;
-- Never changed except for the one decision, never deleted: this table is also the audit record.
CREATE TABLE IF NOT EXISTS medicuria_hr_commissioning.gate_proposals(
 proposal_id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 witness_origin text NOT NULL CHECK(witness_origin ~ '^https://[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?(:[1-9][0-9]{1,4})?$'),
 -- base64 of an Ed25519 X.509 SubjectPublicKeyInfo: 12 fixed bytes and the 32-byte key
 signing_public_key text NOT NULL CHECK(signing_public_key ~ '^MCowBQYDK2VwAyEA[A-Za-z0-9+/]{43}=$'),
 reason varchar(500) NOT NULL CHECK(length(btrim(reason))>=5),
 proposed_login name NOT NULL, proposed_person varchar(120) NOT NULL CHECK(length(btrim(proposed_person))>=3),
 proposed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 status varchar(10) NOT NULL DEFAULT 'PENDING' CHECK(status IN('PENDING','CONFIRMED','REJECTED')),
 decided_login name, decided_person varchar(120), decided_at timestamptz,
 CHECK((status='PENDING')=(decided_login IS NULL AND decided_person IS NULL AND decided_at IS NULL)),
 CHECK(status<>'CONFIRMED' OR (decided_login<>proposed_login AND lower(btrim(decided_person))<>lower(btrim(proposed_person)))));
CREATE OR REPLACE FUNCTION medicuria_hr_commissioning.guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP<>'UPDATE' THEN RAISE EXCEPTION 'deletion forbidden'; END IF;
 IF OLD.status<>'PENDING' OR to_jsonb(NEW)-ARRAY['status','decided_login','decided_person','decided_at']
   IS DISTINCT FROM to_jsonb(OLD)-ARRAY['status','decided_login','decided_person','decided_at'] THEN
  RAISE EXCEPTION 'COMMISSIONING_FINAL' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER guard_update BEFORE UPDATE ON medicuria_hr_commissioning.gate_proposals
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr_commissioning.guard();
CREATE OR REPLACE TRIGGER guard_delete BEFORE DELETE OR TRUNCATE ON medicuria_hr_commissioning.gate_proposals
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_hr_commissioning.guard();
ALTER TABLE medicuria_hr_commissioning.gate_proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_hr_commissioning.gate_proposals FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS scope ON medicuria_hr_commissioning.gate_proposals;
CREATE POLICY scope ON medicuria_hr_commissioning.gate_proposals FOR SELECT TO medicuria_hr_commissioner
 USING(cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);

-- Both functions work only inside the cell and facility that the operator set for the transaction.
CREATE OR REPLACE FUNCTION medicuria_hr_commissioning.propose_gate(p_id uuid,p_origin text,p_key text,p_reason text,p_person text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_cell uuid:=NULLIF(current_setting('medicuria.cell',true),'')::uuid; v_fac uuid:=NULLIF(current_setting('medicuria.facility',true),'')::uuid;
BEGIN
 INSERT INTO medicuria_hr_commissioning.gate_proposals(proposal_id,cell_id,facility_id,witness_origin,signing_public_key,reason,proposed_login,proposed_person)
  VALUES(p_id,v_cell,v_fac,p_origin,p_key,p_reason,session_user,p_person);
 RETURN p_id;
END $$;
CREATE OR REPLACE FUNCTION medicuria_hr_commissioning.decide_gate(p_id uuid,p_confirm boolean,p_person text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c medicuria_hr_commissioning.gate_proposals; v_new text:=CASE WHEN p_confirm THEN 'CONFIRMED' ELSE 'REJECTED' END;
BEGIN
 IF p_confirm IS NULL OR p_person IS NULL OR length(btrim(p_person))<3 THEN RAISE EXCEPTION 'INVALID_DECISION' USING ERRCODE='23514'; END IF;
 SELECT * INTO c FROM medicuria_hr_commissioning.gate_proposals WHERE proposal_id=p_id
  AND cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'COMMISSIONING_NOT_FOUND' USING ERRCODE='P0002'; END IF;
 IF c.status<>'PENDING' THEN RAISE EXCEPTION 'COMMISSIONING_FINAL' USING ERRCODE='55000'; END IF;
 IF p_confirm THEN
  IF c.proposed_login=session_user OR lower(btrim(c.proposed_person))=lower(btrim(p_person)) THEN
   RAISE EXCEPTION 'SECOND_PERSON_REQUIRED' USING ERRCODE='42501'; END IF;
  IF c.proposed_at<clock_timestamp()-interval '24 hours' THEN RAISE EXCEPTION 'PROPOSAL_EXPIRED' USING ERRCODE='55000'; END IF;
  INSERT INTO medicuria_hr.gate_authorities(cell_id,facility_id,witness_origin,signing_public_key)
   VALUES(c.cell_id,c.facility_id,c.witness_origin,c.signing_public_key)
   ON CONFLICT(cell_id,facility_id) DO UPDATE SET witness_origin=EXCLUDED.witness_origin,signing_public_key=EXCLUDED.signing_public_key;
 END IF;
 UPDATE medicuria_hr_commissioning.gate_proposals SET status=v_new,decided_login=session_user,decided_person=p_person,decided_at=clock_timestamp() WHERE proposal_id=p_id;
 RETURN v_new;
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA medicuria_hr_commissioning FROM PUBLIC;
GRANT USAGE ON SCHEMA medicuria_hr_commissioning TO medicuria_hr_commissioner;
GRANT SELECT ON medicuria_hr_commissioning.gate_proposals TO medicuria_hr_commissioner;
GRANT EXECUTE ON FUNCTION medicuria_hr_commissioning.propose_gate(uuid,text,text,text,text),
 medicuria_hr_commissioning.decide_gate(uuid,boolean,text) TO medicuria_hr_commissioner;
COMMIT;
