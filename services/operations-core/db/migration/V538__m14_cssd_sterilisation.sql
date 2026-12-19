-- MEDICURIA V538 (M14, additive): theatre sterilisation (CSSD) of the drawing 13-theatre.html. Instrument sets from use back to sterile,
-- steriliser cycles with their values and indicator, release by a second person, failure, recall to the patients who received a set,
-- sterilisers with their daily and weekly biological tests, and the reservation of a sterile set for one theatre case.
-- Contract: contracts/openapi/medicuria-m14-cssd-v1.json. Audit and outbox reuse m14_audit_events / m14_outbox (V080) in the same transaction.
-- Rules the database holds whatever the service does:
--  * a cycle is released or failed by a person other than the one who started it (never a setting: nobody approves their own work);
--  * a released cycle needed a passing chemical indicator; set and steriliser history and tests are append-only;
--  * a set reserved for a case is STERILE and in date; one set is reserved for one case at a time.
-- Hospital values (programmes, sterile shelf life, daily test before use) are facility settings of M14 (FacilitySettings), stamped on the rows.
BEGIN;

CREATE TABLE medicuria_operations.m14_cssd_sterilisers(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, sterilizer_id uuid NOT NULL,
 name varchar(120) NOT NULL CHECK(length(btrim(name))>0),
 state varchar(20) NOT NULL DEFAULT 'IN_SERVICE' CHECK(state IN('IN_SERVICE','OUT_OF_SERVICE')),
 maintenance_due date NOT NULL,
 daily_test_on date, daily_test_result varchar(4) CHECK(daily_test_result IN('PASS','FAIL')),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,sterilizer_id), UNIQUE(cell_id,facility_id,name)
);

CREATE TABLE medicuria_operations.m14_cssd_cycles(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, cycle_id uuid NOT NULL,
 code varchar(40) NOT NULL, sterilizer_id uuid NOT NULL, programme_code varchar(40) NOT NULL,
 state varchar(12) NOT NULL DEFAULT 'RUNNING' CHECK(state IN('RUNNING','CHECK','RELEASED','FAILED','RECALLED')),
 started_by uuid NOT NULL, started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 temperature_c numeric(6,2), pressure_bar numeric(6,3), holding_minutes numeric(6,2), indicator varchar(4) CHECK(indicator IN('PASS','FAIL')),
 values_by uuid, values_at timestamptz,
 decided_by uuid, decided_at timestamptz, decision_note varchar(500),
 recalled_by uuid, recalled_at timestamptz, recall_reason varchar(500),
 shelf_life_days integer CHECK(shelf_life_days BETWEEN 1 AND 3650),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 PRIMARY KEY(cell_id,facility_id,cycle_id), UNIQUE(cell_id,facility_id,code),
 FOREIGN KEY(cell_id,facility_id,sterilizer_id) REFERENCES medicuria_operations.m14_cssd_sterilisers(cell_id,facility_id,sterilizer_id),
 CONSTRAINT m14_cssd_cycle_second_person CHECK(decided_by IS NULL OR decided_by<>started_by),
 CONSTRAINT m14_cssd_cycle_values CHECK(state='RUNNING' OR (indicator IS NOT NULL AND values_by IS NOT NULL)),
 CONSTRAINT m14_cssd_cycle_release_indicator CHECK(state NOT IN('RELEASED','RECALLED') OR (indicator='PASS' AND decided_by IS NOT NULL AND shelf_life_days IS NOT NULL)),
 CONSTRAINT m14_cssd_cycle_fail_note CHECK(state<>'FAILED' OR (decided_by IS NOT NULL AND length(btrim(COALESCE(decision_note,'')))>=3)),
 CONSTRAINT m14_cssd_cycle_recall CHECK(state<>'RECALLED' OR (recalled_by IS NOT NULL AND length(btrim(COALESCE(recall_reason,'')))>=8))
);
CREATE INDEX m14_cssd_cycles_state ON medicuria_operations.m14_cssd_cycles(cell_id,facility_id,state,started_at);
CREATE INDEX m14_cssd_cycles_sterilizer ON medicuria_operations.m14_cssd_cycles(cell_id,facility_id,sterilizer_id);

CREATE TABLE medicuria_operations.m14_cssd_sets(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, set_id uuid NOT NULL,
 code varchar(40) NOT NULL, name varchar(120) NOT NULL CHECK(length(btrim(name))>0),
 pieces integer NOT NULL CHECK(pieces BETWEEN 1 AND 500),
 state varchar(12) NOT NULL DEFAULT 'DIRTY' CHECK(state IN('DIRTY','CLEAN','PACKED','LOADED','STERILE','ISSUED','QUARANTINE')),
 last_cycle_id uuid, sterile_until date, reserved_case_id uuid,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,set_id), UNIQUE(cell_id,facility_id,code),
 FOREIGN KEY(cell_id,facility_id,last_cycle_id) REFERENCES medicuria_operations.m14_cssd_cycles(cell_id,facility_id,cycle_id),
 FOREIGN KEY(cell_id,facility_id,reserved_case_id) REFERENCES medicuria_operations.m14_cases(cell_id,facility_id,case_id),
 CONSTRAINT m14_cssd_set_sterile_dated CHECK(state NOT IN('STERILE','ISSUED') OR (sterile_until IS NOT NULL AND last_cycle_id IS NOT NULL)),
 CONSTRAINT m14_cssd_set_reserved_state CHECK(reserved_case_id IS NULL OR state IN('STERILE','ISSUED','QUARANTINE'))
);
CREATE INDEX m14_cssd_sets_state ON medicuria_operations.m14_cssd_sets(cell_id,facility_id,state);
CREATE INDEX m14_cssd_sets_cycle ON medicuria_operations.m14_cssd_sets(cell_id,facility_id,last_cycle_id);
CREATE INDEX m14_cssd_sets_case ON medicuria_operations.m14_cssd_sets(cell_id,facility_id,reserved_case_id);

CREATE TABLE medicuria_operations.m14_cssd_cycle_sets(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, cycle_id uuid NOT NULL, set_id uuid NOT NULL,
 PRIMARY KEY(cell_id,facility_id,cycle_id,set_id),
 FOREIGN KEY(cell_id,facility_id,cycle_id) REFERENCES medicuria_operations.m14_cssd_cycles(cell_id,facility_id,cycle_id),
 FOREIGN KEY(cell_id,facility_id,set_id) REFERENCES medicuria_operations.m14_cssd_sets(cell_id,facility_id,set_id)
);
CREATE INDEX m14_cssd_cycle_sets_set ON medicuria_operations.m14_cssd_cycle_sets(cell_id,facility_id,set_id);

-- Set history: every state change, reservation and recall, append-only. RESERVED rows are the "Used for" trace (case, cycle).
CREATE TABLE medicuria_operations.m14_cssd_set_events(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, event_id uuid NOT NULL, set_id uuid NOT NULL,
 action varchar(20) NOT NULL CHECK(action IN('CREATED','CLEANED','PACKED','LOADED','STERILE','ISSUED','RETURNED','RESERVED','FAILED','QUARANTINED')),
 from_state varchar(12), to_state varchar(12) NOT NULL,
 case_id uuid, cycle_id uuid, note varchar(500),
 actor_id uuid NOT NULL, occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,event_id),
 FOREIGN KEY(cell_id,facility_id,set_id) REFERENCES medicuria_operations.m14_cssd_sets(cell_id,facility_id,set_id),
 FOREIGN KEY(cell_id,facility_id,case_id) REFERENCES medicuria_operations.m14_cases(cell_id,facility_id,case_id),
 FOREIGN KEY(cell_id,facility_id,cycle_id) REFERENCES medicuria_operations.m14_cssd_cycles(cell_id,facility_id,cycle_id),
 CONSTRAINT m14_cssd_reservation_case CHECK(action<>'RESERVED' OR (case_id IS NOT NULL AND cycle_id IS NOT NULL))
);
CREATE INDEX m14_cssd_set_events_set ON medicuria_operations.m14_cssd_set_events(cell_id,facility_id,set_id,occurred_at);
CREATE INDEX m14_cssd_set_events_cycle ON medicuria_operations.m14_cssd_set_events(cell_id,facility_id,cycle_id);
CREATE INDEX m14_cssd_set_events_case ON medicuria_operations.m14_cssd_set_events(cell_id,facility_id,case_id);

-- Steriliser history: daily tests, weekly biological tests, out of service and back, append-only.
CREATE TABLE medicuria_operations.m14_cssd_steriliser_events(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, event_id uuid NOT NULL, sterilizer_id uuid NOT NULL,
 kind varchar(20) NOT NULL CHECK(kind IN('ADDED','DAILY_TEST','BIOLOGICAL_TEST','OUT_OF_SERVICE','IN_SERVICE')),
 result varchar(4) CHECK(result IN('PASS','FAIL')), note varchar(500),
 actor_id uuid NOT NULL, occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,event_id),
 FOREIGN KEY(cell_id,facility_id,sterilizer_id) REFERENCES medicuria_operations.m14_cssd_sterilisers(cell_id,facility_id,sterilizer_id),
 CONSTRAINT m14_cssd_test_result CHECK((kind IN('DAILY_TEST','BIOLOGICAL_TEST'))=(result IS NOT NULL)),
 CONSTRAINT m14_cssd_service_note CHECK(kind NOT IN('OUT_OF_SERVICE','IN_SERVICE') OR length(btrim(COALESCE(note,'')))>=3)
);
CREATE INDEX m14_cssd_steriliser_events_kind ON medicuria_operations.m14_cssd_steriliser_events(cell_id,facility_id,kind,occurred_at);
CREATE INDEX m14_cssd_steriliser_events_machine ON medicuria_operations.m14_cssd_steriliser_events(cell_id,facility_id,sterilizer_id,occurred_at);

-- "Today" of the hospital: the service binds medicuria.facility_zone (the facility time zone setting) in each transaction; UTC when unbound.
CREATE FUNCTION medicuria_operations.m14_cssd_today() RETURNS date LANGUAGE sql STABLE AS $f$
 SELECT (clock_timestamp() AT TIME ZONE COALESCE(NULLIF(current_setting('medicuria.facility_zone',true),''),'UTC'))::date
$f$;
GRANT EXECUTE ON FUNCTION medicuria_operations.m14_cssd_today() TO medicuria_operations_runtime;

-- The releaser of a cycle is the signed-in person of this transaction (medicuria.m14_actor), never its starter.
CREATE FUNCTION medicuria_operations.m14_cssd_cycle_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF (NEW.cell_id,NEW.facility_id,NEW.cycle_id,NEW.code,NEW.sterilizer_id,NEW.programme_code,NEW.started_by,NEW.started_at)
    IS DISTINCT FROM (OLD.cell_id,OLD.facility_id,OLD.cycle_id,OLD.code,OLD.sterilizer_id,OLD.programme_code,OLD.started_by,OLD.started_at)
    OR NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'm14_cssd_cycle_immutable'; END IF;
 IF OLD.state IN('FAILED','RECALLED') THEN RAISE EXCEPTION 'm14_cssd_cycle_closed'; END IF;
 IF NOT ((OLD.state='RUNNING' AND NEW.state='CHECK') OR (OLD.state='CHECK' AND NEW.state IN('RELEASED','FAILED')) OR (OLD.state='RELEASED' AND NEW.state='RECALLED')) THEN
  RAISE EXCEPTION 'm14_cssd_invalid_cycle_transition'; END IF;
 IF NEW.state IN('RELEASED','FAILED') AND NEW.decided_by IS DISTINCT FROM NULLIF(current_setting('medicuria.m14_actor',true),'')::uuid THEN
  RAISE EXCEPTION 'm14_cssd_second_person_required'; END IF;
 IF OLD.state<>'RUNNING' AND ROW(NEW.temperature_c,NEW.pressure_bar,NEW.holding_minutes,NEW.indicator,NEW.values_by,NEW.values_at)
    IS DISTINCT FROM ROW(OLD.temperature_c,OLD.pressure_bar,OLD.holding_minutes,OLD.indicator,OLD.values_by,OLD.values_at) THEN
  RAISE EXCEPTION 'm14_cssd_cycle_values_recorded'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m14_cssd_cycle_guard BEFORE UPDATE ON medicuria_operations.m14_cssd_cycles FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_cssd_cycle_guard();
REVOKE ALL ON FUNCTION medicuria_operations.m14_cssd_cycle_guard() FROM PUBLIC;

-- A reservation is for a STERILE, in-date set, and a set already reserved for another case is refused.
CREATE FUNCTION medicuria_operations.m14_cssd_set_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF (NEW.cell_id,NEW.facility_id,NEW.set_id,NEW.code,NEW.created_by,NEW.created_at) IS DISTINCT FROM (OLD.cell_id,OLD.facility_id,OLD.set_id,OLD.code,OLD.created_by,OLD.created_at)
    OR NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'm14_cssd_set_immutable'; END IF;
 IF NEW.reserved_case_id IS NOT NULL AND NEW.reserved_case_id IS DISTINCT FROM OLD.reserved_case_id THEN
  IF OLD.reserved_case_id IS NOT NULL THEN RAISE EXCEPTION 'm14_cssd_set_already_reserved'; END IF;
  IF OLD.state<>'STERILE' OR OLD.sterile_until IS NULL OR OLD.sterile_until<medicuria_operations.m14_cssd_today() THEN RAISE EXCEPTION 'm14_cssd_set_not_sterile'; END IF;
 END IF;
 IF NEW.state='ISSUED' AND OLD.state<>'ISSUED' AND (OLD.state<>'STERILE' OR OLD.sterile_until IS NULL OR OLD.sterile_until<medicuria_operations.m14_cssd_today()) THEN
  RAISE EXCEPTION 'm14_cssd_set_not_sterile'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m14_cssd_set_guard BEFORE UPDATE ON medicuria_operations.m14_cssd_sets FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_cssd_set_guard();
REVOKE ALL ON FUNCTION medicuria_operations.m14_cssd_set_guard() FROM PUBLIC;

CREATE TRIGGER m14_cssd_set_events_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.m14_cssd_set_events FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_forbid_mutation();
CREATE TRIGGER m14_cssd_steriliser_events_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.m14_cssd_steriliser_events FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_forbid_mutation();
CREATE TRIGGER m14_cssd_cycle_sets_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.m14_cssd_cycle_sets FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_forbid_mutation();
CREATE TRIGGER m14_cssd_cycles_no_delete BEFORE DELETE ON medicuria_operations.m14_cssd_cycles FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_forbid_mutation();
CREATE TRIGGER m14_cssd_sets_no_delete BEFORE DELETE ON medicuria_operations.m14_cssd_sets FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_forbid_mutation();
CREATE TRIGGER m14_cssd_sterilisers_no_delete BEFORE DELETE ON medicuria_operations.m14_cssd_sterilisers FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_forbid_mutation();

DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['m14_cssd_sterilisers','m14_cssd_cycles','m14_cssd_sets','m14_cssd_cycle_sets','m14_cssd_set_events','m14_cssd_steriliser_events'] LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',t);
  EXECUTE format('CREATE POLICY operations_scoped_domain ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime '||
   'USING (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',t);
 END LOOP;
END $$;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.m14_cssd_sterilisers,medicuria_operations.m14_cssd_cycles,medicuria_operations.m14_cssd_sets TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.m14_cssd_cycle_sets,medicuria_operations.m14_cssd_set_events,medicuria_operations.m14_cssd_steriliser_events TO medicuria_operations_runtime;

-- The per-facility settings of V200 also accept module M14 (sterilisation settings). The module list is widened from what it is now, so a
-- module another migration added keeps its place whatever order the two run in.
DO $$ DECLARE tbl text; con text; def text; mods text[]; BEGIN
 FOREACH tbl IN ARRAY ARRAY['facility_settings','facility_setting_history'] LOOP
  con:=tbl||'_module_id_check';
  SELECT pg_get_constraintdef(c.oid) INTO def FROM pg_constraint c JOIN pg_class r ON r.oid=c.conrelid JOIN pg_namespace n ON n.oid=r.relnamespace
   WHERE n.nspname='medicuria_operations' AND r.relname=tbl AND c.conname=con;
  SELECT array_agg(DISTINCT m[1] ORDER BY m[1]) INTO mods FROM regexp_matches(COALESCE(def,''),'''(M[0-9]{2})''','g') AS m;
  IF mods IS NULL OR NOT ('M14'=ANY(mods)) THEN
   mods:=array(SELECT DISTINCT x FROM unnest(COALESCE(mods,ARRAY[]::text[])||ARRAY['M14']) x ORDER BY x);
   EXECUTE format('ALTER TABLE medicuria_operations.%I DROP CONSTRAINT IF EXISTS %I',tbl,con);
   EXECUTE format('ALTER TABLE medicuria_operations.%I ADD CONSTRAINT %I CHECK(module_id = ANY(%L::text[]))',tbl,con,mods);
  END IF;
 END LOOP;
END $$;

SELECT medicuria_operations_fence.m39_attach_cell_write_fence();
COMMIT;
