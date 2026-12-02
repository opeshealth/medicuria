-- MEDICURIA M19 - V124: printable documents P10 (invoice), P11 (payment receipt) and DOC-M19-07 (patient account statement).
-- Built at the product owner's direction; source for M19 was unknown (Issue #71). Additive only.
-- Template TEXT (legal identity, tax identifier, series label, footer, legal notice) is CONFIGURATION that ships EMPTY:
-- no legal or tax wording is seeded or invented here. A document cannot be generated until a facility has a maker-checker
-- approved ACTIVE template for that document code and language (fail closed). Rendered documents are immutable snapshots.
BEGIN;

CREATE TABLE medicuria_operations.m19_print_templates(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 template_id uuid NOT NULL,
 doc_code varchar(16) NOT NULL CHECK(doc_code IN('P10','P11','DOC-M19-07')),
 locale char(2) NOT NULL CHECK(locale IN('en','fr')),
 issuer_name varchar(240) NOT NULL CHECK(length(btrim(issuer_name))>0),
 issuer_tax_id varchar(120),
 issuer_address varchar(500),
 series_label varchar(60),
 footer_text varchar(2000),
 legal_notice_text varchar(4000),
 status varchar(10) NOT NULL DEFAULT 'DRAFT' CHECK(status IN('DRAFT','ACTIVE','RETIRED')),
 created_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 approved_by uuid,approved_at timestamptz,retired_at timestamptz,
 PRIMARY KEY(cell_id,facility_id,template_id),
 CONSTRAINT m19_pt_shape CHECK((status='DRAFT')=(approved_by IS NULL) AND (status='RETIRED')=(retired_at IS NOT NULL)),
 CONSTRAINT m19_pt_mc CHECK(approved_by IS NULL OR approved_by<>created_by)
);
-- at most one ACTIVE template per document code and language
CREATE UNIQUE INDEX m19_pt_one_active ON medicuria_operations.m19_print_templates(cell_id,facility_id,doc_code,locale) WHERE status='ACTIVE';

CREATE FUNCTION medicuria_operations.m19_print_template_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
DECLARE strip text[]:=ARRAY['status','approved_by','approved_at','retired_at'];
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm19_print_template_no_delete' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF (to_jsonb(NEW)-strip) IS DISTINCT FROM (to_jsonb(OLD)-strip) THEN
  RAISE EXCEPTION 'm19_print_template_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status='DRAFT' AND NEW.status='ACTIVE' AND NEW.approved_by IS NOT NULL AND NEW.approved_by<>OLD.created_by THEN RETURN NEW; END IF;
 IF OLD.status='ACTIVE' AND NEW.status='RETIRED' AND NEW.retired_at IS NOT NULL
    AND NEW.approved_by IS NOT DISTINCT FROM OLD.approved_by THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'm19_print_template_invalid_transition' USING ERRCODE='integrity_constraint_violation';
END $f$;
CREATE TRIGGER m19_print_templates_guard BEFORE UPDATE OR DELETE ON medicuria_operations.m19_print_templates
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_print_template_guard();
CREATE TRIGGER m19_print_templates_notrunc BEFORE TRUNCATE ON medicuria_operations.m19_print_templates
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m19_forbid_mutation();

-- every generation is a new immutable, digest-stamped copy; copy_no > 1 is printed as DUPLICATE
CREATE TABLE medicuria_operations.m19_print_documents(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 document_id uuid NOT NULL,
 doc_code varchar(16) NOT NULL CHECK(doc_code IN('P10','P11','DOC-M19-07')),
 locale char(2) NOT NULL CHECK(locale IN('en','fr')),
 source_type varchar(16) NOT NULL CHECK(source_type IN('INVOICE','PAYMENT','ACCOUNT')),
 source_id uuid NOT NULL,
 copy_no integer NOT NULL CHECK(copy_no>=1),
 template_id uuid NOT NULL,
 period_from timestamptz,period_until timestamptz,
 snapshot jsonb NOT NULL CHECK(jsonb_typeof(snapshot)='object'),
 body_html text NOT NULL CHECK(length(body_html)>0),
 content_digest char(64) NOT NULL CHECK(content_digest ~ '^[0-9a-f]{64}$'),
 generated_by uuid NOT NULL,generated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,document_id),
 UNIQUE(cell_id,facility_id,doc_code,source_type,source_id,copy_no),
 FOREIGN KEY(cell_id,facility_id,template_id) REFERENCES medicuria_operations.m19_print_templates(cell_id,facility_id,template_id),
 CONSTRAINT m19_pd_source CHECK((doc_code='P10' AND source_type='INVOICE') OR (doc_code='P11' AND source_type='PAYMENT') OR (doc_code='DOC-M19-07' AND source_type='ACCOUNT'))
);
CREATE TRIGGER m19_print_documents_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.m19_print_documents
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_forbid_mutation();
CREATE TRIGGER m19_print_documents_notrunc BEFORE TRUNCATE ON medicuria_operations.m19_print_documents
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m19_forbid_mutation();

DO $g$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['m19_print_templates','m19_print_documents'] LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',t);
  EXECUTE format($p$CREATE POLICY operations_scoped_domain ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime
   USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
   WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)$p$,t);
 END LOOP;
END $g$;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.m19_print_templates TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.m19_print_documents TO medicuria_operations_runtime;
COMMIT;
