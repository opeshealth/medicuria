-- MEDICURIA M28 V012 (additive): the hospital's assigned report forms as data, the facility identity printed on a signed report, and the record of
-- what was taken to DHIS2.
-- A template version is one revision of an official form for one report type: never edited, never deleted. Which version is in force from which
-- month is a separate append-only list, so an earlier version stays readable and a report keeps the version it was prepared with.
-- A report gains the template version it was prepared with (fixed from its first draft) and the facility identity written at the signature (fixed
-- from then on). A transmission is a list of events about one payload, identified by its SHA-256: this schema sends nothing and holds no DHIS2
-- user name, password or token. None of these tables holds a patient name.
BEGIN;

-- ------------------------------------------------------------------ facility settings may now be a text (names, codes, DHIS2 identifiers)
DO $c$
DECLARE check_name text;
BEGIN
 SELECT conname INTO check_name FROM pg_constraint
  WHERE conrelid='medicuria_analytics.facility_settings'::regclass AND contype='c' AND pg_get_constraintdef(oid) LIKE '%jsonb_typeof(value)%';
 IF check_name IS NULL THEN RAISE EXCEPTION 'm28_v012: the value check of facility_settings was not found'; END IF;
 EXECUTE format('ALTER TABLE medicuria_analytics.facility_settings DROP CONSTRAINT %I',check_name);
END $c$;
ALTER TABLE medicuria_analytics.facility_settings ADD CONSTRAINT facility_settings_value_kind
 CHECK(jsonb_typeof(value) IN('number','array','string') AND octet_length(value::text)<=16384);

-- ------------------------------------------------------------------ template versions and their activations
CREATE TABLE medicuria_analytics.stat_templates(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 report_type varchar(24) NOT NULL CHECK(report_type IN('DAILY_CENSUS','DEPARTMENT_STATEMENT','RMA_MONTHLY','MAPE_WEEKLY','MANAGEMENT_MONTHLY','DATA_QUALITY','QUARTERLY','ANNUAL','PROGRAMME_RETURN')),
 form_name varchar(160) NOT NULL CHECK(length(btrim(form_name))>0),
 revision varchar(20) NOT NULL CHECK(revision ~ '^[A-Za-z0-9][A-Za-z0-9_.-]{0,19}$'),
 template_key varchar(60) NOT NULL CHECK(template_key ~ '^[a-z][a-z0-9_.-]{1,59}$'),
 -- the service caps the canonical JSON at 512 KB; the jsonb text form adds spaces, so the database bound is wider
 layout jsonb NOT NULL CHECK(jsonb_typeof(layout)='object' AND octet_length(layout::text)<=1048576),
 layout_sha256 char(64) NOT NULL CHECK(layout_sha256 ~ '^[0-9a-f]{64}$'),
 layout_bytes int NOT NULL CHECK(layout_bytes BETWEEN 2 AND 524288),
 cells int NOT NULL CHECK(cells>=1), mapped_cells int NOT NULL CHECK(mapped_cells>=0),
 created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),
 UNIQUE(cell_id,facility_id,id,report_type),
 UNIQUE(cell_id,facility_id,report_type,revision),
 CHECK(mapped_cells<=cells));
CREATE INDEX stat_templates_type ON medicuria_analytics.stat_templates (cell_id,facility_id,report_type,created_at DESC);

CREATE TABLE medicuria_analytics.stat_template_activations(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 template_id uuid NOT NULL, report_type varchar(24) NOT NULL,
 effective_from date NOT NULL CHECK(extract(day FROM effective_from)=1 AND effective_from BETWEEN DATE '2000-01-01' AND DATE '2100-12-01'),
 activated_by uuid NOT NULL, activated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 -- the order in which activations were recorded: of two for the same month the later one is in force
 seq bigint GENERATED ALWAYS AS IDENTITY,
 FOREIGN KEY(cell_id,facility_id,template_id,report_type) REFERENCES medicuria_analytics.stat_templates(cell_id,facility_id,id,report_type));
CREATE INDEX stat_template_activations_force ON medicuria_analytics.stat_template_activations (cell_id,facility_id,report_type,effective_from DESC,seq DESC);

CREATE TRIGGER stat_templates_immutable BEFORE UPDATE OR DELETE ON medicuria_analytics.stat_templates FOR EACH ROW EXECUTE FUNCTION medicuria_analytics.forbid_mutation();
CREATE TRIGGER stat_templates_no_truncate BEFORE TRUNCATE ON medicuria_analytics.stat_templates FOR EACH STATEMENT EXECUTE FUNCTION medicuria_analytics.forbid_mutation();
CREATE TRIGGER stat_template_activations_immutable BEFORE UPDATE OR DELETE ON medicuria_analytics.stat_template_activations FOR EACH ROW EXECUTE FUNCTION medicuria_analytics.forbid_mutation();
CREATE TRIGGER stat_template_activations_no_truncate BEFORE TRUNCATE ON medicuria_analytics.stat_template_activations FOR EACH STATEMENT EXECUTE FUNCTION medicuria_analytics.forbid_mutation();

-- ------------------------------------------------------------------ a report records its template version and, once signed, the facility identity
ALTER TABLE medicuria_analytics.stat_reports
 ADD COLUMN template_id uuid,
 ADD COLUMN identity jsonb CHECK(identity IS NULL OR (jsonb_typeof(identity)='object' AND octet_length(identity::text)<=8192)),
 ADD CONSTRAINT stat_reports_template FOREIGN KEY(cell_id,facility_id,template_id,report_type) REFERENCES medicuria_analytics.stat_templates(cell_id,facility_id,id,report_type);

-- The V011 rules, with two more: the template version is part of the fixed identity of a report, and the facility identity is written exactly once,
-- in the update that signs the report.
CREATE OR REPLACE FUNCTION medicuria_analytics.protect_stat_report() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP IN('DELETE','TRUNCATE') THEN
  RAISE EXCEPTION 'm28_immutable_record: statistical reports are never deleted' USING ERRCODE='integrity_constraint_violation';
 END IF;
 IF OLD.status='SUPERSEDED' THEN
  RAISE EXCEPTION 'm28_immutable_record: a superseded statistical report is a fixed record' USING ERRCODE='integrity_constraint_violation';
 END IF;
 IF (NEW.id,NEW.cell_id,NEW.facility_id,NEW.report_type,NEW.period_start,NEW.period_end,NEW.revision_no,NEW.template_key,NEW.template_version,NEW.created_by,NEW.created_at)
     IS DISTINCT FROM (OLD.id,OLD.cell_id,OLD.facility_id,OLD.report_type,OLD.period_start,OLD.period_end,OLD.revision_no,OLD.template_key,OLD.template_version,OLD.created_by,OLD.created_at)
    OR NEW.template_id IS DISTINCT FROM OLD.template_id
    OR NEW.supersedes_id IS DISTINCT FROM OLD.supersedes_id OR NEW.reopen_reason IS DISTINCT FROM OLD.reopen_reason OR NEW.version<>OLD.version+1
 THEN RAISE EXCEPTION 'm28_immutable_record: the identity, period and template of a statistical report are fixed' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status IN('APPROVED','SUBMITTED','ACKNOWLEDGED') AND (NEW.content IS DISTINCT FROM OLD.content OR NEW.content_sha256 IS DISTINCT FROM OLD.content_sha256
    OR NEW.changes IS DISTINCT FROM OLD.changes OR NEW.changes_total IS DISTINCT FROM OLD.changes_total OR NEW.cutoff_at IS DISTINCT FROM OLD.cutoff_at
    OR NEW.prepared_by IS DISTINCT FROM OLD.prepared_by OR NEW.ready_at IS DISTINCT FROM OLD.ready_at OR NEW.approved_by IS DISTINCT FROM OLD.approved_by
    OR NEW.approved_at IS DISTINCT FROM OLD.approved_at OR NEW.approval_note IS DISTINCT FROM OLD.approval_note OR NEW.identity IS DISTINCT FROM OLD.identity)
 THEN RAISE EXCEPTION 'm28_immutable_record: a signed statistical report is immutable' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status NOT IN('APPROVED','SUBMITTED','ACKNOWLEDGED') AND ((NEW.status='APPROVED')<>(NEW.identity IS NOT NULL))
 THEN RAISE EXCEPTION 'm28_immutable_record: the facility identity of a statistical report is written at its signature, and only then' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.submitted_at IS NOT NULL AND (NEW.submitted_by IS DISTINCT FROM OLD.submitted_by OR NEW.submitted_at IS DISTINCT FROM OLD.submitted_at
    OR NEW.submission_route IS DISTINCT FROM OLD.submission_route OR NEW.recipient IS DISTINCT FROM OLD.recipient)
 THEN RAISE EXCEPTION 'm28_immutable_record: a recorded submission is fixed' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.acknowledged_at IS NOT NULL AND (NEW.acknowledged_at IS DISTINCT FROM OLD.acknowledged_at OR NEW.receipt_ref IS DISTINCT FROM OLD.receipt_ref)
 THEN RAISE EXCEPTION 'm28_immutable_record: a recorded acknowledgement is fixed' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NOT ((OLD.status='DRAFT' AND NEW.status IN('DRAFT','READY')) OR (OLD.status='READY' AND NEW.status IN('APPROVED','RETURNED'))
    OR (OLD.status='RETURNED' AND NEW.status='DRAFT') OR (OLD.status='APPROVED' AND NEW.status IN('SUBMITTED','SUPERSEDED'))
    OR (OLD.status='SUBMITTED' AND NEW.status IN('ACKNOWLEDGED','SUPERSEDED')) OR (OLD.status='ACKNOWLEDGED' AND NEW.status='SUPERSEDED'))
 THEN RAISE EXCEPTION 'm28_invalid_transition: % -> %',OLD.status,NEW.status USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION medicuria_analytics.protect_stat_report() FROM PUBLIC;

-- ------------------------------------------------------------------ transmissions: an append-only list of events about one payload
-- The first event of an attempt (seq 1, id = attempt_id) is QUEUED: a submitter took that payload to send. Each later event records what happened to it.
CREATE TABLE medicuria_analytics.stat_report_transmissions(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, report_id uuid NOT NULL,
 attempt_id uuid NOT NULL, seq int NOT NULL CHECK(seq BETWEEN 1 AND 3),
 revision_no int NOT NULL CHECK(revision_no>=1),
 payload_sha256 char(64) NOT NULL CHECK(payload_sha256 ~ '^[0-9a-f]{64}$'),
 channel varchar(16) NOT NULL CHECK(channel IN('MANUAL_UPLOAD')),
 status varchar(8) NOT NULL CHECK(status IN('QUEUED','SENT','ACCEPTED','REJECTED','FAILED')),
 data_values int NOT NULL CHECK(data_values BETWEEN 1 AND 100000),
 response_summary varchar(1000) CHECK(response_summary IS NULL OR length(btrim(response_summary))>0),
 imported int CHECK(imported IS NULL OR imported BETWEEN 0 AND 1000000), updated int CHECK(updated IS NULL OR updated BETWEEN 0 AND 1000000),
 ignored int CHECK(ignored IS NULL OR ignored BETWEEN 0 AND 1000000), deleted int CHECK(deleted IS NULL OR deleted BETWEEN 0 AND 1000000),
 actor_id uuid NOT NULL, occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 ord bigint GENERATED ALWAYS AS IDENTITY,
 UNIQUE(cell_id,facility_id,id),
 UNIQUE(cell_id,facility_id,attempt_id,seq),
 FOREIGN KEY(cell_id,facility_id,report_id) REFERENCES medicuria_analytics.stat_reports(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,attempt_id) REFERENCES medicuria_analytics.stat_report_transmissions(cell_id,facility_id,id),
 CONSTRAINT stat_transmission_first_event CHECK((seq=1)=(id=attempt_id) AND (seq=1)=(status='QUEUED')),
 CONSTRAINT stat_transmission_queued_bare CHECK(status<>'QUEUED' OR (response_summary IS NULL AND imported IS NULL AND updated IS NULL AND ignored IS NULL AND deleted IS NULL)),
 CONSTRAINT stat_transmission_refusal_explained CHECK(status NOT IN('REJECTED','FAILED') OR response_summary IS NOT NULL));
CREATE INDEX stat_report_transmissions_report ON medicuria_analytics.stat_report_transmissions (cell_id,facility_id,report_id,ord);

CREATE FUNCTION medicuria_analytics.check_stat_transmission() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE report record; previous record;
BEGIN
 IF NEW.seq=1 THEN
  SELECT status,revision_no INTO report FROM medicuria_analytics.stat_reports WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND id=NEW.report_id;
  IF NOT FOUND OR report.status NOT IN('APPROVED','SUBMITTED','ACKNOWLEDGED') OR report.revision_no<>NEW.revision_no THEN
   RAISE EXCEPTION 'm28_invalid_transition: only the signed revision in force is transmitted' USING ERRCODE='integrity_constraint_violation';
  END IF;
  RETURN NEW;
 END IF;
 SELECT report_id,revision_no,payload_sha256,channel,data_values,status INTO previous FROM medicuria_analytics.stat_report_transmissions
  WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND attempt_id=NEW.attempt_id AND seq=NEW.seq-1;
 IF NOT FOUND OR (previous.report_id,previous.revision_no,previous.payload_sha256,previous.channel,previous.data_values)
     IS DISTINCT FROM (NEW.report_id,NEW.revision_no,NEW.payload_sha256,NEW.channel,NEW.data_values) THEN
  RAISE EXCEPTION 'm28_immutable_record: an outcome belongs to the payload that was queued' USING ERRCODE='integrity_constraint_violation';
 END IF;
 IF NOT ((previous.status='QUEUED' AND NEW.status IN('SENT','ACCEPTED','REJECTED','FAILED')) OR (previous.status='SENT' AND NEW.status IN('ACCEPTED','REJECTED','FAILED'))) THEN
  RAISE EXCEPTION 'm28_invalid_transition: % -> %',previous.status,NEW.status USING ERRCODE='integrity_constraint_violation';
 END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER stat_report_transmissions_check BEFORE INSERT ON medicuria_analytics.stat_report_transmissions FOR EACH ROW EXECUTE FUNCTION medicuria_analytics.check_stat_transmission();
CREATE TRIGGER stat_report_transmissions_immutable BEFORE UPDATE OR DELETE ON medicuria_analytics.stat_report_transmissions FOR EACH ROW EXECUTE FUNCTION medicuria_analytics.forbid_mutation();
CREATE TRIGGER stat_report_transmissions_no_truncate BEFORE TRUNCATE ON medicuria_analytics.stat_report_transmissions FOR EACH STATEMENT EXECUTE FUNCTION medicuria_analytics.forbid_mutation();
REVOKE ALL ON FUNCTION medicuria_analytics.check_stat_transmission() FROM PUBLIC;

-- ------------------------------------------------------------------ grants and forced RLS
DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['stat_templates','stat_template_activations','stat_report_transmissions'] LOOP
  EXECUTE format('ALTER TABLE medicuria_analytics.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_analytics.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_analytics.%I FROM PUBLIC',rel);
  EXECUTE format('CREATE POLICY analytics_scoped_access ON medicuria_analytics.%I FOR ALL TO medicuria_analytics_runtime '||
   'USING (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
 END LOOP;
END $rls$;
GRANT SELECT,INSERT ON medicuria_analytics.stat_templates, medicuria_analytics.stat_template_activations, medicuria_analytics.stat_report_transmissions TO medicuria_analytics_runtime;
-- The M39 cell write fence covers the new tables as well.
SELECT medicuria_analytics_fence.m39_attach_cell_write_fence();
COMMIT;
