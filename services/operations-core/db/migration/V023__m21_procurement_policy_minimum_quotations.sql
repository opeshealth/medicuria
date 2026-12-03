-- MEDICURIA V023 (M21 only, additive): hospital procurement policy as GOVERNED CONFIGURATION with maker-checker.
-- min_quotes is a hospital policy value, not an engineering constant. NULL (or no ACTIVATED version) means
-- "minimum quotation count not enforced". No default value is shipped.
--   procurement_policy             proposals (immutable, append-only): proposer = set_by
--   procurement_policy_activations activation of one proposal by a DIFFERENT actor (checker); activated versions only move forward
--   procurement_policy_audit       append-only audit trail written by triggers in the same transaction as the change
-- The version in force is the highest ACTIVATED version. Rows can never be updated or deleted (trigger, any role).
BEGIN;
CREATE TABLE medicuria_operations.procurement_policy(
 policy_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 version integer NOT NULL CHECK(version>=1),
 min_quotes integer CHECK(min_quotes IS NULL OR (min_quotes>=1 AND min_quotes<=20)),
 reason varchar(500) NOT NULL CHECK(length(btrim(reason))>0),
 set_by uuid NOT NULL,
 set_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,version),
 UNIQUE(cell_id,facility_id,policy_id)
);
CREATE TABLE medicuria_operations.procurement_policy_activations(
 policy_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 version integer NOT NULL,
 activated_by uuid NOT NULL,
 reason varchar(500) NOT NULL CHECK(length(btrim(reason))>0),
 activated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,version),
 FOREIGN KEY(cell_id,facility_id,policy_id) REFERENCES medicuria_operations.procurement_policy(cell_id,facility_id,policy_id)
);
CREATE TABLE medicuria_operations.procurement_policy_audit(
 audit_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 policy_id uuid NOT NULL, version integer NOT NULL,
 event varchar(12) NOT NULL CHECK(event IN('PROPOSED','ACTIVATED')),
 min_quotes integer, reason varchar(500) NOT NULL,
 actor_id uuid NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE FUNCTION medicuria_operations.m21_policy_immutable() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 RAISE EXCEPTION 'm21_policy_immutable' USING ERRCODE='23514';
END $f$;
CREATE FUNCTION medicuria_operations.m21_policy_activation_check() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE p record;
BEGIN
 SELECT * INTO p FROM medicuria_operations.procurement_policy
  WHERE policy_id=NEW.policy_id AND cell_id=NEW.cell_id AND facility_id=NEW.facility_id;
 IF NOT FOUND OR p.version<>NEW.version THEN
  RAISE EXCEPTION 'm21_policy_not_found' USING ERRCODE='23514';
 END IF;
 IF NEW.activated_by=p.set_by THEN
  RAISE EXCEPTION 'm21_policy_maker_checker' USING ERRCODE='23514';
 END IF;
 IF EXISTS(SELECT 1 FROM medicuria_operations.procurement_policy_activations a
   WHERE a.cell_id=NEW.cell_id AND a.facility_id=NEW.facility_id AND a.version>=NEW.version) THEN
  RAISE EXCEPTION 'm21_policy_version_order' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE FUNCTION medicuria_operations.m21_policy_audit_proposed() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 INSERT INTO medicuria_operations.procurement_policy_audit(audit_id,cell_id,facility_id,policy_id,version,event,min_quotes,reason,actor_id)
 VALUES(gen_random_uuid(),NEW.cell_id,NEW.facility_id,NEW.policy_id,NEW.version,'PROPOSED',NEW.min_quotes,NEW.reason,NEW.set_by);
 RETURN NEW;
END $f$;
CREATE FUNCTION medicuria_operations.m21_policy_audit_activated() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 INSERT INTO medicuria_operations.procurement_policy_audit(audit_id,cell_id,facility_id,policy_id,version,event,min_quotes,reason,actor_id)
 SELECT gen_random_uuid(),NEW.cell_id,NEW.facility_id,NEW.policy_id,NEW.version,'ACTIVATED',p.min_quotes,NEW.reason,NEW.activated_by
 FROM medicuria_operations.procurement_policy p WHERE p.policy_id=NEW.policy_id AND p.cell_id=NEW.cell_id AND p.facility_id=NEW.facility_id;
 RETURN NEW;
END $f$;
CREATE TRIGGER m21_policy_activation_check BEFORE INSERT ON medicuria_operations.procurement_policy_activations
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m21_policy_activation_check();
CREATE TRIGGER m21_policy_audit_proposed AFTER INSERT ON medicuria_operations.procurement_policy
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m21_policy_audit_proposed();
CREATE TRIGGER m21_policy_audit_activated AFTER INSERT ON medicuria_operations.procurement_policy_activations
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m21_policy_audit_activated();
CREATE TRIGGER m21_policy_immutable BEFORE UPDATE OR DELETE ON medicuria_operations.procurement_policy
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m21_policy_immutable();
CREATE TRIGGER m21_policy_act_immutable BEFORE UPDATE OR DELETE ON medicuria_operations.procurement_policy_activations
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m21_policy_immutable();
CREATE TRIGGER m21_policy_audit_immutable BEFORE UPDATE OR DELETE ON medicuria_operations.procurement_policy_audit
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m21_policy_immutable();
DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['procurement_policy','procurement_policy_activations','procurement_policy_audit']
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
