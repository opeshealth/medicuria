-- MEDICURIA V1890 (M19, additive): the name, the French name, the group and the unit of a price list item in use can be changed, by two people.
--  * Until now a charge code in use was frozen whole (m19_config_guard): a wrong or missing French name stayed for ever.
--  * A change is proposed (m19_charge_code_changes, PROPOSED) and another person approves or refuses it, exactly as a price: the hospital's rule
--    M19 price_needs_second_person (ships 1) is stamped on the row at the decision, never taken from the writer, and the check reads the stamp.
--  * On approval the service writes the four fields on the charge code; the guard lets exactly that through, and nothing else.
--  * One change per item waits at a time. Rows are never deleted; a decided row no longer changes.
-- The earlier service keeps working: it never names the new table and changes no charge code in use. Needs V1317, V1661, V1665. Undo: U1890.
BEGIN;
CREATE TABLE medicuria_operations.m19_charge_code_changes(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 change_id uuid NOT NULL,
 code varchar(40) NOT NULL,
 description varchar(240) NOT NULL CHECK(length(btrim(description))>0),
 description_fr varchar(240) CHECK(description_fr IS NULL OR length(btrim(description_fr))>0),
 category varchar(16) CHECK(category IS NULL OR category IN('CONSULTATION','LABORATORY','IMAGING','PHARMACY','PROCEDURES','WARD','THEATRE','MATERNITY','OTHER')),
 unit varchar(16) CHECK(unit IS NULL OR unit IN('EACH','PER_DAY','PER_UNIT')),
 status varchar(12) NOT NULL DEFAULT 'PROPOSED' CHECK(status IN('PROPOSED','APPROVED','REFUSED')),
 single_person_allowed boolean NOT NULL DEFAULT false,
 created_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 decided_by uuid,decided_at timestamptz,refusal_reason varchar(240),applied_at timestamptz,
 PRIMARY KEY(cell_id,facility_id,change_id),
 FOREIGN KEY(cell_id,facility_id,code) REFERENCES medicuria_operations.m19_charge_codes(cell_id,facility_id,code),
 CONSTRAINT m19_ccc_decided CHECK((status='PROPOSED')=(decided_by IS NULL) AND (decided_by IS NULL)=(decided_at IS NULL)),
 CONSTRAINT m19_ccc_mc CHECK(status<>'APPROVED' OR decided_by<>created_by OR single_person_allowed),
 CONSTRAINT m19_ccc_applied CHECK(applied_at IS NULL OR status='APPROVED'),
 CONSTRAINT m19_ccc_reason CHECK(refusal_reason IS NULL OR status='REFUSED')
);
COMMENT ON TABLE medicuria_operations.m19_charge_code_changes IS 'Proposed changes of the name, French name, group and unit of a charge code in use; decided by a second person unless M19 price_needs_second_person is 0';
COMMENT ON COLUMN medicuria_operations.m19_charge_code_changes.single_person_allowed IS 'M19 price_needs_second_person was 0 when this was decided';
CREATE UNIQUE INDEX m19_charge_code_changes_one_waiting ON medicuria_operations.m19_charge_code_changes(cell_id,facility_id,code) WHERE status='PROPOSED';
CREATE INDEX m19_charge_code_changes_code ON medicuria_operations.m19_charge_code_changes(cell_id,facility_id,code);

-- Runs before the guard (triggers of one kind run in the order of their names): only a decision writes the stamp, from the setting.
CREATE FUNCTION medicuria_operations.m19_charge_code_change_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=false; RETURN NEW; END IF;
 NEW.single_person_allowed:=OLD.single_person_allowed;
 IF OLD.status='PROPOSED' AND NEW.status<>'PROPOSED' THEN
  NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M19','price_needs_second_person',1)=0;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m19_charge_code_change_person_rule() FROM PUBLIC;
CREATE TRIGGER a_m19_charge_code_change_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.m19_charge_code_changes
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_charge_code_change_person_rule();

CREATE FUNCTION medicuria_operations.m19_charge_code_change_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE same boolean;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm19_charge_code_change_no_delete' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'PROPOSED' OR NEW.decided_by IS NOT NULL OR NEW.applied_at IS NOT NULL THEN
   RAISE EXCEPTION 'm19_charge_code_change_invalid_transition' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 same:=(to_jsonb(NEW)-ARRAY['status','single_person_allowed','decided_by','decided_at','refusal_reason','applied_at'])
      =(to_jsonb(OLD)-ARRAY['status','single_person_allowed','decided_by','decided_at','refusal_reason','applied_at']);
 IF NOT same THEN RAISE EXCEPTION 'm19_charge_code_change_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 -- Decided once, by a person; the check m19_ccc_mc then reads the stamp.
 IF OLD.status='PROPOSED' AND NEW.status IN('APPROVED','REFUSED') AND NEW.decided_by IS NOT NULL AND NEW.applied_at IS NULL THEN RETURN NEW; END IF;
 -- Applied once: the moment the charge code took the new words.
 IF OLD.status='APPROVED' AND NEW.status='APPROVED' AND OLD.applied_at IS NULL AND NEW.applied_at IS NOT NULL
    AND NEW.decided_by=OLD.decided_by AND NEW.decided_at=OLD.decided_at AND NEW.single_person_allowed=OLD.single_person_allowed THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'm19_charge_code_change_invalid_transition' USING ERRCODE='integrity_constraint_violation';
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m19_charge_code_change_guard() FROM PUBLIC;
CREATE TRIGGER m19_charge_code_change_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_operations.m19_charge_code_changes
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_charge_code_change_guard();

-- The guard of V1665, shared by every billing list, with one more way through: an approved item change.
CREATE OR REPLACE FUNCTION medicuria_operations.m19_config_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
DECLARE strip text[]:=ARRAY['status','approved_by','approved_at','retired_at'];
 keys text[]:=ARRAY['cell_id','facility_id','code','role','price_id','policy_id','mapping_id'];k text;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm19_config_no_delete' USING ERRCODE='integrity_constraint_violation'; END IF;
 -- V1890: the name, French name, group and unit of a charge code in use change only to what an approved item change says, before it is marked as
 -- applied (the service does both in the transaction of the approval). Nothing else of the row may differ.
 IF TG_OP='UPDATE' AND TG_TABLE_NAME='m19_charge_codes' AND OLD.status='ACTIVE' AND NEW.status='ACTIVE'
    AND (to_jsonb(NEW)-ARRAY['description','description_fr','category','unit'])=(to_jsonb(OLD)-ARRAY['description','description_fr','category','unit'])
    AND EXISTS(SELECT 1 FROM medicuria_operations.m19_charge_code_changes g WHERE g.cell_id=NEW.cell_id AND g.facility_id=NEW.facility_id
     AND g.code=(to_jsonb(NEW)->>'code') AND g.status='APPROVED' AND g.applied_at IS NULL
     AND g.description=(to_jsonb(NEW)->>'description') AND g.description_fr IS NOT DISTINCT FROM (to_jsonb(NEW)->>'description_fr')
     AND g.category IS NOT DISTINCT FROM (to_jsonb(NEW)->>'category') AND g.unit IS NOT DISTINCT FROM (to_jsonb(NEW)->>'unit')) THEN RETURN NEW; END IF;
 -- Proposed again after a refusal: the content may be new, the name and the hospital are the same.
 IF OLD.status='RETIRED' AND OLD.approved_by IS NULL AND NEW.status='DRAFT' AND NEW.approved_by IS NULL AND NEW.approved_at IS NULL AND NEW.retired_at IS NULL THEN
  FOREACH k IN ARRAY keys LOOP
   IF to_jsonb(NEW)->k IS DISTINCT FROM to_jsonb(OLD)->k THEN RAISE EXCEPTION 'm19_config_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
  END LOOP;
  RETURN NEW;
 END IF;
 IF OLD.status='DRAFT' AND NEW.status='RETIRED' THEN strip:=strip||'refusal_reason'::text; END IF;
 -- Prices, charge codes, ways to pay and automatic services carry the stamp of the hospital's rule; only an approval writes it (m19_price_person_rule, m19_setup_person_rule).
 IF OLD.status='DRAFT' AND NEW.status='ACTIVE' THEN strip:=strip||'single_person_allowed'::text; END IF;
 -- A price in force is ended by its successor: only its end changes, and only to an earlier moment.
 IF OLD.status='ACTIVE' AND NEW.status='ACTIVE' AND (to_jsonb(NEW)-'effective_until')=(to_jsonb(OLD)-'effective_until') AND (to_jsonb(NEW)->>'effective_until') IS NOT NULL
    AND ((to_jsonb(OLD)->>'effective_until') IS NULL OR (to_jsonb(NEW)->>'effective_until')::timestamptz<(to_jsonb(OLD)->>'effective_until')::timestamptz) THEN RETURN NEW; END IF;
 IF (to_jsonb(NEW)-strip) IS DISTINCT FROM (to_jsonb(OLD)-strip) THEN
  RAISE EXCEPTION 'm19_config_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status='DRAFT' AND NEW.status='ACTIVE' AND NEW.approved_by IS NOT NULL
    AND (NEW.approved_by<>OLD.created_by OR (TG_TABLE_NAME IN('m19_tariff_prices','m19_charge_codes','m19_tender_types','m19_service_tariffs') AND COALESCE((to_jsonb(NEW)->>'single_person_allowed')::boolean,false))) THEN RETURN NEW; END IF;
 -- Refused: never approved, never in force.
 IF OLD.status='DRAFT' AND NEW.status='RETIRED' AND NEW.retired_at IS NOT NULL AND NEW.approved_by IS NULL AND NEW.approved_at IS NULL THEN RETURN NEW; END IF;
 IF OLD.status='ACTIVE' AND NEW.status='RETIRED' AND NEW.retired_at IS NOT NULL
    AND NEW.approved_by IS NOT DISTINCT FROM OLD.approved_by THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'm19_config_invalid_transition' USING ERRCODE='integrity_constraint_violation';
END $f$;


DO $g$
BEGIN
 ALTER TABLE medicuria_operations.m19_charge_code_changes ENABLE ROW LEVEL SECURITY;
 ALTER TABLE medicuria_operations.m19_charge_code_changes FORCE ROW LEVEL SECURITY;
 REVOKE ALL ON medicuria_operations.m19_charge_code_changes FROM PUBLIC;
 CREATE POLICY operations_scoped_domain ON medicuria_operations.m19_charge_code_changes FOR ALL TO medicuria_operations_runtime
  USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
  WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
 GRANT SELECT,INSERT,UPDATE ON medicuria_operations.m19_charge_code_changes TO medicuria_operations_runtime;
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $g$;
COMMIT;
