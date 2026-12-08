-- MEDICURIA M28 V011 (additive): the hospital statistician's report workflow.
-- A statistical report is a SNAPSHOT of aggregate figures for one report type and period, prepared by one person and signed by another.
-- From the signature on, the figures, their SHA-256, the period, the template and the signature never change: a correction is a NEW revision that
-- points at the signed one, and the signed one only gains the status SUPERSEDED when the revision is itself signed. Submission is a recorded
-- statement that a transmission or handover happened; this schema transmits nothing. Prints and exports are delivery events, kept apart from the status.
-- Totals copied from a paper register and correction requests are kept beside the reports. None of these tables holds a patient or staff name.
BEGIN;
CREATE TABLE medicuria_analytics.stat_reports(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 report_type varchar(24) NOT NULL CHECK(report_type IN('DAILY_CENSUS','DEPARTMENT_STATEMENT','RMA_MONTHLY','MAPE_WEEKLY','MANAGEMENT_MONTHLY','DATA_QUALITY','QUARTERLY','ANNUAL','PROGRAMME_RETURN')),
 period_start date NOT NULL, period_end date NOT NULL,
 revision_no int NOT NULL CHECK(revision_no>=1), supersedes_id uuid,
 status varchar(12) NOT NULL CHECK(status IN('DRAFT','READY','APPROVED','SUBMITTED','ACKNOWLEDGED','RETURNED','SUPERSEDED')),
 template_key varchar(64) NOT NULL CHECK(template_key ~ '^[A-Za-z][A-Za-z0-9_.-]{1,63}$'),
 template_version varchar(20) NOT NULL CHECK(template_version ~ '^[A-Za-z0-9][A-Za-z0-9_.-]{0,19}$'),
 -- the service caps the canonical JSON at 2 MB; the jsonb text form adds spaces, so the database bound is wider
 content jsonb NOT NULL CHECK(jsonb_typeof(content)='object' AND octet_length(content::text)<=4194304),
 content_sha256 char(64) NOT NULL CHECK(content_sha256 ~ '^[0-9a-f]{64}$'),
 changes jsonb CHECK(changes IS NULL OR (jsonb_typeof(changes)='array' AND jsonb_array_length(changes)<=500)),
 changes_total int CHECK(changes_total IS NULL OR changes_total>=0),
 cutoff_at timestamptz NOT NULL,
 prepared_by uuid NOT NULL, ready_at timestamptz,
 approved_by uuid, approved_at timestamptz, approval_note varchar(500),
 submitted_by uuid, submitted_at timestamptz,
 submission_route varchar(20) CHECK(submission_route IN('DHIS2_ENTRY','DISTRICT_HANDOVER','EMAIL','PAPER','OTHER')),
 recipient varchar(200) CHECK(recipient IS NULL OR length(btrim(recipient))>0),
 receipt_ref varchar(200) CHECK(receipt_ref IS NULL OR length(btrim(receipt_ref))>0),
 acknowledged_at timestamptz,
 reopen_reason varchar(500),
 created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(), version bigint NOT NULL CHECK(version>=1),
 UNIQUE(cell_id,facility_id,id),
 -- one chain per report type and period, and at most one open revision of a signed report
 UNIQUE(cell_id,facility_id,report_type,period_start,period_end,revision_no),
 UNIQUE(cell_id,facility_id,supersedes_id),
 FOREIGN KEY(cell_id,facility_id,supersedes_id) REFERENCES medicuria_analytics.stat_reports(cell_id,facility_id,id),
 CHECK(period_end>=period_start),
 CONSTRAINT stat_revision_chain CHECK((revision_no=1)=(supersedes_id IS NULL) AND (supersedes_id IS NULL)=(reopen_reason IS NULL)
   AND (reopen_reason IS NULL OR char_length(btrim(reopen_reason))>=10)),
 CONSTRAINT stat_changes_only_on_revisions CHECK(supersedes_id IS NOT NULL OR (changes IS NULL AND changes_total IS NULL)),
 CONSTRAINT stat_approver_independent CHECK(approved_by IS NULL OR approved_by<>prepared_by),
 CONSTRAINT stat_signed CHECK((approved_by IS NULL)=(approved_at IS NULL)
   AND ((status IN('APPROVED','SUBMITTED','ACKNOWLEDGED','SUPERSEDED'))=(approved_by IS NOT NULL))
   AND (status IN('DRAFT','RETURNED') OR ready_at IS NOT NULL)),
 CONSTRAINT stat_returned_has_reason CHECK(status<>'RETURNED' OR length(btrim(coalesce(approval_note,'')))>0),
 CONSTRAINT stat_submission_stated CHECK((submitted_at IS NULL)=(submitted_by IS NULL) AND (submitted_at IS NULL)=(submission_route IS NULL)
   AND (submitted_at IS NULL)=(recipient IS NULL) AND (status NOT IN('SUBMITTED','ACKNOWLEDGED') OR submitted_at IS NOT NULL)
   AND (submitted_at IS NULL OR approved_at IS NOT NULL) AND (acknowledged_at IS NULL OR submitted_at IS NOT NULL)
   AND (status<>'ACKNOWLEDGED' OR acknowledged_at IS NOT NULL) AND (status<>'SUBMITTED' OR acknowledged_at IS NULL)
   AND (receipt_ref IS NULL OR submitted_at IS NOT NULL)));
CREATE INDEX stat_reports_period ON medicuria_analytics.stat_reports (cell_id,facility_id,period_end DESC,report_type);

-- delivery events: who printed or exported which revision and when; never a status of the report
CREATE TABLE medicuria_analytics.stat_report_outputs(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, report_id uuid NOT NULL,
 kind varchar(12) NOT NULL CHECK(kind IN('PRINT','EXPORT_CSV','EXPORT_XLSX','EXPORT_PDF')),
 revision_no int NOT NULL CHECK(revision_no>=1), content_sha256 char(64) NOT NULL CHECK(content_sha256 ~ '^[0-9a-f]{64}$'),
 row_count int NOT NULL CHECK(row_count BETWEEN 0 AND 100000),
 actor_id uuid NOT NULL, occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,facility_id,report_id) REFERENCES medicuria_analytics.stat_reports(cell_id,facility_id,id));
CREATE INDEX stat_report_outputs_report ON medicuria_analytics.stat_report_outputs (cell_id,facility_id,report_id,occurred_at);

-- totals copied from a paper register, entered by one person and reviewed by another; append-only apart from the review
CREATE TABLE medicuria_analytics.stat_manual_entries(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 area varchar(20) NOT NULL CHECK(area ~ '^[a-z]{3,20}$'),
 indicator_key varchar(81) NOT NULL CHECK(indicator_key ~ '^[a-z]{3,20}\.[a-z][a-z0-9_]{0,59}$'),
 breakdown jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(breakdown)='object' AND octet_length(breakdown::text)<=1024),
 period_start date NOT NULL, period_end date NOT NULL,
 register_name varchar(160) NOT NULL CHECK(length(btrim(register_name))>0),
 service varchar(80) CHECK(service IS NULL OR length(btrim(service))>0),
 value numeric(24,6) NOT NULL CHECK(value>=0),
 coverage varchar(8) NOT NULL CHECK(coverage IN('FULL','PARTIAL')),
 note varchar(500),
 entered_by uuid NOT NULL, entered_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 status varchar(8) NOT NULL CHECK(status IN('ENTERED','REVIEWED','REJECTED')),
 reviewed_by uuid, reviewed_at timestamptz, review_note varchar(500),
 UNIQUE(cell_id,facility_id,id),
 CHECK(period_end>=period_start),
 CONSTRAINT stat_manual_partial_explained CHECK(coverage='FULL' OR length(btrim(coalesce(note,'')))>0),
 CONSTRAINT stat_manual_reviewer_independent CHECK(reviewed_by IS NULL OR reviewed_by<>entered_by),
 CONSTRAINT stat_manual_review_state CHECK((status='ENTERED')=(reviewed_by IS NULL) AND (reviewed_by IS NULL)=(reviewed_at IS NULL)
   AND (status<>'ENTERED' OR review_note IS NULL) AND (status<>'REJECTED' OR length(btrim(coalesce(review_note,'')))>0)));
CREATE INDEX stat_manual_entries_period ON medicuria_analytics.stat_manual_entries (cell_id,facility_id,area,period_end DESC);

-- a figure that looks wrong is sent back to the service that owns the record; the reference points at a report line, never at a person
CREATE TABLE medicuria_analytics.stat_corrections(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 area varchar(20) NOT NULL CHECK(area ~ '^[a-z]{3,20}$'),
 indicator_key varchar(81) CHECK(indicator_key IS NULL OR indicator_key ~ '^[a-z]{3,20}\.[a-z][a-z0-9_]{0,59}$'),
 source_ref varchar(120) NOT NULL CHECK(source_ref ~ '^[A-Za-z0-9][A-Za-z0-9._:/#-]{0,119}$'),
 issue varchar(500) NOT NULL CHECK(length(btrim(issue))>0),
 owner_service varchar(80) NOT NULL CHECK(length(btrim(owner_service))>0),
 reporting_note varchar(500),
 status varchar(9) NOT NULL CHECK(status IN('OPEN','RESOLVED','WITHDRAWN')),
 raised_by uuid NOT NULL, raised_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 resolved_by uuid, resolved_at timestamptz, resolution varchar(500),
 report_id uuid, version bigint NOT NULL CHECK(version>=1),
 UNIQUE(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,report_id) REFERENCES medicuria_analytics.stat_reports(cell_id,facility_id,id),
 CONSTRAINT stat_correction_closed CHECK((status='OPEN')=(resolved_by IS NULL) AND (resolved_by IS NULL)=(resolved_at IS NULL)
   AND (status='OPEN')=(resolution IS NULL) AND (resolution IS NULL OR length(btrim(resolution))>0)));
CREATE INDEX stat_corrections_open ON medicuria_analytics.stat_corrections (cell_id,facility_id,status,raised_at DESC);

-- ------------------------------------------------------------------ immutability and state machines
CREATE FUNCTION medicuria_analytics.protect_stat_report() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP IN('DELETE','TRUNCATE') THEN
  RAISE EXCEPTION 'm28_immutable_record: statistical reports are never deleted' USING ERRCODE='integrity_constraint_violation';
 END IF;
 IF OLD.status='SUPERSEDED' THEN
  RAISE EXCEPTION 'm28_immutable_record: a superseded statistical report is a fixed record' USING ERRCODE='integrity_constraint_violation';
 END IF;
 IF (NEW.id,NEW.cell_id,NEW.facility_id,NEW.report_type,NEW.period_start,NEW.period_end,NEW.revision_no,NEW.template_key,NEW.template_version,NEW.created_by,NEW.created_at)
     IS DISTINCT FROM (OLD.id,OLD.cell_id,OLD.facility_id,OLD.report_type,OLD.period_start,OLD.period_end,OLD.revision_no,OLD.template_key,OLD.template_version,OLD.created_by,OLD.created_at)
    OR NEW.supersedes_id IS DISTINCT FROM OLD.supersedes_id OR NEW.reopen_reason IS DISTINCT FROM OLD.reopen_reason OR NEW.version<>OLD.version+1
 THEN RAISE EXCEPTION 'm28_immutable_record: the identity, period and template of a statistical report are fixed' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status IN('APPROVED','SUBMITTED','ACKNOWLEDGED') AND (NEW.content IS DISTINCT FROM OLD.content OR NEW.content_sha256 IS DISTINCT FROM OLD.content_sha256
    OR NEW.changes IS DISTINCT FROM OLD.changes OR NEW.changes_total IS DISTINCT FROM OLD.changes_total OR NEW.cutoff_at IS DISTINCT FROM OLD.cutoff_at
    OR NEW.prepared_by IS DISTINCT FROM OLD.prepared_by OR NEW.ready_at IS DISTINCT FROM OLD.ready_at OR NEW.approved_by IS DISTINCT FROM OLD.approved_by
    OR NEW.approved_at IS DISTINCT FROM OLD.approved_at OR NEW.approval_note IS DISTINCT FROM OLD.approval_note)
 THEN RAISE EXCEPTION 'm28_immutable_record: a signed statistical report is immutable' USING ERRCODE='integrity_constraint_violation'; END IF;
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
CREATE TRIGGER stat_reports_protect BEFORE UPDATE OR DELETE ON medicuria_analytics.stat_reports FOR EACH ROW EXECUTE FUNCTION medicuria_analytics.protect_stat_report();
CREATE TRIGGER stat_reports_no_truncate BEFORE TRUNCATE ON medicuria_analytics.stat_reports FOR EACH STATEMENT EXECUTE FUNCTION medicuria_analytics.protect_stat_report();

CREATE TRIGGER stat_report_outputs_immutable BEFORE UPDATE OR DELETE ON medicuria_analytics.stat_report_outputs FOR EACH ROW EXECUTE FUNCTION medicuria_analytics.forbid_mutation();
CREATE TRIGGER stat_report_outputs_no_truncate BEFORE TRUNCATE ON medicuria_analytics.stat_report_outputs FOR EACH STATEMENT EXECUTE FUNCTION medicuria_analytics.forbid_mutation();

CREATE FUNCTION medicuria_analytics.protect_stat_manual_entry() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP IN('DELETE','TRUNCATE') THEN
  RAISE EXCEPTION 'm28_immutable_record: register totals are never deleted' USING ERRCODE='integrity_constraint_violation';
 END IF;
 IF OLD.status<>'ENTERED' OR NEW.status NOT IN('REVIEWED','REJECTED')
    OR to_jsonb(NEW)-'status'-'reviewed_by'-'reviewed_at'-'review_note' IS DISTINCT FROM to_jsonb(OLD)-'status'-'reviewed_by'-'reviewed_at'-'review_note'
 THEN RAISE EXCEPTION 'm28_immutable_record: a register total changes only by its one review' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER stat_manual_entries_protect BEFORE UPDATE OR DELETE ON medicuria_analytics.stat_manual_entries FOR EACH ROW EXECUTE FUNCTION medicuria_analytics.protect_stat_manual_entry();
CREATE TRIGGER stat_manual_entries_no_truncate BEFORE TRUNCATE ON medicuria_analytics.stat_manual_entries FOR EACH STATEMENT EXECUTE FUNCTION medicuria_analytics.protect_stat_manual_entry();

CREATE FUNCTION medicuria_analytics.protect_stat_correction() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP IN('DELETE','TRUNCATE') THEN
  RAISE EXCEPTION 'm28_immutable_record: correction requests are never deleted' USING ERRCODE='integrity_constraint_violation';
 END IF;
 IF OLD.status<>'OPEN' OR NEW.status NOT IN('RESOLVED','WITHDRAWN') OR NEW.version<>OLD.version+1
    OR to_jsonb(NEW)-'status'-'resolved_by'-'resolved_at'-'resolution'-'version' IS DISTINCT FROM to_jsonb(OLD)-'status'-'resolved_by'-'resolved_at'-'resolution'-'version'
 THEN RAISE EXCEPTION 'm28_immutable_record: a correction request changes only by its one closure' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER stat_corrections_protect BEFORE UPDATE OR DELETE ON medicuria_analytics.stat_corrections FOR EACH ROW EXECUTE FUNCTION medicuria_analytics.protect_stat_correction();
CREATE TRIGGER stat_corrections_no_truncate BEFORE TRUNCATE ON medicuria_analytics.stat_corrections FOR EACH STATEMENT EXECUTE FUNCTION medicuria_analytics.protect_stat_correction();
REVOKE ALL ON FUNCTION medicuria_analytics.protect_stat_report(), medicuria_analytics.protect_stat_manual_entry(), medicuria_analytics.protect_stat_correction() FROM PUBLIC;

-- ------------------------------------------------------------------ grants and forced RLS
DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['stat_reports','stat_report_outputs','stat_manual_entries','stat_corrections'] LOOP
  EXECUTE format('ALTER TABLE medicuria_analytics.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_analytics.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_analytics.%I FROM PUBLIC',rel);
  EXECUTE format('CREATE POLICY analytics_scoped_access ON medicuria_analytics.%I FOR ALL TO medicuria_analytics_runtime '||
   'USING (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
 END LOOP;
END $rls$;
GRANT SELECT,INSERT,UPDATE ON medicuria_analytics.stat_reports, medicuria_analytics.stat_manual_entries, medicuria_analytics.stat_corrections TO medicuria_analytics_runtime;
GRANT SELECT,INSERT ON medicuria_analytics.stat_report_outputs TO medicuria_analytics_runtime;
-- The M39 cell write fence covers the new tables as well.
SELECT medicuria_analytics_fence.m39_attach_cell_write_fence();
COMMIT;
