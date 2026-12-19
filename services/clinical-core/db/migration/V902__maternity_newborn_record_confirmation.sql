-- MEDICURIA V902 - the drawn "Newborn records" register step "Issue the record number" (14-wards-maternity: clerk or manager, second
-- person, reason), after the midwife's "Check mother and tag". The record number itself is issued by the service at the live birth
-- (V524, MAT-<year>-<n>) and is NEVER typed: the clerk confirms it, or confirms it with corrected details (birth date and time, sex,
-- weight, baby name). The birth row is never changed: the confirmation is its own append-only row, and reads show the confirmed values.
-- Second person (drawn flag "2"): the confirmer must not be the person who checked the mother and the tag. Configurable (AGENTS.md
-- section 4): maternity_newborn_settings.single_person_allowed, install default FALSE; the value in force is stamped on the row and the
-- table CHECK reads it, so nobody can bypass it. Rides the M10 GATED BUILD (Issue #71). FORCE RLS. R902 holds grants and policies.
CREATE FUNCTION maternity_default_newborn_single_person() RETURNS boolean LANGUAGE sql IMMUTABLE AS $d$ SELECT false $d$;
CREATE TABLE maternity_newborn_settings (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 version bigint NOT NULL CHECK (version >= 1),
 command_id uuid NOT NULL,
 single_person_allowed boolean NOT NULL,
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 authorization_ref text NOT NULL CHECK (length(btrim(authorization_ref)) BETWEEN 3 AND 128),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, version),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
CREATE FUNCTION maternity_newborn_settings_current(p_tenant uuid, p_facility uuid, OUT version bigint, OUT single_person_allowed boolean)
LANGUAGE sql STABLE AS $c$
 SELECT COALESCE(s.version, 0), COALESCE(s.single_person_allowed, maternity_default_newborn_single_person())
 FROM (SELECT 1) AS one
 LEFT JOIN LATERAL (SELECT w.version, w.single_person_allowed FROM maternity_newborn_settings w
                    WHERE w.tenant_id = p_tenant AND w.facility_id = p_facility ORDER BY w.version DESC LIMIT 1) s ON true
$c$;
CREATE FUNCTION maternity_newborn_settings_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN
 IF NEW.version <> COALESCE((SELECT max(s.version) FROM maternity_newborn_settings s WHERE s.tenant_id = NEW.tenant_id AND s.facility_id = NEW.facility_id), 0) + 1 THEN
  RAISE EXCEPTION 'newborn settings version must advance by one' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $g$;
CREATE TRIGGER maternity_newborn_settings_guard BEFORE INSERT ON maternity_newborn_settings FOR EACH ROW EXECUTE FUNCTION maternity_newborn_settings_guard();
CREATE TABLE maternity_newborn_confirmations (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 confirmation_id uuid NOT NULL,
 command_id uuid NOT NULL,
 newborn_id uuid NOT NULL,
 tag_check_id uuid NOT NULL,
 tag_checked_by uuid NOT NULL,
 born_at timestamptz NOT NULL,
 sex text NOT NULL CHECK (sex IN ('F','M')),
 weight_grams integer NOT NULL CHECK (weight_grams BETWEEN 200 AND 7000),
 baby_name text CHECK (baby_name IS NULL OR (baby_name = btrim(baby_name) AND length(baby_name) BETWEEN 1 AND 200)),
 corrected boolean NOT NULL,
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 settings_version bigint NOT NULL CHECK (settings_version >= 0),
 single_person_allowed boolean NOT NULL,
 confirmed_by uuid NOT NULL,
 confirmed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, confirmation_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, newborn_id),
 FOREIGN KEY (tenant_id, facility_id, newborn_id) REFERENCES maternity_newborns(tenant_id, facility_id, newborn_id),
 FOREIGN KEY (tenant_id, facility_id, tag_check_id) REFERENCES maternity_newborn_tag_checks(tenant_id, facility_id, check_id),
 CHECK (confirmed_by <> tag_checked_by OR single_person_allowed)
);
-- The tag check must belong to this newborn and be its latest one, with the mother checked and the tag applied; the stamped setting
-- must be the one in force; "corrected" must say whether any detail differs from the newborn record.
CREATE FUNCTION maternity_newborn_confirmations_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
DECLARE cur record; tc record; nb record;
BEGIN
 SELECT * INTO cur FROM maternity_newborn_settings_current(NEW.tenant_id, NEW.facility_id);
 IF cur.version IS DISTINCT FROM NEW.settings_version OR cur.single_person_allowed IS DISTINCT FROM NEW.single_person_allowed THEN
  RAISE EXCEPTION 'the confirmation must be made under the newborn settings in force' USING ERRCODE = '40001';
 END IF;
 SELECT t.check_id, t.checked_by, t.mother_checked, t.tag_applied INTO tc FROM maternity_newborn_tag_checks t
  WHERE t.tenant_id = NEW.tenant_id AND t.facility_id = NEW.facility_id AND t.newborn_id = NEW.newborn_id ORDER BY t.checked_at DESC LIMIT 1;
 IF NOT FOUND OR tc.check_id <> NEW.tag_check_id OR tc.checked_by <> NEW.tag_checked_by OR NOT tc.mother_checked OR NOT tc.tag_applied THEN
  RAISE EXCEPTION 'the record number is confirmed only after the mother and the tag are checked' USING ERRCODE = '23514';
 END IF;
 SELECT n.born_at, n.sex, n.weight_grams INTO nb FROM maternity_newborns n
  WHERE n.tenant_id = NEW.tenant_id AND n.facility_id = NEW.facility_id AND n.newborn_id = NEW.newborn_id;
 IF NEW.corrected IS DISTINCT FROM ((nb.born_at, nb.sex, nb.weight_grams) IS DISTINCT FROM (NEW.born_at, NEW.sex, NEW.weight_grams)) THEN
  RAISE EXCEPTION 'corrected must say whether a detail differs from the newborn record' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $g$;
CREATE TRIGGER maternity_newborn_confirmations_guard BEFORE INSERT ON maternity_newborn_confirmations FOR EACH ROW EXECUTE FUNCTION maternity_newborn_confirmations_guard();
DO $t$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['maternity_newborn_settings','maternity_newborn_confirmations'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
  EXECUTE format('REVOKE ALL ON %I FROM PUBLIC', t);
  EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION maternity_append_only_guard()', t||'_append_only', t);
 END LOOP;
END $t$;
REVOKE ALL ON FUNCTION maternity_default_newborn_single_person() FROM PUBLIC;
REVOKE ALL ON FUNCTION maternity_newborn_settings_current(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION maternity_newborn_settings_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION maternity_newborn_confirmations_guard() FROM PUBLIC;
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
