-- M31 round 2: retention-code CATALOGUE. Entries are facility-configured maker-checker data (M31 RETENTION_CODE
-- items: DRAFT -> APPROVE (independent checker) -> PUBLISH -> RETIRE). No code, period or legal basis is seeded or
-- invented here. PUBLISH projects the frozen item into this table; documents may only be signed against ACTIVE codes.
-- No deletion/disposal capability exists: the review view only reports documents whose configured period has elapsed.
BEGIN;
CREATE TABLE medicuria_operations.document_retention_catalogue(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 retention_code varchar(160) NOT NULL CHECK(retention_code ~ '^[A-Za-z0-9_.:/-]{1,160}$'),
 item_id uuid NOT NULL,
 retention_period_months integer NOT NULL CHECK(retention_period_months BETWEEN 1 AND 100000),
 review_basis_ref varchar(160) NOT NULL CHECK(length(btrim(review_basis_ref))>0),
 status varchar(16) NOT NULL DEFAULT 'ACTIVE' CHECK(status IN('ACTIVE','RETIRED')),
 created_by uuid NOT NULL,
 activated_by uuid NOT NULL,
 activated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 retired_at timestamptz,
 PRIMARY KEY(cell_id,facility_id,retention_code),
 UNIQUE(cell_id,facility_id,item_id),
 FOREIGN KEY(cell_id,facility_id,item_id) REFERENCES medicuria_operations.items(cell_id,facility_id,id),
 CONSTRAINT retention_maker_checker CHECK(activated_by<>created_by),
 CONSTRAINT retention_retired_shape CHECK((status='RETIRED')=(retired_at IS NOT NULL))
);
CREATE FUNCTION medicuria_operations.m31_catalogue_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm31_retention_catalogue_no_delete' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status='ACTIVE' AND NEW.status='RETIRED' AND NEW.retired_at IS NOT NULL
    AND ROW(NEW.cell_id,NEW.facility_id,NEW.retention_code,NEW.item_id,NEW.retention_period_months,
            NEW.review_basis_ref,NEW.created_by,NEW.activated_by,NEW.activated_at)
        IS NOT DISTINCT FROM
        ROW(OLD.cell_id,OLD.facility_id,OLD.retention_code,OLD.item_id,OLD.retention_period_months,
            OLD.review_basis_ref,OLD.created_by,OLD.activated_by,OLD.activated_at) THEN
  RETURN NEW;
 END IF;
 RAISE EXCEPTION 'm31_retention_catalogue_frozen' USING ERRCODE='integrity_constraint_violation';
END $f$;
CREATE TRIGGER m31_catalogue_guard BEFORE UPDATE OR DELETE ON medicuria_operations.document_retention_catalogue
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m31_catalogue_guard();
CREATE TRIGGER m31_catalogue_no_truncate BEFORE TRUNCATE ON medicuria_operations.document_retention_catalogue
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m31_forbid_mutation();
ALTER TABLE medicuria_operations.document_retention_catalogue ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.document_retention_catalogue FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.document_retention_catalogue FROM PUBLIC;
CREATE POLICY operations_scoped_domain ON medicuria_operations.document_retention_catalogue
 FOR ALL TO medicuria_operations_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid
  AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid
  AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.document_retention_catalogue TO medicuria_operations_runtime;

-- Signed/re-signed documents must reference an ACTIVE catalogue code of the same cell+facility.
CREATE FUNCTION medicuria_operations.m31_check_retention() RETURNS trigger
LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.disposition NOT IN('SIGNED','RESIGNED') THEN RETURN NEW; END IF;
 IF NEW.retention_code IS NULL THEN RAISE EXCEPTION 'm31_retention_code_required'; END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.document_retention_catalogue c
   WHERE c.cell_id=NEW.cell_id AND c.facility_id=NEW.facility_id
   AND c.retention_code=NEW.retention_code AND c.status='ACTIVE') THEN
  RAISE EXCEPTION 'm31_retention_code_not_active'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER document_versions_retention BEFORE INSERT ON medicuria_operations.document_versions
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m31_check_retention();

-- Read model: latest signed version per document whose configured retention period has elapsed
-- (anchor = signing time of that latest signed version). REVIEW ONLY: nothing is deleted or disposed.
CREATE VIEW medicuria_operations.document_retention_review_due WITH (security_invoker=true) AS
SELECT v.cell_id,v.facility_id,v.item_id,v.document_version,v.retention_code,
       c.retention_period_months,c.review_basis_ref,c.status AS code_status,
       v.occurred_at AS signed_at,
       (v.occurred_at + make_interval(months=>c.retention_period_months)) AS review_due_at
FROM (SELECT DISTINCT ON (cell_id,facility_id,item_id) *
      FROM medicuria_operations.document_versions
      WHERE disposition IN('SIGNED','RESIGNED') AND retention_code IS NOT NULL
      ORDER BY cell_id,facility_id,item_id,document_version DESC) v
JOIN medicuria_operations.document_retention_catalogue c
  ON c.cell_id=v.cell_id AND c.facility_id=v.facility_id AND c.retention_code=v.retention_code
WHERE v.occurred_at + make_interval(months=>c.retention_period_months) <= clock_timestamp();
REVOKE ALL ON medicuria_operations.document_retention_review_due FROM PUBLIC;
GRANT SELECT ON medicuria_operations.document_retention_review_due TO medicuria_operations_runtime;
COMMIT;
