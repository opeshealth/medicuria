-- MEDICURIA M13 V1582 (additive): whether a second person is needed in the pharmacy is a setting of the hospital. YES as shipped: nothing changes until it is changed.
-- A hospital with one pharmacist could never finish a delivery, a count, a list of reasons or a problem: the database asked for somebody else every time.
-- Five rules, each on its own: STOCK (movements, moves between places, counts, a batch out of quarantine), SETTINGS (the pharmacy's own rules and lists of
-- reasons), PROBLEMS (what really happened to a supply, and closing a supply), SUPPLIER (claims to a supplier and the supplier's answer),
-- REFERENCE (the facts of a medicine, its interactions and its substitutes).
-- The checks of V001, V002, V003, V010, V011, V014 and V566 stay. They read the rule in force, which a trigger STAMPS on the row when the second step is written
-- (single_person_allowed); the application cannot choose the stamp. A row decided before this file has no stamp and keeps the check as it was.
-- NEVER one person, whatever the setting says:
--  * a stock step on a medicine that is controlled, or was controlled at any time here: a rule taken out of use does not make it an ordinary medicine;
--  * any change to the control rule of a medicine that was controlled here, and taking such a rule out of use (control_rule_retirements);
--  * switching one of the five rules off: one person asks with a reason, another one agrees (second_person_requests). Switching it on again needs one.
-- One medicine can have several codes, and this schema holds no medicines list. The service writes the codes of the medicine (medicine_code_checks) in the same
-- transaction, after it looked up the fixed controlled names; without that line of this very transaction the database lets nobody act alone, and it looks for
-- control rules under every one of those codes. The witness at the hand-over (V568) is not touched.
-- The runtime grants and the scope policy of the new table are in R012. Undo: undo/U1582__m13_second_person_is_a_setting.sql. To ask for two people again,
-- save the setting; the undo file is not needed for that.
BEGIN;
-- Append only: each change is a new version with its reason, its author and its command. No row: a second person is needed.
CREATE TABLE medicuria_pharmacy.second_person_rules(
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 rule varchar(10) NOT NULL CHECK(rule IN ('STOCK','SETTINGS','PROBLEMS','SUPPLIER','REFERENCE')),
 version bigint NOT NULL CHECK(version >= 1),
 required boolean NOT NULL,
 reason varchar(300) NOT NULL CHECK(char_length(btrim(reason)) BETWEEN 5 AND 300),
 changed_by uuid NOT NULL,
 command_id uuid NOT NULL,
 changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 request_id uuid,
 PRIMARY KEY(cell_id,facility_id,rule,version),
 CHECK(required OR request_id IS NOT NULL)
);
-- A wish to switch a rule off, and the answer of another person. The person who asked may only take it back (approved = false).
CREATE TABLE medicuria_pharmacy.second_person_requests(
 request_id uuid NOT NULL,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 rule varchar(10) NOT NULL CHECK(rule IN ('STOCK','SETTINGS','PROBLEMS','SUPPLIER','REFERENCE')),
 base_version bigint NOT NULL CHECK(base_version >= 0),
 reason varchar(300) NOT NULL CHECK(char_length(btrim(reason)) BETWEEN 5 AND 300),
 requested_by uuid NOT NULL,
 requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 command_id uuid NOT NULL,
 approved boolean,
 decided_by uuid,
 decided_at timestamptz,
 PRIMARY KEY(cell_id,facility_id,request_id),
 CHECK((approved IS NULL) = (decided_by IS NULL) AND (approved IS NULL) = (decided_at IS NULL)),
 CONSTRAINT second_person_request_two_people CHECK(approved IS NOT TRUE OR decided_by <> requested_by)
);
CREATE UNIQUE INDEX second_person_request_one_open ON medicuria_pharmacy.second_person_requests(cell_id,facility_id,rule) WHERE approved IS NULL;
CREATE UNIQUE INDEX second_person_rule_one_request ON medicuria_pharmacy.second_person_rules(cell_id,facility_id,request_id) WHERE request_id IS NOT NULL;
ALTER TABLE medicuria_pharmacy.second_person_rules ADD FOREIGN KEY(cell_id,facility_id,request_id) REFERENCES medicuria_pharmacy.second_person_requests(cell_id,facility_id,request_id);
CREATE FUNCTION medicuria_pharmacy.guard_second_person_request() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'a request is never deleted' USING ERRCODE = '42501'; END IF;
 IF OLD.approved IS NOT NULL OR NEW.approved IS NULL
  OR (NEW.request_id,NEW.cell_id,NEW.facility_id,NEW.rule,NEW.base_version,NEW.reason,NEW.requested_by,NEW.requested_at,NEW.command_id)
   IS DISTINCT FROM (OLD.request_id,OLD.cell_id,OLD.facility_id,OLD.rule,OLD.base_version,OLD.reason,OLD.requested_by,OLD.requested_at,OLD.command_id) THEN
  RAISE EXCEPTION 'a request is answered once and never changed' USING ERRCODE = '42501';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER second_person_requests_guard BEFORE UPDATE OR DELETE ON medicuria_pharmacy.second_person_requests
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.guard_second_person_request();
CREATE FUNCTION medicuria_pharmacy.guard_second_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE latest bigint;
BEGIN
 SELECT max(version) INTO latest FROM medicuria_pharmacy.second_person_rules
  WHERE cell_id = NEW.cell_id AND facility_id = NEW.facility_id AND rule = NEW.rule;
 IF NEW.version <> coalesce(latest,0) + 1 THEN RAISE EXCEPTION 'the versions of a second-person rule follow each other' USING ERRCODE = '23514'; END IF;
 IF NOT NEW.required AND NOT EXISTS(SELECT 1 FROM medicuria_pharmacy.second_person_requests q WHERE q.cell_id = NEW.cell_id AND q.facility_id = NEW.facility_id
   AND q.request_id = NEW.request_id AND q.rule = NEW.rule AND q.base_version = NEW.version - 1 AND q.approved AND q.decided_by = NEW.changed_by) THEN
  RAISE EXCEPTION 'switching a second person off needs two people' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER second_person_rules_guard BEFORE INSERT ON medicuria_pharmacy.second_person_rules
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.guard_second_person_rule();
CREATE TRIGGER second_person_rules_append_only BEFORE UPDATE OR DELETE ON medicuria_pharmacy.second_person_rules
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.forbid_mutation();

-- The rule in force at this hospital: the newest version, else yes.
CREATE FUNCTION medicuria_pharmacy.second_person_required(c uuid,f uuid,r text) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT coalesce((SELECT s.required FROM medicuria_pharmacy.second_person_rules s
  WHERE s.cell_id = c AND s.facility_id = f AND s.rule = r ORDER BY s.version DESC LIMIT 1),true)
$f$;
-- Every code of one medicine, as the medicines list gave them when one person acted alone. Written by the service only after no name of the medicine was on the
-- fixed controlled list. Append only.
CREATE TABLE medicuria_pharmacy.medicine_code_checks(
 check_id uuid NOT NULL,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 product_code varchar(80) NOT NULL,
 codes text[] NOT NULL CHECK(product_code = ANY(codes) AND array_position(codes,NULL) IS NULL),
 checked_by uuid NOT NULL,
 checked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 written_in xid8 NOT NULL DEFAULT pg_current_xact_id() CHECK(written_in IS NOT NULL),
 PRIMARY KEY(cell_id,facility_id,check_id)
);
CREATE INDEX medicine_code_checks_code ON medicuria_pharmacy.medicine_code_checks(cell_id,facility_id,product_code);
CREATE FUNCTION medicuria_pharmacy.stamp_code_check() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN NEW.written_in := pg_current_xact_id(); RETURN NEW; END $f$;
CREATE TRIGGER medicine_code_checks_stamp BEFORE INSERT ON medicuria_pharmacy.medicine_code_checks FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.stamp_code_check();
CREATE TRIGGER medicine_code_checks_append_only BEFORE UPDATE OR DELETE ON medicuria_pharmacy.medicine_code_checks
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.forbid_mutation();
-- Whether one of these codes has, or ever had, a rule in use that says "controlled".
CREATE FUNCTION medicuria_pharmacy.ever_controlled(c uuid,f uuid,k text[]) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT EXISTS(SELECT 1 FROM medicuria_pharmacy.governed_config_versions g WHERE g.cell_id = c AND g.facility_id = f AND g.kind = 'PRODUCT_CONTROL'
  AND g.config_key = ANY(k) AND g.status IN ('ACTIVE','RETIRED') AND g.body->>'controlled' = 'true')
$f$;
-- Two people, unless the codes of this medicine were checked in this very transaction and no code ever written for it has or had such a rule.
CREATE FUNCTION medicuria_pharmacy.medicine_needs_two(c uuid,f uuid,code text) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT coalesce(NOT bool_or(k.written_in = pg_current_xact_id_if_assigned()) OR bool_or(medicuria_pharmacy.ever_controlled(c,f,k.codes)),true)
  FROM medicuria_pharmacy.medicine_code_checks k WHERE k.cell_id = c AND k.facility_id = f AND k.product_code = code
$f$;
CREATE FUNCTION medicuria_pharmacy.batch_needs_two(c uuid,f uuid,b uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT coalesce((SELECT medicuria_pharmacy.medicine_needs_two(c,f,x.product_code) FROM medicuria_pharmacy.batches x
  WHERE x.cell_id = c AND x.facility_id = f AND x.batch_id = b),true)
$f$;

-- Taking a "controlled" rule out of use: one person asks with a reason, another one does it. Append only; one request for a version.
CREATE TABLE medicuria_pharmacy.control_rule_retirements(
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 config_id uuid NOT NULL,
 requested_by uuid NOT NULL,
 requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 command_id uuid NOT NULL,
 PRIMARY KEY(cell_id,facility_id,config_id),
 FOREIGN KEY(cell_id,facility_id,config_id) REFERENCES medicuria_pharmacy.governed_config_versions(cell_id,facility_id,config_id)
);
CREATE TRIGGER control_rule_retirements_append_only BEFORE UPDATE OR DELETE ON medicuria_pharmacy.control_rule_retirements
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.forbid_mutation();
-- Checked at the end of the transaction, because a new version retires the old one before it is in force itself.
CREATE FUNCTION medicuria_pharmacy.guard_control_rule_retirement() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_pharmacy.control_rule_retirements r WHERE r.cell_id = NEW.cell_id AND r.facility_id = NEW.facility_id
   AND r.config_id = NEW.config_id AND r.requested_by <> NEW.retired_by)
  OR EXISTS(SELECT 1 FROM medicuria_pharmacy.governed_config_versions n WHERE n.cell_id = NEW.cell_id AND n.facility_id = NEW.facility_id AND n.kind = NEW.kind
   AND n.config_key = NEW.config_key AND n.status = 'ACTIVE' AND n.reviewed_by <> n.proposed_by) THEN RETURN NULL; END IF;
 RAISE EXCEPTION 'the control rule of a medicine is taken out of use by two people' USING ERRCODE = '23514';
END $f$;
CREATE CONSTRAINT TRIGGER control_rule_retired_by_two AFTER UPDATE ON medicuria_pharmacy.governed_config_versions DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW WHEN (OLD.status = 'ACTIVE' AND NEW.status = 'RETIRED' AND NEW.kind = 'PRODUCT_CONTROL' AND NEW.body->>'controlled' = 'true')
 EXECUTE FUNCTION medicuria_pharmacy.guard_control_rule_retirement();

ALTER TABLE medicuria_pharmacy.governed_config_versions ADD COLUMN single_person_allowed boolean;
ALTER TABLE medicuria_pharmacy.batches ADD COLUMN single_person_allowed boolean;
ALTER TABLE medicuria_pharmacy.movement_requests ADD COLUMN single_person_allowed boolean;
ALTER TABLE medicuria_pharmacy.stock_transfers ADD COLUMN single_person_allowed boolean;
ALTER TABLE medicuria_pharmacy.stock_counts ADD COLUMN single_person_allowed boolean;
ALTER TABLE medicuria_pharmacy.dispense_exceptions ADD COLUMN single_person_allowed boolean;
ALTER TABLE medicuria_pharmacy.dispenses ADD COLUMN single_person_allowed boolean;
ALTER TABLE medicuria_pharmacy.supplier_claims ADD COLUMN single_person_allowed boolean;
ALTER TABLE medicuria_pharmacy.medicine_reference ADD COLUMN single_person_allowed boolean;
ALTER TABLE medicuria_pharmacy.medicine_relations ADD COLUMN single_person_allowed boolean;
ALTER TABLE medicuria_pharmacy.supplier_credits ADD COLUMN single_person_allowed boolean;

-- TG_ARGV[0]: the rule. TG_ARGV[1]: the column with the person of the second step. The stamp is written with that person, and kept afterwards.
CREATE FUNCTION medicuria_pharmacy.stamp_single_person() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE n jsonb := to_jsonb(NEW); who text := n->>TG_ARGV[1]; controlled boolean := false;
BEGIN
 IF who IS NULL THEN NEW.single_person_allowed := NULL; RETURN NEW; END IF;
 IF TG_OP = 'UPDATE' THEN
  IF to_jsonb(OLD)->>TG_ARGV[1] = who THEN NEW.single_person_allowed := OLD.single_person_allowed; RETURN NEW; END IF;
 END IF;
 CASE TG_TABLE_NAME
  WHEN 'governed_config_versions' THEN
   controlled := n->>'kind' = 'PRODUCT_CONTROL' AND medicuria_pharmacy.medicine_needs_two(NEW.cell_id,NEW.facility_id,n->>'config_key');
  WHEN 'batches','movement_requests','stock_transfers' THEN
   controlled := medicuria_pharmacy.batch_needs_two(NEW.cell_id,NEW.facility_id,(n->>'batch_id')::uuid);
  WHEN 'stock_counts' THEN
   SELECT coalesce(bool_or(medicuria_pharmacy.batch_needs_two(l.cell_id,l.facility_id,l.batch_id)),false) INTO controlled
    FROM medicuria_pharmacy.stock_count_lines l
    WHERE l.cell_id = NEW.cell_id AND l.facility_id = NEW.facility_id AND l.count_id = (n->>'count_id')::uuid;
  WHEN 'dispenses','dispense_exceptions' THEN
   SELECT coalesce(bool_or(d.controlled_by_name OR d.witness_required OR medicuria_pharmacy.batch_needs_two(d.cell_id,d.facility_id,d.batch_id)
     OR EXISTS(SELECT 1 FROM medicuria_pharmacy.governed_config_versions g WHERE g.cell_id = d.cell_id AND g.facility_id = d.facility_id
      AND g.config_id = d.control_config_id AND g.body->>'controlled' = 'true')),true) INTO controlled
    FROM medicuria_pharmacy.dispenses d
    WHERE d.cell_id = NEW.cell_id AND d.facility_id = NEW.facility_id AND d.dispense_id = (n->>'dispense_id')::uuid;
  ELSE NULL;
 END CASE;
 NEW.single_person_allowed := NOT controlled AND NOT medicuria_pharmacy.second_person_required(NEW.cell_id,NEW.facility_id,TG_ARGV[0]);
 RETURN NEW;
END $f$;

-- The checks have generated names: each is found by what it says, and the file stops if it is not there exactly once.
DO $d$
DECLARE t record; names text[];
BEGIN
 FOR t IN SELECT * FROM (VALUES
  ('governed_config_versions','SETTINGS','reviewed_by','proposed_by'),
  ('batches','STOCK','quarantine_released_by','quarantined_by'),
  ('movement_requests','STOCK','decided_by','proposed_by'),
  ('stock_transfers','STOCK','decided_by','proposed_by'),
  ('stock_counts','STOCK','decided_by','started_by'),
  ('dispense_exceptions','PROBLEMS','resolved_by','proposed_by'),
  ('dispenses','PROBLEMS','reconciled_by','handed_over_by'),
  ('medicine_reference','REFERENCE','decided_by','proposed_by'),
  ('medicine_relations','REFERENCE','decided_by','proposed_by'),
  ('supplier_claims','SUPPLIER','decided_by','proposed_by')) AS v(tbl,rule,second,first) LOOP
  SELECT array_agg(conname::text) INTO names FROM pg_constraint
   WHERE conrelid = ('medicuria_pharmacy.'||t.tbl)::regclass AND contype = 'c'
    AND position(t.second||' <> '||t.first IN pg_get_constraintdef(oid)) > 0;
  IF names IS NULL OR cardinality(names) <> 1 THEN RAISE EXCEPTION 'expected one two-person check on %, found %',t.tbl,names; END IF;
  EXECUTE format('ALTER TABLE medicuria_pharmacy.%I DROP CONSTRAINT %I',t.tbl,names[1]);
  EXECUTE format('ALTER TABLE medicuria_pharmacy.%I ADD CONSTRAINT %I CHECK(%I IS NULL OR %I IS NULL OR %I <> %I OR single_person_allowed IS TRUE)',
   t.tbl,t.tbl||'_second_person',t.second,t.first,t.second,t.first);
  EXECUTE format('CREATE TRIGGER a_second_person_stamp BEFORE INSERT OR UPDATE ON medicuria_pharmacy.%I FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.stamp_single_person(%L,%L)',
   t.tbl,t.rule,t.second);
 END LOOP;
END $d$;

-- V566's body; the proposer may write the supplier's answer when the hospital says one person is enough, and the rule in force is stamped on the answer.
CREATE OR REPLACE FUNCTION medicuria_pharmacy.guard_supplier_credit() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE proposer uuid;
BEGIN
 IF NEW.movement_id IS NOT NULL THEN
  SELECT r.proposed_by INTO proposer FROM medicuria_pharmacy.movement_requests r
   WHERE r.cell_id = NEW.cell_id AND r.facility_id = NEW.facility_id AND r.movement_id = NEW.movement_id AND r.status = 'APPROVED' AND r.movement_type = 'ADJUST_OUT';
 ELSE
  SELECT c.proposed_by INTO proposer FROM medicuria_pharmacy.supplier_claims c
   WHERE c.cell_id = NEW.cell_id AND c.facility_id = NEW.facility_id AND c.claim_id = NEW.claim_id AND c.status = 'APPROVED';
 END IF;
 IF proposer IS NULL THEN RAISE EXCEPTION 'a supplier answer needs an approved return or claim' USING ERRCODE = '23514'; END IF;
 NEW.single_person_allowed := NOT medicuria_pharmacy.second_person_required(NEW.cell_id,NEW.facility_id,'SUPPLIER');
 IF proposer = NEW.recorded_by AND NOT NEW.single_person_allowed THEN RAISE EXCEPTION 'the proposer cannot record the supplier answer' USING ERRCODE = '42501'; END IF;
 RETURN NEW;
END $f$;

DO $fence$
BEGIN
 IF to_regprocedure('medicuria_pharmacy_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_pharmacy_fence.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
