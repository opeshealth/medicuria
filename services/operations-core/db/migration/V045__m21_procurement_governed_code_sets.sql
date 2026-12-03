-- MEDICURIA V045 (M21 only, additive): urgency, department, delivery-need and payment-terms as GOVERNED CODE REFERENCES with
-- maker-checker, following V023. The vocabularies are hospital decisions: this migration ships NO codes and no default.
--   procurement_code_proposals    one immutable version of one code in one set: proposer = proposed_by
--   procurement_code_activations  activation of one version by a DIFFERENT actor (checker); versions of a code only move forward
--   procurement_code_audit        append-only audit trail written by triggers in the same transaction as the change
-- A code is in force when its highest ACTIVATED version has active=true. Rows can never be updated or deleted (trigger, any role).
BEGIN;
CREATE TABLE medicuria_operations.procurement_code_proposals(
 proposal_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 code_set varchar(16) NOT NULL CHECK(code_set IN('URGENCY','DEPARTMENT','DELIVERY_NEED','PAYMENT_TERMS')),
 code varchar(64) NOT NULL CHECK(code ~ '^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$'),
 version integer NOT NULL CHECK(version>=1),
 active boolean NOT NULL,
 label_en varchar(160),
 label_fr varchar(160),
 reason varchar(500) NOT NULL CHECK(length(btrim(reason))>0),
 proposed_by uuid NOT NULL,
 proposed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(NOT active OR (length(btrim(label_en))>0 AND length(btrim(label_fr))>0)),
 UNIQUE(cell_id,facility_id,code_set,code,version),
 UNIQUE(cell_id,facility_id,proposal_id)
);
CREATE TABLE medicuria_operations.procurement_code_activations(
 proposal_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 code_set varchar(16) NOT NULL,
 code varchar(64) NOT NULL,
 version integer NOT NULL,
 activated_by uuid NOT NULL,
 reason varchar(500) NOT NULL CHECK(length(btrim(reason))>0),
 activated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,code_set,code,version),
 FOREIGN KEY(cell_id,facility_id,proposal_id) REFERENCES medicuria_operations.procurement_code_proposals(cell_id,facility_id,proposal_id)
);
CREATE TABLE medicuria_operations.procurement_code_audit(
 audit_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 proposal_id uuid NOT NULL,
 code_set varchar(16) NOT NULL, code varchar(64) NOT NULL, version integer NOT NULL,
 event varchar(12) NOT NULL CHECK(event IN('PROPOSED','ACTIVATED')),
 active boolean NOT NULL,
 reason varchar(500) NOT NULL,
 actor_id uuid NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE FUNCTION medicuria_operations.m21_code_immutable() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 RAISE EXCEPTION 'm21_code_immutable' USING ERRCODE='23514';
END $f$;
CREATE FUNCTION medicuria_operations.m21_code_activation_check() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE p record;
BEGIN
 SELECT * INTO p FROM medicuria_operations.procurement_code_proposals
  WHERE proposal_id=NEW.proposal_id AND cell_id=NEW.cell_id AND facility_id=NEW.facility_id;
 IF NOT FOUND OR p.version<>NEW.version OR p.code_set<>NEW.code_set OR p.code<>NEW.code THEN
  RAISE EXCEPTION 'm21_code_not_found' USING ERRCODE='23514';
 END IF;
 IF NEW.activated_by=p.proposed_by THEN
  RAISE EXCEPTION 'm21_code_maker_checker' USING ERRCODE='23514';
 END IF;
 IF EXISTS(SELECT 1 FROM medicuria_operations.procurement_code_activations a
   WHERE a.cell_id=NEW.cell_id AND a.facility_id=NEW.facility_id AND a.code_set=NEW.code_set AND a.code=NEW.code AND a.version>=NEW.version) THEN
  RAISE EXCEPTION 'm21_code_version_order' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE FUNCTION medicuria_operations.m21_code_audit_proposed() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 INSERT INTO medicuria_operations.procurement_code_audit(audit_id,cell_id,facility_id,proposal_id,code_set,code,version,event,active,reason,actor_id)
 VALUES(gen_random_uuid(),NEW.cell_id,NEW.facility_id,NEW.proposal_id,NEW.code_set,NEW.code,NEW.version,'PROPOSED',NEW.active,NEW.reason,NEW.proposed_by);
 RETURN NEW;
END $f$;
CREATE FUNCTION medicuria_operations.m21_code_audit_activated() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 INSERT INTO medicuria_operations.procurement_code_audit(audit_id,cell_id,facility_id,proposal_id,code_set,code,version,event,active,reason,actor_id)
 SELECT gen_random_uuid(),NEW.cell_id,NEW.facility_id,NEW.proposal_id,NEW.code_set,NEW.code,NEW.version,'ACTIVATED',p.active,NEW.reason,NEW.activated_by
 FROM medicuria_operations.procurement_code_proposals p WHERE p.proposal_id=NEW.proposal_id AND p.cell_id=NEW.cell_id AND p.facility_id=NEW.facility_id;
 RETURN NEW;
END $f$;
CREATE TRIGGER m21_code_activation_check BEFORE INSERT ON medicuria_operations.procurement_code_activations
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m21_code_activation_check();
CREATE TRIGGER m21_code_audit_proposed AFTER INSERT ON medicuria_operations.procurement_code_proposals
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m21_code_audit_proposed();
CREATE TRIGGER m21_code_audit_activated AFTER INSERT ON medicuria_operations.procurement_code_activations
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m21_code_audit_activated();
CREATE TRIGGER m21_code_proposal_immutable BEFORE UPDATE OR DELETE ON medicuria_operations.procurement_code_proposals
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m21_code_immutable();
CREATE TRIGGER m21_code_activation_immutable BEFORE UPDATE OR DELETE ON medicuria_operations.procurement_code_activations
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m21_code_immutable();
CREATE TRIGGER m21_code_audit_immutable BEFORE UPDATE OR DELETE ON medicuria_operations.procurement_code_audit
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m21_code_immutable();
DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['procurement_code_proposals','procurement_code_activations','procurement_code_audit']
 LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',rel);
  EXECUTE format(
   'CREATE POLICY operations_scoped_m21 ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime ' ||
   'USING (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND ' ||
   'facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) ' ||
   'WITH CHECK (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND ' ||
   'facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
  EXECUTE format('GRANT SELECT,INSERT ON medicuria_operations.%I TO medicuria_operations_runtime',rel);
 END LOOP;
END $rls$;
COMMIT;
