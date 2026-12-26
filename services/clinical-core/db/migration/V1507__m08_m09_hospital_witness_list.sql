-- MEDICURIA V1507 - M08 and M09: medicines the hospital adds to those that always need a witness (owner, 26 December 2026: "make it configurable").
-- V1390 keeps a fixed list of controlled medicines; it stays as it is and nothing here can shorten it. A hospital may want the same for others,
-- for example diazepam, ketamine, tramadol and phenobarbital, which many hospitals keep under lock. The list is empty until the hospital writes names in it,
-- so this file changes no dose by itself: a nurse alone with a convulsing patient is not stopped on the day of an update. With a name on the list its dose has a witness also where the hospital
-- switched off the second person for a dose given without scanning (medication.manual_dose_second_person, still on by default).
-- The database puts the answer on the check itself, so no caller can leave it out. It also asks for the witness on that row: the clinical service from before
-- this file then finds a check that needs a witness and works on, and nothing has to be undone when that version comes back.
-- Doses already recorded are not touched and no row is changed.
-- Apply R1507 straight after this file
-- Undo: undo/U1507__m08_m09_hospital_witness_list.sql
BEGIN;
CREATE FUNCTION medication_witness_words_default() RETURNS text[] LANGUAGE sql IMMUTABLE AS $d$ SELECT '{}'::text[] $d$;
REVOKE ALL ON FUNCTION medication_witness_words_default() FROM PUBLIC;
-- Beginnings of a medicine name, without accents or capitals. Four letters at least: a shorter one would match medicines nobody meant.
CREATE FUNCTION medication_witness_words_valid(w text[]) RETURNS boolean LANGUAGE sql IMMUTABLE AS $v$
 SELECT w IS NOT NULL AND cardinality(w) <= 60 AND NOT EXISTS (SELECT 1 FROM unnest(w) x WHERE x IS NULL OR x !~ '^[a-z]{4,40}$')
$v$;
REVOKE ALL ON FUNCTION medication_witness_words_valid(text[]) FROM PUBLIC;
CREATE TABLE medication_witness_lists (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 version bigint NOT NULL CHECK (version > 0),
 command_id uuid NOT NULL,
 words text[] NOT NULL CHECK (medication_witness_words_valid(words)),
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, version),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
COMMENT ON TABLE medication_witness_lists IS 'Medicines this hospital adds to the fixed list of V1390: their doses always need a witness. Append-only; the highest version is in force, without a row the default (V1507)';
CREATE TRIGGER medication_witness_lists_append_only BEFORE UPDATE OR DELETE ON medication_witness_lists FOR EACH ROW EXECUTE FUNCTION hospital_stay_append_only();
CREATE TRIGGER y_command_audit_added AFTER INSERT ON medication_witness_lists FOR EACH ROW
 EXECUTE FUNCTION clinical_change_audited('M08','settings.witness_list_changed','changed_by','','command_id','');
ALTER TABLE medication_witness_lists ENABLE ROW LEVEL SECURITY;
ALTER TABLE medication_witness_lists FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medication_witness_lists FROM PUBLIC;

-- True when a word of the name begins with one of the hospital's list. The name is read as in medication_name_is_controlled (V1390).
CREATE FUNCTION medication_name_on_witness_list(t uuid, f uuid, name text) RETURNS boolean LANGUAGE sql STABLE SET search_path = public, pg_temp AS $c$
 SELECT EXISTS (SELECT 1 FROM regexp_split_to_table(lower(translate(COALESCE(name, ''),
   'àâäáãåçéèêëíìîïñóòôöõúùûüýÿÀÂÄÁÃÅÇÉÈÊËÍÌÎÏÑÓÒÔÖÕÚÙÛÜÝŸ',
   'aaaaaaceeeeiiiinooooouuuuyyaaaaaaceeeeiiiinooooouuuuyy')), '[^a-z]+') AS w(part)
  JOIN unnest(COALESCE((SELECT l.words FROM medication_witness_lists l WHERE l.tenant_id = t AND l.facility_id = f ORDER BY l.version DESC LIMIT 1),
   medication_witness_words_default())) AS c(word) ON starts_with(w.part, c.word))
$c$;
REVOKE ALL ON FUNCTION medication_name_on_witness_list(uuid,uuid,text) FROM PUBLIC;
CREATE FUNCTION medication_dose_on_witness_list(t uuid, dose uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path = public, pg_temp AS $c$
 SELECT EXISTS (SELECT 1 FROM medication_order_doses d
  JOIN medication_orders o ON o.tenant_id = d.tenant_id AND o.order_id = d.order_id
  JOIN medication_order_versions v ON v.tenant_id = o.tenant_id AND v.order_id = o.order_id AND v.version = o.current_version
  WHERE d.tenant_id = t AND d.dose_id = dose AND medication_name_on_witness_list(o.tenant_id, o.facility_id, v.medication_display))
$c$;
REVOKE ALL ON FUNCTION medication_dose_on_witness_list(uuid,uuid) FROM PUBLIC;

ALTER TABLE medication_dose_checks ADD COLUMN hospital_witness_list boolean;
COMMENT ON COLUMN medication_dose_checks.hospital_witness_list IS 'The medicine was on the hospital''s own witness list when the check was made; set by the database, NULL on rows before V1507';
-- The name begins with a_ so that the stamp is set before the guards read the row. What the caller sent is ignored.
CREATE FUNCTION medication_dose_checks_list_stamp() RETURNS trigger LANGUAGE plpgsql AS $stamp$
BEGIN
 NEW.hospital_witness_list := medication_dose_on_witness_list(NEW.tenant_id, NEW.dose_id);
 IF NEW.hospital_witness_list THEN NEW.witness_required := true; END IF;
 RETURN NEW;
END
$stamp$;
REVOKE ALL ON FUNCTION medication_dose_checks_list_stamp() FROM PUBLIC;
CREATE TRIGGER a_dose_check_list_stamp BEFORE INSERT ON medication_dose_checks FOR EACH ROW EXECUTE FUNCTION medication_dose_checks_list_stamp();
-- A dose is judged by the list in force when it was checked. One entered from paper after a failure has no check: there the present list decides.
CREATE FUNCTION medication_dose_records_list_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF NEW.outcome = 'ADMINISTERED' AND NEW.witness_id IS NULL AND (CASE WHEN NEW.check_id IS NULL
   THEN medication_name_on_witness_list(NEW.tenant_id, NEW.facility_id, NEW.medication_display)
   ELSE EXISTS (SELECT 1 FROM medication_dose_checks k WHERE k.tenant_id = NEW.tenant_id AND k.facility_id = NEW.facility_id AND k.check_id = NEW.check_id AND k.hospital_witness_list) END) THEN
  RAISE EXCEPTION 'this hospital asks for a witness for this medicine' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
REVOKE ALL ON FUNCTION medication_dose_records_list_guard() FROM PUBLIC;
CREATE TRIGGER medication_dose_records_list_guard BEFORE INSERT ON medication_dose_records FOR EACH ROW EXECUTE FUNCTION medication_dose_records_list_guard();

-- The M39 cell write fence covers the new table where it is installed.
DO $fence$
BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END
$fence$;
COMMIT;
