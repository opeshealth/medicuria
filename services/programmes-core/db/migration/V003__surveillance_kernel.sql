-- MEDICURIA integrated health programmes: the shared surveillance kernel of the facility (SUR-F-P02, P03, P04 and P10).
-- One case and episode owner for every programme in the hospital: malaria and the other diseases are views over these tables, never a second case record.
-- It ships empty: no condition, case definition, classification, notification delay, report roster or zero report exists until the hospital's
-- authorised people enter the approved values, and one person cannot activate a condition alone.
BEGIN;

-- Approved notifiable condition: the code, the version of its case definition, the allowed classifications and the notification delay come from the
-- approved national pack. Nothing here is a default.
CREATE TABLE medicuria_programmes.sur_conditions(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 code varchar(80) NOT NULL CHECK(code ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$'), revision int NOT NULL CHECK(revision>=1),
 status varchar(8) NOT NULL CHECK(status IN('DRAFT','ACTIVE','RETIRED','REJECTED')),
 label_en varchar(160) NOT NULL, label_fr varchar(160) NOT NULL, definition_version varchar(120) NOT NULL,
 classifications text[] NOT NULL CHECK(cardinality(classifications) BETWEEN 1 AND 12),
 notify_within_hours int NOT NULL CHECK(notify_within_hours BETWEEN 1 AND 720),
 programmes text[] NOT NULL DEFAULT '{}' CHECK(cardinality(programmes)<=10),
 approval_ref varchar(120) NOT NULL, created_by uuid NOT NULL, approved_by uuid, reason varchar(300) NOT NULL,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1), created_at timestamptz NOT NULL DEFAULT clock_timestamp(), decided_at timestamptz,
 UNIQUE(cell_id,facility_id,code,revision), CHECK(status IN('DRAFT','REJECTED') OR approved_by IS NOT NULL), CHECK(approved_by IS NULL OR approved_by<>created_by));
CREATE UNIQUE INDEX sur_conditions_one_active ON medicuria_programmes.sur_conditions(cell_id,facility_id,code) WHERE status='ACTIVE';

-- Shared case and episode. A patient has at most one open episode for one condition, so a second signal joins the episode and never doubles the case.
CREATE TABLE medicuria_programmes.sur_cases(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 condition_code varchar(80) NOT NULL, episode_ref varchar(120) NOT NULL, patient_ref uuid, synthetic boolean NOT NULL,
 state varchar(13) NOT NULL CHECK(state IN('under_review','suspected','confirmed','discarded','indeterminate','retracted')),
 classification varchar(80), definition_version varchar(120) NOT NULL, first_observed_at timestamptz NOT NULL,
 onset_date date, residence_area varchar(120), exposure_area varchar(120), reporting_area varchar(120),
 revision int NOT NULL DEFAULT 1 CHECK(revision>=1), notified_revision int, last_event_id uuid,
 created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(), updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,condition_code,episode_ref),
 CHECK(state IN('under_review','retracted') OR classification IS NOT NULL));
CREATE UNIQUE INDEX sur_cases_one_open_episode ON medicuria_programmes.sur_cases(cell_id,facility_id,condition_code,patient_ref)
 WHERE patient_ref IS NOT NULL AND state NOT IN('discarded','retracted');

-- Candidate from an approved rule, a laboratory or diagnosis feed, an event or a person. The same source version gives one signal.
CREATE TABLE medicuria_programmes.sur_signals(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 source_ref varchar(120) NOT NULL, source_version int NOT NULL CHECK(source_version>=1), condition_code varchar(80) NOT NULL,
 rule_ref varchar(120), patient_ref uuid, encounter_ref uuid, observed_at timestamptz NOT NULL,
 signal_type varchar(9) NOT NULL CHECK(signal_type IN('DIAGNOSIS','LAB','EVENT','MANUAL')),
 evidence_refs text[] NOT NULL CHECK(cardinality(evidence_refs) BETWEEN 1 AND 20), synthetic boolean NOT NULL,
 status varchar(9) NOT NULL CHECK(status IN('OPEN','ROUTED','DISMISSED')), case_id uuid REFERENCES medicuria_programmes.sur_cases(id),
 review_reason varchar(300), reviewed_by uuid, reviewed_at timestamptz,
 created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(), version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,source_ref,source_version,condition_code),
 CHECK(signal_type IN('EVENT','MANUAL') OR rule_ref IS NOT NULL), CHECK(status<>'ROUTED' OR case_id IS NOT NULL), CHECK(status='OPEN' OR reviewed_by IS NOT NULL));

-- Every change of a case is a new immutable revision. History is never deleted or edited.
CREATE TABLE medicuria_programmes.sur_case_revisions(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, case_id uuid NOT NULL REFERENCES medicuria_programmes.sur_cases(id), revision int NOT NULL CHECK(revision>=1),
 action varchar(10) NOT NULL CHECK(action IN('OPENED','JOINED','CLASSIFIED','CORRECTED','RETRACTED','NOTIFIED','REOPENED')),
 state varchar(13) NOT NULL, classification varchar(80), evidence_refs text[] NOT NULL DEFAULT '{}', reason varchar(300) NOT NULL,
 event_id uuid, fallback_ref varchar(120), actor_id uuid NOT NULL, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY);

-- Expected reports: dataset, unit and period that the facility owes, with the route that publishes it.
CREATE TABLE medicuria_programmes.sur_report_roster(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 report_code varchar(80) NOT NULL CHECK(report_code ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$'), org_unit varchar(120) NOT NULL,
 period_start date NOT NULL, period_end date NOT NULL CHECK(period_end>period_start), due_at timestamptz NOT NULL,
 conditions text[] NOT NULL CHECK(cardinality(conditions) BETWEEN 1 AND 60), route_id uuid,
 created_by uuid NOT NULL, reason varchar(300) NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(), version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,report_code,org_unit,period_start));

-- One immutable snapshot per revision. A late or corrected report is a new revision that supersedes the earlier one.
CREATE TABLE medicuria_programmes.sur_report_revisions(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, roster_id uuid NOT NULL REFERENCES medicuria_programmes.sur_report_roster(id),
 revision int NOT NULL CHECK(revision>=1), status varchar(10) NOT NULL CHECK(status IN('DRAFT','SUBMITTED','REJECTED','SUPERSEDED')),
 completeness varchar(10) NOT NULL CHECK(completeness IN('COMPLETE','INCOMPLETE','MISSING')), zero_attestation boolean,
 cells jsonb NOT NULL CHECK(jsonb_typeof(cells)='object'), total int NOT NULL CHECK(total>=0), watermark varchar(200) NOT NULL, gaps text[] NOT NULL DEFAULT '{}',
 reason varchar(300) NOT NULL, approval_ref varchar(120), event_id uuid,
 created_by uuid NOT NULL, approved_by uuid, created_at timestamptz NOT NULL DEFAULT clock_timestamp(), decided_at timestamptz, version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,roster_id,revision),
 CHECK(zero_attestation IS NOT TRUE OR (completeness='COMPLETE' AND total=0)),
 CHECK(status NOT IN('SUBMITTED','SUPERSEDED') OR (approved_by IS NOT NULL AND approved_by<>created_by)));
CREATE UNIQUE INDEX sur_reports_one_open_draft ON medicuria_programmes.sur_report_revisions(cell_id,facility_id,roster_id) WHERE status='DRAFT';

CREATE TRIGGER sur_conditions_row BEFORE UPDATE OR DELETE ON medicuria_programmes.sur_conditions FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','approved_by','decided_at','version');
CREATE TRIGGER sur_conditions_status BEFORE UPDATE ON medicuria_programmes.sur_conditions FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('DRAFT>ACTIVE','DRAFT>REJECTED','ACTIVE>RETIRED');
CREATE TRIGGER sur_cases_row BEFORE UPDATE OR DELETE ON medicuria_programmes.sur_cases FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row(
 'state','classification','onset_date','residence_area','exposure_area','reporting_area','revision','notified_revision','last_event_id','updated_at','version');
CREATE TRIGGER sur_signals_row BEFORE UPDATE OR DELETE ON medicuria_programmes.sur_signals FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','case_id','review_reason','reviewed_by','reviewed_at','version');
CREATE TRIGGER sur_roster_row BEFORE UPDATE OR DELETE ON medicuria_programmes.sur_report_roster FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('version');
CREATE TRIGGER sur_reports_row BEFORE UPDATE OR DELETE ON medicuria_programmes.sur_report_revisions FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','approved_by','approval_ref','decided_at','event_id','version');
CREATE TRIGGER sur_reports_status BEFORE UPDATE ON medicuria_programmes.sur_report_revisions FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('DRAFT>SUBMITTED','DRAFT>REJECTED','SUBMITTED>SUPERSEDED');
CREATE TRIGGER sur_case_revisions_immutable BEFORE UPDATE OR DELETE ON medicuria_programmes.sur_case_revisions FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.forbid_mutation();

DO $protect$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['sur_conditions','sur_cases','sur_signals','sur_case_revisions','sur_report_roster','sur_report_revisions'] LOOP
  EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON medicuria_programmes.%I FOR EACH STATEMENT EXECUTE FUNCTION medicuria_programmes.forbid_mutation()',rel||'_no_truncate',rel);
  EXECUTE format('ALTER TABLE medicuria_programmes.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_programmes.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_programmes.%I FROM PUBLIC',rel);
  EXECUTE format('CREATE POLICY programmes_scoped_access ON medicuria_programmes.%I FOR ALL TO medicuria_programmes_runtime '||
   'USING (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
 END LOOP;
END $protect$;
GRANT SELECT,INSERT,UPDATE ON medicuria_programmes.sur_conditions,medicuria_programmes.sur_cases,medicuria_programmes.sur_signals,medicuria_programmes.sur_report_roster,
 medicuria_programmes.sur_report_revisions TO medicuria_programmes_runtime;
GRANT SELECT,INSERT ON medicuria_programmes.sur_case_revisions TO medicuria_programmes_runtime;
SELECT medicuria_programmes_fence.m39_attach_cell_write_fence();
COMMIT;
