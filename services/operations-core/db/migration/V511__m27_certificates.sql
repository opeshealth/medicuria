-- MEDICURIA M27 - V511: medical certificate of cause of death (WHO international form, MCCD) on a mortuary case, the patient medical
-- certificate / sick note, coroner or police referral references, and their stored, verifiable printouts. Additive only.
-- Built at the product owner's direction (2026-12-11). M27 source attribution stays under Issue #71: nothing here is clinical approval.
--  * Certificates are written by the restricted runtime under the same cell/facility RLS as the mortuary tables.
--  * A SIGNED certificate is immutable. A correction is a NEW version linked to the previous one with a reason; nothing is updated in place.
--  * No ICD-10 code list is seeded: a code is stored as typed and only its FORMAT is checked.
--  * A death whose manner is accident, suicide, homicide or pending investigation needs a recorded coroner/police referral reference
--    before the body can be handed over (checked by the API and by the trigger on mortuary_cases below).
--  * Print templates ship EMPTY (maker-checker, as V124): no legal wording is seeded, so nothing prints until a facility approves one.
BEGIN;

CREATE FUNCTION medicuria_operations.m27_certificate_forbid_mutation() RETURNS trigger
LANGUAGE plpgsql AS $f$
BEGIN
 RAISE EXCEPTION 'm27_certificate_record_append_only' USING ERRCODE='integrity_constraint_violation';
END $f$;

-- ------------------------------------------------------------------ death certificate (MCCD)
CREATE TABLE medicuria_operations.m27_death_certificates(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 certificate_id uuid NOT NULL,
 case_id uuid NOT NULL,
 decedent_ref uuid NOT NULL,
 version_no integer NOT NULL CHECK(version_no>=1),
 previous_certificate_id uuid,
 amendment_reason varchar(1000),
 status varchar(8) NOT NULL DEFAULT 'DRAFT' CHECK(status IN('DRAFT','SIGNED')),
 death_at timestamptz NOT NULL,
 place_of_death varchar(24) NOT NULL CHECK(place_of_death IN('HEALTH_FACILITY','HOME','PUBLIC_PLACE','OTHER','UNKNOWN')),
 place_detail varchar(300),
 manner varchar(24) NOT NULL CHECK(manner IN('NATURAL','ACCIDENT','SUICIDE','HOMICIDE','PENDING_INVESTIGATION','UNKNOWN')),
 cause_a varchar(500) NOT NULL CHECK(length(btrim(cause_a))>0),interval_a varchar(60),icd_a varchar(8),
 cause_b varchar(500),interval_b varchar(60),icd_b varchar(8),
 cause_c varchar(500),interval_c varchar(60),icd_c varchar(8),
 cause_d varchar(500),interval_d varchar(60),icd_d varchar(8),
 contributing_conditions varchar(1000),
 autopsy_requested boolean NOT NULL,
 autopsy_performed boolean NOT NULL,
 pregnancy_status varchar(24) NOT NULL CHECK(pregnancy_status IN
  ('NOT_APPLICABLE','NOT_PREGNANT','PREGNANT_AT_DEATH','WITHIN_42_DAYS','DAYS_43_TO_1_YEAR','UNKNOWN')),
 referral_required boolean GENERATED ALWAYS AS (manner IN('ACCIDENT','SUICIDE','HOMICIDE','PENDING_INVESTIGATION')) STORED,
 certifier_id uuid NOT NULL,
 content_sha256 char(64) NOT NULL CHECK(content_sha256 ~ '^[0-9a-f]{64}$'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 signed_by uuid,signed_at timestamptz,
 PRIMARY KEY(cell_id,facility_id,certificate_id),
 FOREIGN KEY(cell_id,facility_id,case_id) REFERENCES medicuria_operations.mortuary_cases(cell_id,facility_id,case_id),
 FOREIGN KEY(cell_id,facility_id,previous_certificate_id) REFERENCES medicuria_operations.m27_death_certificates(cell_id,facility_id,certificate_id),
 UNIQUE(cell_id,facility_id,previous_certificate_id),
 UNIQUE(cell_id,facility_id,case_id,version_no),
 CONSTRAINT m27_dc_version_chain CHECK((version_no=1)=(previous_certificate_id IS NULL)
  AND (previous_certificate_id IS NULL)=(amendment_reason IS NULL)),
 CONSTRAINT m27_dc_amend_reason CHECK(amendment_reason IS NULL OR length(btrim(amendment_reason))>0),
 CONSTRAINT m27_dc_signed_shape CHECK((status='SIGNED')=(signed_by IS NOT NULL AND signed_at IS NOT NULL)),
 CONSTRAINT m27_dc_signed_by_certifier CHECK(signed_by IS NULL OR signed_by=certifier_id),
 CONSTRAINT m27_dc_chain_order CHECK((cause_b IS NULL OR cause_a IS NOT NULL) AND (cause_c IS NULL OR cause_b IS NOT NULL)
  AND (cause_d IS NULL OR cause_c IS NOT NULL)),
 CONSTRAINT m27_dc_icd_format CHECK(
  (icd_a IS NULL OR icd_a ~ '^[A-Z][0-9][0-9A-Z](\.[0-9A-Z]{1,4})?$') AND (icd_b IS NULL OR icd_b ~ '^[A-Z][0-9][0-9A-Z](\.[0-9A-Z]{1,4})?$') AND
  (icd_c IS NULL OR icd_c ~ '^[A-Z][0-9][0-9A-Z](\.[0-9A-Z]{1,4})?$') AND (icd_d IS NULL OR icd_d ~ '^[A-Z][0-9][0-9A-Z](\.[0-9A-Z]{1,4})?$'))
);
-- one original per case and at most one open draft per case
CREATE UNIQUE INDEX m27_dc_one_original ON medicuria_operations.m27_death_certificates(cell_id,facility_id,case_id) WHERE previous_certificate_id IS NULL;
CREATE UNIQUE INDEX m27_dc_one_draft ON medicuria_operations.m27_death_certificates(cell_id,facility_id,case_id) WHERE status='DRAFT';
CREATE INDEX fkx_m27_dc_case ON medicuria_operations.m27_death_certificates(cell_id,facility_id,case_id);

CREATE FUNCTION medicuria_operations.m27_death_certificate_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
DECLARE prev record;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm27_death_certificate_no_delete' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'DRAFT' THEN RAISE EXCEPTION 'm27_death_certificate_insert_draft_only' USING ERRCODE='integrity_constraint_violation'; END IF;
  IF NEW.previous_certificate_id IS NOT NULL THEN
   SELECT * INTO prev FROM medicuria_operations.m27_death_certificates
    WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND certificate_id=NEW.previous_certificate_id;
   IF NOT FOUND OR prev.status<>'SIGNED' OR prev.case_id<>NEW.case_id OR prev.decedent_ref<>NEW.decedent_ref OR NEW.version_no<>prev.version_no+1 THEN
    RAISE EXCEPTION 'm27_death_certificate_amendment_invalid' USING ERRCODE='integrity_constraint_violation'; END IF;
  END IF;
  RETURN NEW;
 END IF;
 -- referral_required is a stored generated column: not yet computed in NEW of a BEFORE trigger, so it is left out of the comparison
 IF OLD.status='SIGNED' THEN RAISE EXCEPTION 'm27_death_certificate_signed_immutable' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF (to_jsonb(NEW)-ARRAY['status','signed_by','signed_at','referral_required']) IS DISTINCT FROM
    (to_jsonb(OLD)-ARRAY['status','signed_by','signed_at','referral_required'])
    OR NEW.status<>'SIGNED' THEN
  RAISE EXCEPTION 'm27_death_certificate_draft_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m27_death_certificates_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_operations.m27_death_certificates
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m27_death_certificate_guard();
CREATE TRIGGER m27_death_certificates_notrunc BEFORE TRUNCATE ON medicuria_operations.m27_death_certificates
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m27_certificate_forbid_mutation();

-- coroner / police referral reference for an unnatural or uninvestigated death (append-only)
CREATE TABLE medicuria_operations.m27_death_referrals(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 referral_id uuid NOT NULL,
 case_id uuid NOT NULL,
 certificate_id uuid NOT NULL,
 authority_kind varchar(12) NOT NULL CHECK(authority_kind IN('CORONER','POLICE','PROSECUTOR')),
 referral_ref varchar(160) NOT NULL CHECK(referral_ref ~ '^[A-Za-z0-9_.:/-]{1,160}$'),
 recorded_by uuid NOT NULL,recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,referral_id),
 UNIQUE(cell_id,facility_id,case_id,authority_kind,referral_ref),
 FOREIGN KEY(cell_id,facility_id,case_id) REFERENCES medicuria_operations.mortuary_cases(cell_id,facility_id,case_id),
 FOREIGN KEY(cell_id,facility_id,certificate_id) REFERENCES medicuria_operations.m27_death_certificates(cell_id,facility_id,certificate_id)
);
CREATE INDEX fkx_m27_dr_certificate ON medicuria_operations.m27_death_referrals(cell_id,facility_id,certificate_id);
CREATE TRIGGER m27_death_referrals_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.m27_death_referrals
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m27_certificate_forbid_mutation();
CREATE TRIGGER m27_death_referrals_notrunc BEFORE TRUNCATE ON medicuria_operations.m27_death_referrals
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m27_certificate_forbid_mutation();

-- Release fence at the database: a case whose latest SIGNED certificate needs a referral cannot become RELEASED without one.
CREATE FUNCTION medicuria_operations.m27_release_referral_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER AS $f$
DECLARE needed boolean;
BEGIN
 IF NEW.state='RELEASED' AND OLD.state IS DISTINCT FROM 'RELEASED' THEN
  SELECT d.referral_required INTO needed FROM medicuria_operations.m27_death_certificates d
   WHERE d.cell_id=NEW.cell_id AND d.facility_id=NEW.facility_id AND d.case_id=NEW.case_id AND d.status='SIGNED'
   ORDER BY d.version_no DESC LIMIT 1;
  IF needed AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m27_death_referrals r
     WHERE r.cell_id=NEW.cell_id AND r.facility_id=NEW.facility_id AND r.case_id=NEW.case_id) THEN
   RAISE EXCEPTION 'mortuary_release_blocked_by_referral' USING ERRCODE='23514';
  END IF;
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m27_release_referral_guard BEFORE UPDATE ON medicuria_operations.mortuary_cases
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m27_release_referral_guard();

-- ------------------------------------------------------------------ medical certificate / sick note
CREATE TABLE medicuria_operations.m27_medical_certificates(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 certificate_id uuid NOT NULL,
 patient_ref uuid NOT NULL,
 encounter_ref uuid,
 kind varchar(16) NOT NULL CHECK(kind IN('FIT_FOR_WORK','UNFIT_FOR_WORK','ATTENDANCE')),
 valid_from date NOT NULL,
 valid_to date,
 extension_reason varchar(1000),
 diagnosis varchar(500),
 diagnosis_icd varchar(8) CHECK(diagnosis_icd IS NULL OR diagnosis_icd ~ '^[A-Z][0-9][0-9A-Z](\.[0-9A-Z]{1,4})?$'),
 disclose_diagnosis boolean NOT NULL DEFAULT false,
 remarks varchar(1000),
 status varchar(8) NOT NULL DEFAULT 'DRAFT' CHECK(status IN('DRAFT','SIGNED','VOIDED')),
 certifier_id uuid NOT NULL,
 content_sha256 char(64) NOT NULL CHECK(content_sha256 ~ '^[0-9a-f]{64}$'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 signed_by uuid,signed_at timestamptz,
 voided_by uuid,voided_at timestamptz,void_reason varchar(1000),
 PRIMARY KEY(cell_id,facility_id,certificate_id),
 CONSTRAINT m27_mc_unfit_period CHECK(kind<>'UNFIT_FOR_WORK' OR valid_to IS NOT NULL),
 CONSTRAINT m27_mc_period_order CHECK(valid_to IS NULL OR valid_to>=valid_from),
 CONSTRAINT m27_mc_period_bound CHECK(valid_to IS NULL OR valid_to-valid_from<90
  OR (extension_reason IS NOT NULL AND length(btrim(extension_reason))>0 AND valid_to-valid_from<366)),
 CONSTRAINT m27_mc_signed_shape CHECK((status IN('SIGNED','VOIDED'))=(signed_by IS NOT NULL AND signed_at IS NOT NULL)),
 CONSTRAINT m27_mc_signed_by_certifier CHECK(signed_by IS NULL OR signed_by=certifier_id),
 CONSTRAINT m27_mc_void_shape CHECK((status='VOIDED')=(voided_by IS NOT NULL AND voided_at IS NOT NULL AND void_reason IS NOT NULL
  AND length(btrim(void_reason))>0))
);
CREATE INDEX m27_mc_patient ON medicuria_operations.m27_medical_certificates(cell_id,facility_id,patient_ref,created_at DESC);

CREATE FUNCTION medicuria_operations.m27_medical_certificate_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
DECLARE strip text[]:=ARRAY['status','signed_by','signed_at','voided_by','voided_at','void_reason'];
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm27_medical_certificate_no_delete' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'DRAFT' THEN RAISE EXCEPTION 'm27_medical_certificate_insert_draft_only' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 IF (to_jsonb(NEW)-strip) IS DISTINCT FROM (to_jsonb(OLD)-strip) THEN
  RAISE EXCEPTION 'm27_medical_certificate_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status='DRAFT' AND NEW.status='SIGNED' AND NEW.voided_by IS NULL THEN RETURN NEW; END IF;
 IF OLD.status='SIGNED' AND NEW.status='VOIDED' AND NEW.signed_by=OLD.signed_by AND NEW.signed_at=OLD.signed_at THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'm27_medical_certificate_invalid_transition' USING ERRCODE='integrity_constraint_violation';
END $f$;
CREATE TRIGGER m27_medical_certificates_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_operations.m27_medical_certificates
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m27_medical_certificate_guard();
CREATE TRIGGER m27_medical_certificates_notrunc BEFORE TRUNCATE ON medicuria_operations.m27_medical_certificates
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m27_certificate_forbid_mutation();

-- ------------------------------------------------------------------ idempotency, audit, outbox
CREATE TABLE medicuria_operations.m27_certificate_commands(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 actor_id uuid NOT NULL,command_id uuid NOT NULL,
 request_sha256 char(64) NOT NULL CHECK(request_sha256 ~ '^[0-9a-f]{64}$'),
 result_type varchar(24),result_id uuid,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,actor_id,command_id),
 CHECK((result_type IS NULL)=(result_id IS NULL))
);
CREATE TABLE medicuria_operations.m27_certificate_audit_events(
 event_id uuid NOT NULL,
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 subject_type varchar(24) NOT NULL CHECK(subject_type IN('DEATH_CERTIFICATE','MEDICAL_CERTIFICATE','DEATH_REFERRAL','PRINT_TEMPLATE','PRINT_DOCUMENT')),
 subject_id uuid NOT NULL,
 action varchar(32) NOT NULL,
 actor_id uuid NOT NULL,command_id uuid NOT NULL,
 details_sha256 char(64) NOT NULL CHECK(details_sha256 ~ '^[0-9a-f]{64}$'),
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,event_id)
);
CREATE INDEX m27_cert_audit_subject ON medicuria_operations.m27_certificate_audit_events(cell_id,facility_id,subject_id,occurred_at);
CREATE TABLE medicuria_operations.m27_certificate_outbox(
 event_id uuid NOT NULL,
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 event_type varchar(48) NOT NULL,
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 published_at timestamptz,
 PRIMARY KEY(cell_id,facility_id,event_id),
 FOREIGN KEY(cell_id,facility_id,event_id) REFERENCES medicuria_operations.m27_certificate_audit_events(cell_id,facility_id,event_id),
 -- no clinical narrative leaves through the outbox
 CHECK(NOT(payload ? 'cause') AND NOT(payload ? 'diagnosis') AND NOT(payload ? 'name'))
);
CREATE INDEX m27_cert_pending_events ON medicuria_operations.m27_certificate_outbox(created_at,event_id) WHERE published_at IS NULL;
CREATE TRIGGER m27_certificate_audit_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.m27_certificate_audit_events
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m27_certificate_forbid_mutation();
CREATE TRIGGER m27_certificate_audit_notrunc BEFORE TRUNCATE ON medicuria_operations.m27_certificate_audit_events
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m27_certificate_forbid_mutation();

-- ------------------------------------------------------------------ print templates (maker-checker) and stored printouts
CREATE TABLE medicuria_operations.m27_print_templates(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 template_id uuid NOT NULL,
 doc_code varchar(16) NOT NULL CHECK(doc_code IN('M27-MCCD','M27-MEDCERT')),
 locale char(2) NOT NULL CHECK(locale IN('en','fr')),
 issuer_name varchar(240) NOT NULL CHECK(length(btrim(issuer_name))>0),
 issuer_address varchar(500),
 footer_text varchar(2000),
 legal_notice_text varchar(4000),
 status varchar(10) NOT NULL DEFAULT 'DRAFT' CHECK(status IN('DRAFT','ACTIVE','RETIRED')),
 created_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 approved_by uuid,approved_at timestamptz,retired_at timestamptz,
 PRIMARY KEY(cell_id,facility_id,template_id),
 CONSTRAINT m27_pt_shape CHECK((status='DRAFT')=(approved_by IS NULL) AND (status='RETIRED')=(retired_at IS NOT NULL)),
 CONSTRAINT m27_pt_mc CHECK(approved_by IS NULL OR approved_by<>created_by)
);
CREATE UNIQUE INDEX m27_pt_one_active ON medicuria_operations.m27_print_templates(cell_id,facility_id,doc_code,locale) WHERE status='ACTIVE';
CREATE FUNCTION medicuria_operations.m27_print_template_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
DECLARE strip text[]:=ARRAY['status','approved_by','approved_at','retired_at'];
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm27_print_template_no_delete' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF (to_jsonb(NEW)-strip) IS DISTINCT FROM (to_jsonb(OLD)-strip) THEN
  RAISE EXCEPTION 'm27_print_template_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status='DRAFT' AND NEW.status='ACTIVE' AND NEW.approved_by IS NOT NULL AND NEW.approved_by<>OLD.created_by THEN RETURN NEW; END IF;
 IF OLD.status='ACTIVE' AND NEW.status='RETIRED' AND NEW.retired_at IS NOT NULL
    AND NEW.approved_by IS NOT DISTINCT FROM OLD.approved_by THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'm27_print_template_invalid_transition' USING ERRCODE='integrity_constraint_violation';
END $f$;
CREATE TRIGGER m27_print_templates_guard BEFORE UPDATE OR DELETE ON medicuria_operations.m27_print_templates
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m27_print_template_guard();
CREATE TRIGGER m27_print_templates_notrunc BEFORE TRUNCATE ON medicuria_operations.m27_print_templates
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m27_certificate_forbid_mutation();

CREATE TABLE medicuria_operations.m27_print_documents(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 document_id uuid NOT NULL,
 doc_code varchar(16) NOT NULL CHECK(doc_code IN('M27-MCCD','M27-MEDCERT')),
 locale char(2) NOT NULL CHECK(locale IN('en','fr')),
 source_id uuid NOT NULL,
 copy_kind varchar(8) NOT NULL CHECK(copy_kind IN('FULL','EMPLOYER')),
 copy_no integer NOT NULL CHECK(copy_no>=1),
 template_id uuid NOT NULL,
 snapshot jsonb NOT NULL CHECK(jsonb_typeof(snapshot)='object'),
 body_html text NOT NULL CHECK(length(body_html)>0),
 content_digest char(64) NOT NULL CHECK(content_digest ~ '^[0-9a-f]{64}$'),
 generated_by uuid NOT NULL,generated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,document_id),
 UNIQUE(cell_id,facility_id,doc_code,source_id,copy_kind,copy_no),
 FOREIGN KEY(cell_id,facility_id,template_id) REFERENCES medicuria_operations.m27_print_templates(cell_id,facility_id,template_id),
 CONSTRAINT m27_pd_copy_kind CHECK(doc_code='M27-MEDCERT' OR copy_kind='FULL')
);
CREATE INDEX fkx_m27_pd_template ON medicuria_operations.m27_print_documents(cell_id,facility_id,template_id);
CREATE TRIGGER m27_print_documents_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.m27_print_documents
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m27_certificate_forbid_mutation();
CREATE TRIGGER m27_print_documents_notrunc BEFORE TRUNCATE ON medicuria_operations.m27_print_documents
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m27_certificate_forbid_mutation();

-- ------------------------------------------------------------------ always-on cell/facility isolation
DO $g$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['m27_death_certificates','m27_death_referrals','m27_medical_certificates','m27_certificate_commands',
  'm27_certificate_audit_events','m27_certificate_outbox','m27_print_templates','m27_print_documents'] LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',t);
  EXECUTE format($p$CREATE POLICY m27_certificate_cell_facility ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime
   USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
   WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)$p$,t);
 END LOOP;
END $g$;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.m27_death_certificates TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.m27_death_referrals TO medicuria_operations_runtime;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.m27_medical_certificates TO medicuria_operations_runtime;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.m27_certificate_commands TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.m27_certificate_audit_events TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.m27_certificate_outbox TO medicuria_operations_runtime;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.m27_print_templates TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.m27_print_documents TO medicuria_operations_runtime;
COMMIT;
