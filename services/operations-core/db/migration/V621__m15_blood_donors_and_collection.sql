-- MEDICURIA V621: blood donors and collection (M15, drawing 16 "Donors and collection"). The register had no service behind it.
-- A blood bank technician (m15:intake) registers a donor with the screening answers and haemoglobin, records eligibility against the
-- facility's donor settings (age and haemoglobin limits, stamped on the row so the database checks the same rule), records the
-- collected bag, or defers the donor with a reason. Never deleted; status moves forward only, one version at a time. Every change writes
-- an append-only event and an outbox row (no donor name or telephone in the outbox) in the same transaction. FORCE RLS per cell/facility.
BEGIN;

CREATE TABLE medicuria_operations.blood_donors(
 donor_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 donor_ref varchar(16) NOT NULL CHECK(donor_ref ~ '^DON-[0-9A-F]{8}$'),
 display_name varchar(160) NOT NULL CHECK(length(btrim(display_name))>=2),
 sex varchar(6) NOT NULL CHECK(sex IN('MALE','FEMALE')),
 age_years integer NOT NULL CHECK(age_years BETWEEN 1 AND 120),
 telephone varchar(32) CHECK(telephone IS NULL OR telephone ~ '^[+0-9 ()-]{6,32}$'),
 screening_answers varchar(2000) NOT NULL CHECK(length(btrim(screening_answers))>=2),
 haemoglobin_g_dl numeric(4,1) NOT NULL CHECK(haemoglobin_g_dl BETWEEN 0 AND 30),
 -- Facility settings in force when eligibility was recorded (null until then).
 min_age_years integer, max_age_years integer, min_haemoglobin_g_dl numeric(4,1),
 status varchar(12) NOT NULL DEFAULT 'REGISTERED' CHECK(status IN('REGISTERED','ELIGIBLE','COLLECTED','DEFERRED')),
 bag_ref varchar(40) CHECK(bag_ref IS NULL OR bag_ref ~ '^[A-Za-z0-9_.:/-]{2,40}$'),
 deferral_reason varchar(500),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 registered_by uuid NOT NULL,
 command_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,donor_id),
 UNIQUE(cell_id,facility_id,donor_ref),
 UNIQUE(cell_id,facility_id,registered_by,command_id),
 UNIQUE(cell_id,facility_id,bag_ref),
 -- Eligible or collected only inside the limits stamped on the row.
 CHECK(status NOT IN('ELIGIBLE','COLLECTED') OR (min_age_years IS NOT NULL AND max_age_years IS NOT NULL AND min_haemoglobin_g_dl IS NOT NULL
   AND age_years BETWEEN min_age_years AND max_age_years AND haemoglobin_g_dl>=min_haemoglobin_g_dl)),
 CHECK(status<>'COLLECTED' OR bag_ref IS NOT NULL),
 CHECK(status<>'DEFERRED' OR length(btrim(COALESCE(deferral_reason,'')))>=3)
);
CREATE INDEX blood_donors_recent ON medicuria_operations.blood_donors(cell_id,facility_id,created_at DESC,donor_id DESC);

CREATE TABLE medicuria_operations.blood_donor_events(
 event_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 donor_id uuid NOT NULL,
 donor_version bigint NOT NULL,
 action varchar(12) NOT NULL CHECK(action IN('REGISTERED','ELIGIBLE','COLLECTED','DEFERRED')),
 actor_id uuid NOT NULL,
 command_id uuid NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,facility_id,donor_id) REFERENCES medicuria_operations.blood_donors(cell_id,facility_id,donor_id),
 UNIQUE(cell_id,facility_id,donor_id,donor_version),
 UNIQUE(cell_id,facility_id,event_id)
);
CREATE TABLE medicuria_operations.blood_donor_outbox(
 event_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 event_type varchar(40) NOT NULL,
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 published_at timestamptz,
 FOREIGN KEY(cell_id,facility_id,event_id) REFERENCES medicuria_operations.blood_donor_events(cell_id,facility_id,event_id)
);
CREATE INDEX blood_donor_pending ON medicuria_operations.blood_donor_outbox(created_at,event_id) WHERE published_at IS NULL;

-- What was recorded about the donor never changes; status moves forward only, one version at a time.
CREATE FUNCTION medicuria_operations.blood_donor_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN
 IF ROW(NEW.donor_id,NEW.cell_id,NEW.facility_id,NEW.donor_ref,NEW.display_name,NEW.sex,NEW.age_years,NEW.telephone,NEW.screening_answers,
        NEW.haemoglobin_g_dl,NEW.registered_by,NEW.command_id,NEW.created_at) IS DISTINCT FROM
    ROW(OLD.donor_id,OLD.cell_id,OLD.facility_id,OLD.donor_ref,OLD.display_name,OLD.sex,OLD.age_years,OLD.telephone,OLD.screening_answers,
        OLD.haemoglobin_g_dl,OLD.registered_by,OLD.command_id,OLD.created_at) THEN
  RAISE EXCEPTION 'blood_donor_immutable' USING ERRCODE='23514'; END IF;
 IF NOT ((OLD.status='REGISTERED' AND NEW.status IN('ELIGIBLE','DEFERRED')) OR (OLD.status='ELIGIBLE' AND NEW.status IN('COLLECTED','DEFERRED'))) THEN
  RAISE EXCEPTION 'blood_donor_transition_invalid' USING ERRCODE='23514'; END IF;
 IF OLD.min_haemoglobin_g_dl IS NOT NULL AND ROW(NEW.min_age_years,NEW.max_age_years,NEW.min_haemoglobin_g_dl)
    IS DISTINCT FROM ROW(OLD.min_age_years,OLD.max_age_years,OLD.min_haemoglobin_g_dl) THEN
  RAISE EXCEPTION 'blood_donor_immutable' USING ERRCODE='23514'; END IF;
 IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'blood_donor_version_invalid' USING ERRCODE='23514'; END IF;
 NEW.updated_at := clock_timestamp();
 RETURN NEW;
END $g$;
CREATE TRIGGER blood_donor_guard BEFORE UPDATE ON medicuria_operations.blood_donors
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.blood_donor_guard();
CREATE TRIGGER blood_donor_no_delete BEFORE DELETE ON medicuria_operations.blood_donors
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.blood_append_only();
CREATE TRIGGER blood_donor_events_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.blood_donor_events
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.blood_append_only();

DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['blood_donors','blood_donor_events','blood_donor_outbox']
 LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',rel);
  EXECUTE format(
   'CREATE POLICY operations_scoped_access ON medicuria_operations.%I ' ||
   'FOR ALL TO medicuria_operations_runtime ' ||
   'USING (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid ' ||
   'AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) ' ||
   'WITH CHECK (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid ' ||
   'AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
 END LOOP;
END $rls$;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.blood_donors TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.blood_donor_events TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.blood_donor_outbox TO medicuria_operations_runtime;

-- The per-facility settings (V200) also accept module M15 (donor eligibility limits). Widened from the current list, as V538 does.
DO $$ DECLARE tbl text; con text; def text; mods text[]; BEGIN
 FOREACH tbl IN ARRAY ARRAY['facility_settings','facility_setting_history'] LOOP
  con:=tbl||'_module_id_check';
  SELECT pg_get_constraintdef(c.oid) INTO def FROM pg_constraint c JOIN pg_class r ON r.oid=c.conrelid JOIN pg_namespace n ON n.oid=r.relnamespace
   WHERE n.nspname='medicuria_operations' AND r.relname=tbl AND c.conname=con;
  SELECT array_agg(DISTINCT m[1] ORDER BY m[1]) INTO mods FROM regexp_matches(COALESCE(def,''),'''(M[0-9]{2})''','g') AS m;
  IF mods IS NULL OR NOT ('M15'=ANY(mods)) THEN
   mods:=array(SELECT DISTINCT x FROM unnest(COALESCE(mods,ARRAY[]::text[])||ARRAY['M15']) x ORDER BY x);
   EXECUTE format('ALTER TABLE medicuria_operations.%I DROP CONSTRAINT IF EXISTS %I',tbl,con);
   EXECUTE format('ALTER TABLE medicuria_operations.%I ADD CONSTRAINT %I CHECK(module_id = ANY(%L::text[]))',tbl,con,mods);
  END IF;
 END LOOP;
END $$;

SELECT medicuria_operations_fence.m39_attach_cell_write_fence();
COMMIT;
