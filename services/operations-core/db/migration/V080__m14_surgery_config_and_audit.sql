-- MEDICURIA V080 (M14 only, additive): surgery / theatre / anaesthesia / recovery. Configuration + audit + outbox + idempotency.
-- Built at the product owner's direction; M14 source is unknown (Issue #71) and the independent reviewer must still authorize it.
-- NOTHING clinical is seeded: procedures, rooms, checklist items, monitoring fields, count items, recovery criteria,
-- destinations and emergency reasons are facility-configured maker-checker data (DRAFT -> ACTIVE by a DIFFERENT person -> RETIRED).
-- Every workflow gate that needs such data FAILS CLOSED while none is active.
BEGIN;
CREATE FUNCTION medicuria_operations.m14_forbid_mutation() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN RAISE EXCEPTION 'm14_append_only_record' USING ERRCODE='integrity_constraint_violation'; END $f$;

CREATE TABLE medicuria_operations.m14_config_entries(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 kind varchar(24) NOT NULL CHECK(kind IN('PROCEDURE','ROOM','CHECKLIST_ITEM','MONITORING_FIELD','COUNT_ITEM','RECOVERY_CRITERION','DESTINATION','EMERGENCY_REASON')),
 code varchar(80) NOT NULL CHECK(code ~ '^[A-Za-z0-9_.:-]{1,80}$'),
 phase varchar(10) CHECK(phase IN('SIGN_IN','TIME_OUT','SIGN_OUT')),
 label_en varchar(200) NOT NULL CHECK(length(btrim(label_en))>0),
 label_fr varchar(200) NOT NULL CHECK(length(btrim(label_fr))>0),
 requires_laterality boolean NOT NULL DEFAULT false,
 status varchar(10) NOT NULL DEFAULT 'DRAFT' CHECK(status IN('DRAFT','ACTIVE','RETIRED')),
 created_by uuid NOT NULL, approved_by uuid, approved_at timestamptz, retired_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,kind,code),
 CONSTRAINT m14_cfg_phase CHECK((kind='CHECKLIST_ITEM')=(phase IS NOT NULL)),
 CONSTRAINT m14_cfg_laterality CHECK(kind='PROCEDURE' OR NOT requires_laterality),
 CONSTRAINT m14_cfg_approval CHECK((status='DRAFT')=(approved_by IS NULL) AND (approved_by IS NULL)=(approved_at IS NULL)),
 CONSTRAINT m14_cfg_maker_checker CHECK(approved_by IS NULL OR approved_by<>created_by),
 CONSTRAINT m14_cfg_retired CHECK((status='RETIRED')=(retired_at IS NOT NULL))
);
CREATE FUNCTION medicuria_operations.m14_config_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm14_config_no_delete' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status='DRAFT' AND NEW.status IN('DRAFT','ACTIVE')
    AND ROW(NEW.cell_id,NEW.facility_id,NEW.kind,NEW.code,NEW.phase,NEW.created_by) IS NOT DISTINCT FROM ROW(OLD.cell_id,OLD.facility_id,OLD.kind,OLD.code,OLD.phase,OLD.created_by) THEN RETURN NEW; END IF;
 IF OLD.status='ACTIVE' AND NEW.status='RETIRED' AND NEW.retired_at IS NOT NULL
    AND ROW(NEW.cell_id,NEW.facility_id,NEW.kind,NEW.code,NEW.phase,NEW.label_en,NEW.label_fr,NEW.requires_laterality,NEW.created_by,NEW.approved_by,NEW.approved_at)
        IS NOT DISTINCT FROM ROW(OLD.cell_id,OLD.facility_id,OLD.kind,OLD.code,OLD.phase,OLD.label_en,OLD.label_fr,OLD.requires_laterality,OLD.created_by,OLD.approved_by,OLD.approved_at) THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'm14_config_frozen' USING ERRCODE='integrity_constraint_violation';
END $f$;
CREATE TRIGGER m14_config_guard BEFORE UPDATE OR DELETE ON medicuria_operations.m14_config_entries FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_config_guard();
CREATE TRIGGER m14_config_no_truncate BEFORE TRUNCATE ON medicuria_operations.m14_config_entries FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m14_forbid_mutation();

CREATE TABLE medicuria_operations.m14_commands(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, actor_id uuid NOT NULL, command_id uuid NOT NULL,
 request_hash char(64) NOT NULL CHECK(request_hash ~ '^[0-9a-f]{64}$'),
 result jsonb, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,actor_id,command_id)
);
CREATE TABLE medicuria_operations.m14_audit_events(
 event_id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 case_id uuid, subject varchar(120), action varchar(64) NOT NULL,
 from_state varchar(20), to_state varchar(20), case_version bigint,
 actor_id uuid NOT NULL, command_id uuid NOT NULL,
 detail_digest char(64) NOT NULL CHECK(detail_digest ~ '^[0-9a-f]{64}$'),
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,event_id)
);
CREATE INDEX m14_audit_case ON medicuria_operations.m14_audit_events(cell_id,facility_id,case_id,occurred_at);
CREATE TABLE medicuria_operations.m14_outbox(
 event_id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 event_type varchar(64) NOT NULL, payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), published_at timestamptz,
 FOREIGN KEY(cell_id,facility_id,event_id) REFERENCES medicuria_operations.m14_audit_events(cell_id,facility_id,event_id)
);
CREATE TRIGGER m14_audit_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.m14_audit_events FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_forbid_mutation();
CREATE TRIGGER m14_audit_no_truncate BEFORE TRUNCATE ON medicuria_operations.m14_audit_events FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m14_forbid_mutation();
CREATE TRIGGER m14_outbox_no_delete BEFORE DELETE ON medicuria_operations.m14_outbox FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_forbid_mutation();

DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['m14_config_entries','m14_commands','m14_audit_events','m14_outbox'] LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',t);
  EXECUTE format($p$CREATE POLICY m14_scoped ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime
   USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
   WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)$p$,t);
 END LOOP;
END $$;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.m14_config_entries TO medicuria_operations_runtime;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.m14_commands TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.m14_audit_events TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.m14_outbox TO medicuria_operations_runtime;
COMMIT;
