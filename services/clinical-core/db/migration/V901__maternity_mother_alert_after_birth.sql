-- MEDICURIA V901 - "Check the mother now" after a birth (14-wards-maternity: a birth with blood loss at or above the hospital's limit, or
-- an incomplete placenta, alerts the doctor and the midwife). Rides the M10 GATED BUILD (Issue #71) like V524/V900. Additive,
-- authority-free (R901 holds grants and policies). FORCE row-level security; append-only.
-- Hospital setting (AGENTS.md section 4): the blood-loss limit is a versioned facility setting. Install default 500 mL: WHO definition of
-- postpartum haemorrhage (blood loss of 500 mL or more within 24 hours after birth). An incomplete placenta always alerts (retained
-- placenta is a cause of haemorrhage; not a hospital choice). The setting version in force is stamped on each alert row and the insert
-- guard RECOMPUTES the flag from the birth and that setting, so nobody can store a different answer.
CREATE FUNCTION maternity_default_blood_loss_alert_ml() RETURNS integer LANGUAGE sql IMMUTABLE AS $d$ SELECT 500 $d$;
CREATE TABLE maternity_birth_alert_settings (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 version bigint NOT NULL CHECK (version >= 1),
 command_id uuid NOT NULL,
 blood_loss_alert_ml integer NOT NULL CHECK (blood_loss_alert_ml BETWEEN 100 AND 5000),
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 authorization_ref text NOT NULL CHECK (length(btrim(authorization_ref)) BETWEEN 3 AND 128),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, version),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
CREATE FUNCTION maternity_birth_alert_settings_current(p_tenant uuid, p_facility uuid, OUT version bigint, OUT blood_loss_alert_ml integer)
LANGUAGE sql STABLE AS $c$
 SELECT COALESCE(s.version, 0), COALESCE(s.blood_loss_alert_ml, maternity_default_blood_loss_alert_ml())
 FROM (SELECT 1) AS one
 LEFT JOIN LATERAL (SELECT w.version, w.blood_loss_alert_ml FROM maternity_birth_alert_settings w
                    WHERE w.tenant_id = p_tenant AND w.facility_id = p_facility ORDER BY w.version DESC LIMIT 1) s ON true
$c$;
CREATE FUNCTION maternity_birth_alert_settings_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN
 IF NEW.version <> COALESCE((SELECT max(s.version) FROM maternity_birth_alert_settings s WHERE s.tenant_id = NEW.tenant_id AND s.facility_id = NEW.facility_id), 0) + 1 THEN
  RAISE EXCEPTION 'birth alert settings version must advance by one' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $g$;
CREATE TRIGGER maternity_birth_alert_settings_guard BEFORE INSERT ON maternity_birth_alert_settings FOR EACH ROW EXECUTE FUNCTION maternity_birth_alert_settings_guard();
-- One row per birth, written in the birth's transaction.
CREATE TABLE maternity_birth_alerts (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 birth_id uuid NOT NULL,
 settings_version bigint NOT NULL CHECK (settings_version >= 0),
 blood_loss_alert_ml integer NOT NULL CHECK (blood_loss_alert_ml BETWEEN 100 AND 5000),
 mother_alert boolean NOT NULL,
 recorded_by uuid NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, birth_id),
 FOREIGN KEY (tenant_id, facility_id, birth_id) REFERENCES maternity_births(tenant_id, facility_id, birth_id)
);
CREATE FUNCTION maternity_birth_alerts_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
DECLARE cur record; b record;
BEGIN
 SELECT * INTO cur FROM maternity_birth_alert_settings_current(NEW.tenant_id, NEW.facility_id);
 IF cur.version IS DISTINCT FROM NEW.settings_version OR cur.blood_loss_alert_ml IS DISTINCT FROM NEW.blood_loss_alert_ml THEN
  RAISE EXCEPTION 'the birth alert must be made under the settings in force' USING ERRCODE = '40001';
 END IF;
 SELECT x.blood_loss_ml, x.placenta_complete INTO b FROM maternity_births x
  WHERE x.tenant_id = NEW.tenant_id AND x.facility_id = NEW.facility_id AND x.birth_id = NEW.birth_id;
 IF NOT FOUND OR NEW.mother_alert IS DISTINCT FROM (b.blood_loss_ml >= cur.blood_loss_alert_ml OR NOT b.placenta_complete) THEN
  RAISE EXCEPTION 'the mother alert must follow the birth and the settings' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $g$;
CREATE TRIGGER maternity_birth_alerts_guard BEFORE INSERT ON maternity_birth_alerts FOR EACH ROW EXECUTE FUNCTION maternity_birth_alerts_guard();
DO $t$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['maternity_birth_alert_settings','maternity_birth_alerts'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
  EXECUTE format('REVOKE ALL ON %I FROM PUBLIC', t);
  EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION maternity_append_only_guard()', t||'_append_only', t);
 END LOOP;
END $t$;
REVOKE ALL ON FUNCTION maternity_default_blood_loss_alert_ml() FROM PUBLIC;
REVOKE ALL ON FUNCTION maternity_birth_alert_settings_current(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION maternity_birth_alert_settings_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION maternity_birth_alerts_guard() FROM PUBLIC;
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
