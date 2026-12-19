-- M13 hospital medicine reference data (drawn Drug detail: brand, strength, usual adult dose, caution, reorder level) and the
-- hospital-approved medicine relations (drawn Drug detail sections Interactions and Substitutes). Both start empty; nothing is
-- shipped. Each entry is proposed with its source and becomes ACTIVE only when a DIFFERENT person approves it (database check too).
-- Entries are never deleted: a newer approved version supersedes the old one (SUPERSEDED) and an administrator retires one (RETIRED).
BEGIN;
CREATE TABLE medicuria_pharmacy.medicine_reference(
 reference_id uuid NOT NULL,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 product_code varchar(80) NOT NULL CHECK(product_code ~ '^[A-Z0-9_.-]{1,80}$'),
 brand_names text[] NOT NULL DEFAULT '{}',
 strength varchar(120),
 usual_adult_dose varchar(400),
 caution varchar(600),
 reorder_level numeric(18,4) CHECK(reorder_level IS NULL OR reorder_level >= 0),
 source varchar(300) NOT NULL CHECK(length(btrim(source)) >= 3),
 status varchar(10) NOT NULL CHECK(status IN ('PROPOSED','ACTIVE','REJECTED','SUPERSEDED','RETIRED')),
 proposed_by uuid NOT NULL,
 proposed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 decided_by uuid,
 decided_at timestamptz,
 decision_note varchar(400),
 retired_by uuid,
 retired_at timestamptz,
 row_version integer NOT NULL DEFAULT 1,
 PRIMARY KEY(cell_id,facility_id,reference_id),
 CONSTRAINT medicine_reference_two_people CHECK(decided_by IS NULL OR decided_by <> proposed_by),
 CONSTRAINT medicine_reference_decided CHECK(status='PROPOSED' OR decided_by IS NOT NULL)
);
CREATE UNIQUE INDEX medicine_reference_one_active ON medicuria_pharmacy.medicine_reference(cell_id,facility_id,product_code) WHERE status='ACTIVE';
CREATE UNIQUE INDEX medicine_reference_one_pending ON medicuria_pharmacy.medicine_reference(cell_id,facility_id,product_code) WHERE status='PROPOSED';

CREATE TABLE medicuria_pharmacy.medicine_relations(
 relation_id uuid NOT NULL,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 kind varchar(12) NOT NULL CHECK(kind IN ('INTERACTION','SUBSTITUTE')),
 product_code varchar(80) NOT NULL CHECK(product_code ~ '^[A-Z0-9_.-]{1,80}$'),
 other_code varchar(80) NOT NULL CHECK(other_code ~ '^[A-Z0-9_.-]{1,80}$'),
 severity varchar(10) CHECK(severity IS NULL OR severity IN ('MAJOR','MODERATE','MINOR')),
 action varchar(200),
 advice varchar(600),
 source varchar(300) NOT NULL CHECK(length(btrim(source)) >= 3),
 status varchar(10) NOT NULL CHECK(status IN ('PROPOSED','ACTIVE','REJECTED','RETIRED')),
 proposed_by uuid NOT NULL,
 proposed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 decided_by uuid,
 decided_at timestamptz,
 decision_note varchar(400),
 retired_by uuid,
 retired_at timestamptz,
 row_version integer NOT NULL DEFAULT 1,
 PRIMARY KEY(cell_id,facility_id,relation_id),
 CONSTRAINT medicine_relations_not_self CHECK(product_code <> other_code),
 CONSTRAINT medicine_relations_shape CHECK((kind='INTERACTION') = (severity IS NOT NULL)),
 CONSTRAINT medicine_relations_two_people CHECK(decided_by IS NULL OR decided_by <> proposed_by),
 CONSTRAINT medicine_relations_decided CHECK(status='PROPOSED' OR decided_by IS NOT NULL)
);
CREATE UNIQUE INDEX medicine_relations_one_live ON medicuria_pharmacy.medicine_relations(cell_id,facility_id,kind,least(product_code,other_code),greatest(product_code,other_code))
 WHERE status IN ('PROPOSED','ACTIVE');

CREATE FUNCTION medicuria_pharmacy.guard_reference_rows() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'hospital reference data is never deleted' USING ERRCODE = '42501'; END IF;
 IF OLD.status IN ('REJECTED','SUPERSEDED','RETIRED') THEN RAISE EXCEPTION 'a closed reference entry is final' USING ERRCODE = '23514'; END IF;
 IF NEW.proposed_by IS DISTINCT FROM OLD.proposed_by OR NEW.proposed_at IS DISTINCT FROM OLD.proposed_at OR NEW.source IS DISTINCT FROM OLD.source
    OR NEW.product_code IS DISTINCT FROM OLD.product_code THEN
  RAISE EXCEPTION 'reference entry content is immutable' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER medicine_reference_guard BEFORE UPDATE OR DELETE ON medicuria_pharmacy.medicine_reference FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.guard_reference_rows();
CREATE TRIGGER medicine_relations_guard BEFORE UPDATE OR DELETE ON medicuria_pharmacy.medicine_relations FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.guard_reference_rows();
COMMIT;
